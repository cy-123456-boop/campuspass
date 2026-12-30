package com.campuspass.order;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.campuspass.activity.entity.Activity;
import com.campuspass.activity.mapper.ActivityMapper;
import com.campuspass.common.ApiException;
import com.campuspass.order.dto.CheckinTicketView;
import com.campuspass.order.entity.Order;
import com.campuspass.order.entity.RefundRequest;
import com.campuspass.order.entity.Ticket;
import com.campuspass.order.mapper.OrderMapper;
import com.campuspass.order.mapper.RefundRequestMapper;
import com.campuspass.order.mapper.TicketMapper;
import com.campuspass.security.AuthPrincipal;
import com.campuspass.user.entity.SysUser;
import com.campuspass.user.mapper.SysUserMapper;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * 主办方报名名单与核销台：
 * 名单按票查（票状态 VALID/USED/VOID）；核销码校验（preview）与核销（verify：VALID → USED 条件更新）。
 * 规则：有待审核退款申请的订单不允许核销（先由主办方驳回或通过退款）。
 */
@Service
public class CheckinService {

    private static final String NO_SUCH_TICKET = "票码不存在";
    private static final String NOT_MY_TICKET = "只能核销自己活动的票";
    private static final String PENDING_REFUND = "该订单有待审核的退款申请，不允许核销";

    private final TicketMapper ticketMapper;
    private final OrderMapper orderMapper;
    private final ActivityMapper activityMapper;
    private final SysUserMapper sysUserMapper;
    private final RefundRequestMapper refundRequestMapper;

    public CheckinService(TicketMapper ticketMapper,
                          OrderMapper orderMapper,
                          ActivityMapper activityMapper,
                          SysUserMapper sysUserMapper,
                          RefundRequestMapper refundRequestMapper) {
        this.ticketMapper = ticketMapper;
        this.orderMapper = orderMapper;
        this.activityMapper = activityMapper;
        this.sysUserMapper = sysUserMapper;
        this.refundRequestMapper = refundRequestMapper;
    }

    public List<CheckinTicketView> listRoster(AuthPrincipal principal, Long activityId, String status) {
        requireOwnedActivity(activityId, principal);
        LambdaQueryWrapper<Ticket> wrapper = new LambdaQueryWrapper<Ticket>()
                .eq(Ticket::getActivityId, activityId)
                .orderByAsc(Ticket::getId);
        if (status != null && !status.isBlank()) {
            wrapper.eq(Ticket::getStatus, status.trim());
        }
        List<Ticket> tickets = ticketMapper.selectList(wrapper);
        if (tickets.isEmpty()) {
            return List.of();
        }
        Map<Long, Order> orders = orderMapper.selectBatchIds(
                        tickets.stream().map(Ticket::getOrderId).toList())
                .stream().collect(Collectors.toMap(Order::getId, Function.identity()));
        Map<Long, SysUser> users = sysUserMapper.selectBatchIds(
                        tickets.stream().map(Ticket::getUserId).distinct().toList())
                .stream().collect(Collectors.toMap(SysUser::getId, Function.identity()));
        return tickets.stream()
                .map(t -> toView(t, orders.get(t.getOrderId()), users.get(t.getUserId())))
                .toList();
    }

    /**
     * 核销码校验：只查不改；主办方只能看自己活动的票。
     */
    public CheckinTicketView preview(AuthPrincipal principal, String rawTicketCode) {
        Ticket ticket = requireTicket(rawTicketCode);
        requireOwnsTicketActivity(ticket, principal);
        return toView(ticket, orderMapper.selectById(ticket.getOrderId()),
                sysUserMapper.selectById(ticket.getUserId()));
    }

    /**
     * 核销：先查票与归属，有待审退款申请 → 409；再条件更新 VALID→USED（影响 1 行才算核销成功）。
     */
    @Transactional
    public CheckinTicketView verify(AuthPrincipal principal, String rawTicketCode) {
        Ticket ticket = requireTicket(rawTicketCode);
        requireOwnsTicketActivity(ticket, principal);
        if (!TicketStatus.VALID.equals(ticket.getStatus())) {
            throw new ApiException(HttpStatus.CONFLICT, "票状态为 " + ticket.getStatus() + "，不允许核销");
        }
        long pendingRefunds = refundRequestMapper.selectCount(new LambdaQueryWrapper<RefundRequest>()
                .eq(RefundRequest::getOrderId, ticket.getOrderId())
                .eq(RefundRequest::getStatus, RefundStatus.PENDING));
        if (pendingRefunds > 0) {
            throw new ApiException(HttpStatus.CONFLICT, PENDING_REFUND);
        }
        int updated = ticketMapper.updateStatusByIdIf(ticket.getId(), TicketStatus.VALID, TicketStatus.USED);
        if (updated == 0) {
            // 并发：可能被另一个核销请求或退款审核改了状态；当前读拿最新状态写 message
            Ticket latest = ticketMapper.findByOrderIdForUpdate(ticket.getOrderId());
            String status = latest == null ? "未知" : latest.getStatus();
            throw new ApiException(HttpStatus.CONFLICT, "票状态为 " + status + "，不允许核销");
        }
        Ticket latest = ticketMapper.selectById(ticket.getId());
        return toView(latest, orderMapper.selectById(latest.getOrderId()),
                sysUserMapper.selectById(latest.getUserId()));
    }

    private Ticket requireTicket(String rawTicketCode) {
        String code = rawTicketCode == null ? "" : rawTicketCode.trim();
        Ticket ticket = ticketMapper.selectOne(new LambdaQueryWrapper<Ticket>()
                .eq(Ticket::getTicketCode, code));
        if (ticket == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, NO_SUCH_TICKET);
        }
        return ticket;
    }

    private void requireOwnsTicketActivity(Ticket ticket, AuthPrincipal principal) {
        Activity activity = activityMapper.selectById(ticket.getActivityId());
        if (activity == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, "活动不存在");
        }
        if (!activity.getOrganizerId().equals(principal.id())) {
            throw new ApiException(HttpStatus.FORBIDDEN, NOT_MY_TICKET);
        }
    }

    private void requireOwnedActivity(Long activityId, AuthPrincipal principal) {
        Activity activity = activityMapper.selectById(activityId);
        if (activity == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, "活动不存在");
        }
        if (!activity.getOrganizerId().equals(principal.id())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "只能操作自己的活动");
        }
    }

    private CheckinTicketView toView(Ticket ticket, Order order, SysUser user) {
        return new CheckinTicketView(
                ticket.getId(),
                ticket.getTicketCode(),
                ticket.getStatus(),
                ticket.getOrderId(),
                order == null ? null : order.getOrderNo(),
                order == null ? null : order.getStatus(),
                order == null ? null : order.getTicketTypeId(),
                order == null ? null : order.getAmount(),
                ticket.getUserId(),
                user == null ? null : user.getUsername(),
                user == null ? null : user.getNickname(),
                TicketStatus.USED.equals(ticket.getStatus()) ? ticket.getUpdatedAt() : null
        );
    }
}
