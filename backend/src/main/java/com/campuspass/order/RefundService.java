package com.campuspass.order;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.campuspass.activity.entity.Activity;
import com.campuspass.activity.mapper.ActivityMapper;
import com.campuspass.activity.mapper.TicketTypeMapper;
import com.campuspass.common.ApiException;
import com.campuspass.order.dto.RefundView;
import com.campuspass.order.entity.Order;
import com.campuspass.order.entity.RefundRequest;
import com.campuspass.order.entity.Ticket;
import com.campuspass.order.mapper.OrderMapper;
import com.campuspass.order.mapper.RefundRequestMapper;
import com.campuspass.order.mapper.TicketMapper;
import com.campuspass.security.AuthPrincipal;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 退款：学生申请（PAID 订单、活动开始前 24 小时截止、uk_order_id 防重复）→
 * 主办方/管理员审核（条件更新 PENDING→APPROVED/REJECTED；通过后订单 PAID→REFUNDED、票 VALID→VOID、库存 +1）。
 * 订单状态不加 REFUNDING：待审核状态放在 refund_request.status。
 */
@Service
public class RefundService {

    private static final String NO_SUCH_ORDER = "订单不存在";
    private static final String NOT_MY_ORDER = "只能操作自己的订单";
    private static final String NO_SUCH_REFUND = "退款申请不存在";
    private static final String NOT_MY_ACTIVITY = "只能审核自己活动的退款";
    private static final String ALREADY_APPLIED = "该订单已申请过退款";
    private static final String CUTOFF_PASSED = "活动开始前 24 小时内不可申请退款";
    private static final int CUTOFF_HOURS = 24;

    private final RefundRequestMapper refundRequestMapper;
    private final OrderMapper orderMapper;
    private final TicketMapper ticketMapper;
    private final ActivityMapper activityMapper;
    private final TicketTypeMapper ticketTypeMapper;
    private final StockStore stockStore;

    public RefundService(RefundRequestMapper refundRequestMapper,
                         OrderMapper orderMapper,
                         TicketMapper ticketMapper,
                         ActivityMapper activityMapper,
                         TicketTypeMapper ticketTypeMapper,
                         StockStore stockStore) {
        this.refundRequestMapper = refundRequestMapper;
        this.orderMapper = orderMapper;
        this.ticketMapper = ticketMapper;
        this.activityMapper = activityMapper;
        this.ticketTypeMapper = ticketTypeMapper;
        this.stockStore = stockStore;
    }

    /**
     * 学生申请退款：只允许自己的 PAID 订单；距活动开始不足 24 小时 → 400；
     * uk_order_id 挡住重复申请（同一订单只能有一份退款申请）。
     */
    @Transactional
    public RefundView apply(AuthPrincipal principal, Long orderId) {
        Order order = requireOwned(orderId, principal);
        if (!OrderStatus.PAID.equals(order.getStatus())) {
            throw orderStatusConflict(orderId);
        }
        Ticket ticket = ticketMapper.findByOrderId(orderId);
        if (ticket == null) {
            throw new ApiException(HttpStatus.CONFLICT, "订单尚未出票");
        }
        if (!TicketStatus.VALID.equals(ticket.getStatus())) {
            throw new ApiException(HttpStatus.CONFLICT, "票状态为 " + ticket.getStatus() + "，不允许退款");
        }
        Activity activity = activityMapper.selectById(order.getActivityId());
        if (activity == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, "活动不存在");
        }
        if (!activity.getStartTime().isAfter(LocalDateTime.now().plusHours(CUTOFF_HOURS))) {
            throw new ApiException(HttpStatus.BAD_REQUEST, CUTOFF_PASSED);
        }
        RefundRequest request = new RefundRequest();
        request.setOrderId(order.getId());
        request.setUserId(order.getUserId());
        request.setActivityId(order.getActivityId());
        request.setStatus(RefundStatus.PENDING);
        request.setCreatedAt(LocalDateTime.now());
        request.setUpdatedAt(LocalDateTime.now());
        try {
            refundRequestMapper.insert(request);
        } catch (DuplicateKeyException e) {
            throw new ApiException(HttpStatus.CONFLICT, ALREADY_APPLIED);
        }
        return toView(request);
    }

    public List<RefundView> listForOrganizer(AuthPrincipal principal, String status) {
        List<Activity> own = activityMapper.selectList(new LambdaQueryWrapper<Activity>()
                .eq(Activity::getOrganizerId, principal.id()));
        if (own.isEmpty()) {
            return List.of();
        }
        List<Long> activityIds = own.stream().map(Activity::getId).toList();
        LambdaQueryWrapper<RefundRequest> wrapper = new LambdaQueryWrapper<RefundRequest>()
                .in(RefundRequest::getActivityId, activityIds)
                .orderByDesc(RefundRequest::getId);
        if (status != null && !status.isBlank()) {
            wrapper.eq(RefundRequest::getStatus, status.trim());
        }
        return refundRequestMapper.selectList(wrapper).stream().map(this::toView).toList();
    }

    public List<RefundView> listForAdmin(String status) {
        LambdaQueryWrapper<RefundRequest> wrapper = new LambdaQueryWrapper<RefundRequest>()
                .orderByDesc(RefundRequest::getId);
        if (status != null && !status.isBlank()) {
            wrapper.eq(RefundRequest::getStatus, status.trim());
        }
        return refundRequestMapper.selectList(wrapper).stream().map(this::toView).toList();
    }

    /**
     * 审核通过：退款申请 PENDING→APPROVED（条件更新当闸门）→ 订单 PAID→REFUNDED → 票 VALID→VOID →
     * 库存 remaining + 1 与 Redis restore。任何一步失败整个事务回滚。
     */
    @Transactional
    public RefundView approve(AuthPrincipal principal, Long refundId, boolean admin) {
        RefundRequest request = requireRefund(refundId);
        if (!admin) {
            requireOrganizerOwns(request.getActivityId(), principal);
        }
        int updatedRequest = refundRequestMapper.updateStatusIf(
                refundId, RefundStatus.PENDING, RefundStatus.APPROVED, principal.id());
        if (updatedRequest == 0) {
            throw refundStatusConflict(refundId);
        }
        int updatedOrder = orderMapper.updateStatusIf(request.getOrderId(), OrderStatus.PAID, OrderStatus.REFUNDED);
        if (updatedOrder == 0) {
            throw orderStatusConflict(request.getOrderId());
        }
        int updatedTicket = ticketMapper.updateStatusIf(request.getOrderId(), TicketStatus.VALID, TicketStatus.VOID);
        if (updatedTicket == 0) {
            Ticket ticket = ticketMapper.findByOrderIdForUpdate(request.getOrderId());
            String ticketStatus = ticket == null ? "未知" : ticket.getStatus();
            throw new ApiException(HttpStatus.CONFLICT, "票状态为 " + ticketStatus + "，不允许退款");
        }
        Order order = orderMapper.selectById(request.getOrderId());
        ticketTypeMapper.restoreRemaining(order.getTicketTypeId());
        stockStore.restore(order.getTicketTypeId());
        return toView(refundRequestMapper.selectById(refundId));
    }

    /**
     * 审核驳回：只条件更新退款申请 PENDING→REJECTED；订单仍 PAID、票仍 VALID、库存不变。
     */
    @Transactional
    public RefundView reject(AuthPrincipal principal, Long refundId, boolean admin) {
        RefundRequest request = requireRefund(refundId);
        if (!admin) {
            requireOrganizerOwns(request.getActivityId(), principal);
        }
        int updated = refundRequestMapper.updateStatusIf(
                refundId, RefundStatus.PENDING, RefundStatus.REJECTED, principal.id());
        if (updated == 0) {
            throw refundStatusConflict(refundId);
        }
        return toView(refundRequestMapper.selectById(refundId));
    }

    private Order requireOwned(Long orderId, AuthPrincipal principal) {
        Order order = orderMapper.selectById(orderId);
        if (order == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, NO_SUCH_ORDER);
        }
        if (!order.getUserId().equals(principal.id())) {
            throw new ApiException(HttpStatus.FORBIDDEN, NOT_MY_ORDER);
        }
        return order;
    }

    private RefundRequest requireRefund(Long refundId) {
        RefundRequest request = refundRequestMapper.selectById(refundId);
        if (request == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, NO_SUCH_REFUND);
        }
        return request;
    }

    private void requireOrganizerOwns(Long activityId, AuthPrincipal principal) {
        Activity activity = activityMapper.selectById(activityId);
        if (activity == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, "活动不存在");
        }
        if (!activity.getOrganizerId().equals(principal.id())) {
            throw new ApiException(HttpStatus.FORBIDDEN, NOT_MY_ACTIVITY);
        }
    }

    private ApiException orderStatusConflict(Long orderId) {
        Order latest = orderMapper.selectByIdForUpdate(orderId);
        String status = latest == null ? "未知" : latest.getStatus();
        return new ApiException(HttpStatus.CONFLICT, "当前状态为 " + status + "，不允许该操作");
    }

    private ApiException refundStatusConflict(Long refundId) {
        RefundRequest latest = refundRequestMapper.selectByIdForUpdate(refundId);
        String status = latest == null ? "未知" : latest.getStatus();
        return new ApiException(HttpStatus.CONFLICT, "当前状态为 " + status + "，不允许该操作");
    }

    private RefundView toView(RefundRequest request) {
        return new RefundView(request.getId(), request.getOrderId(), request.getActivityId(),
                request.getUserId(), request.getStatus(), request.getReviewedBy(),
                request.getReviewedAt(), request.getCreatedAt());
    }
}
