package com.campuspass.order;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.campuspass.activity.entity.Activity;
import com.campuspass.activity.entity.TicketType;
import com.campuspass.activity.mapper.ActivityMapper;
import com.campuspass.activity.mapper.TicketTypeMapper;
import com.campuspass.common.ApiException;
import com.campuspass.common.PageResult;
import com.campuspass.order.dto.StudentActivityView;
import com.campuspass.order.dto.StudentOrderView;
import com.campuspass.order.entity.Order;
import com.campuspass.order.entity.RefundRequest;
import com.campuspass.order.entity.Ticket;
import com.campuspass.order.mapper.OrderMapper;
import com.campuspass.order.mapper.RefundRequestMapper;
import com.campuspass.order.mapper.TicketMapper;
import com.campuspass.security.AuthPrincipal;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * 学生端查询：我的订单（状态 + 创建日期筛选 + 分页）、我的活动（按票推导 待参加/已参加/已失效，不建历史表）。
 */
@Service
public class StudentCenterService {

    public static final String GROUP_UPCOMING = "UPCOMING";
    public static final String GROUP_ATTENDED = "ATTENDED";
    public static final String GROUP_EXPIRED = "EXPIRED";

    private final OrderMapper orderMapper;
    private final TicketMapper ticketMapper;
    private final RefundRequestMapper refundRequestMapper;
    private final ActivityMapper activityMapper;
    private final TicketTypeMapper ticketTypeMapper;

    public StudentCenterService(OrderMapper orderMapper,
                                TicketMapper ticketMapper,
                                RefundRequestMapper refundRequestMapper,
                                ActivityMapper activityMapper,
                                TicketTypeMapper ticketTypeMapper) {
        this.orderMapper = orderMapper;
        this.ticketMapper = ticketMapper;
        this.refundRequestMapper = refundRequestMapper;
        this.activityMapper = activityMapper;
        this.ticketTypeMapper = ticketTypeMapper;
    }

    public PageResult<StudentOrderView> listMyOrders(AuthPrincipal principal, String status,
                                                     LocalDate from, LocalDate to, long page, long size) {
        if (page < 1) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "page 必须大于 0");
        }
        if (size < 1 || size > 50) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "size 必须在 1 到 50 之间");
        }
        validateDateRange(from, to);
        LambdaQueryWrapper<Order> wrapper = new LambdaQueryWrapper<Order>()
                .eq(Order::getUserId, principal.id())
                .orderByDesc(Order::getCreatedAt)
                .orderByDesc(Order::getId);
        if (status != null && !status.isBlank()) {
            wrapper.eq(Order::getStatus, status.trim());
        }
        if (from != null) {
            wrapper.ge(Order::getCreatedAt, from.atStartOfDay());
        }
        if (to != null) {
            wrapper.lt(Order::getCreatedAt, to.plusDays(1).atStartOfDay());
        }
        Page<Order> result = orderMapper.selectPage(new Page<>(page, size), wrapper);
        List<Order> orders = result.getRecords();
        long pages = (result.getTotal() + size - 1) / size;
        if (orders.isEmpty()) {
            return new PageResult<>(List.of(), result.getTotal(), page, size, pages);
        }
        Map<Long, Activity> activities = activityMapper.selectBatchIds(
                        orders.stream().map(Order::getActivityId).distinct().toList())
                .stream().collect(Collectors.toMap(Activity::getId, Function.identity()));
        Map<Long, TicketType> types = ticketTypeMapper.selectBatchIds(
                        orders.stream().map(Order::getTicketTypeId).distinct().toList())
                .stream().collect(Collectors.toMap(TicketType::getId, Function.identity()));
        List<Long> orderIds = orders.stream().map(Order::getId).toList();
        Map<Long, Ticket> tickets = ticketMapper.selectList(new LambdaQueryWrapper<Ticket>()
                        .in(Ticket::getOrderId, orderIds))
                .stream().collect(Collectors.toMap(Ticket::getOrderId, Function.identity()));
        Map<Long, RefundRequest> refunds = refundRequestMapper.selectList(new LambdaQueryWrapper<RefundRequest>()
                        .in(RefundRequest::getOrderId, orderIds))
                .stream().collect(Collectors.toMap(RefundRequest::getOrderId, Function.identity()));
        List<StudentOrderView> items = orders.stream().map(o -> {
            Activity activity = activities.get(o.getActivityId());
            TicketType type = types.get(o.getTicketTypeId());
            Ticket ticket = tickets.get(o.getId());
            RefundRequest refund = refunds.get(o.getId());
            return new StudentOrderView(
                    o.getId(),
                    o.getOrderNo(),
                    o.getActivityId(),
                    activity == null ? null : activity.getTitle(),
                    activity == null ? null : activity.getStartTime(),
                    activity == null ? null : activity.getLocation(),
                    o.getTicketTypeId(),
                    type == null ? null : type.getName(),
                    o.getAmount(),
                    o.getStatus(),
                    o.getCreatedAt(),
                    ticket == null ? null : ticket.getTicketCode(),
                    ticket == null ? null : ticket.getStatus(),
                    refund == null ? null : refund.getId(),
                    refund == null ? null : refund.getStatus());
        }).toList();
        return new PageResult<>(items, result.getTotal(), page, size, pages);
    }

    public List<StudentActivityView> listMyActivities(AuthPrincipal principal, String group,
                                                      LocalDate from, LocalDate to) {
        validateDateRange(from, to);
        String wantedGroup = null;
        if (group != null && !group.isBlank()) {
            wantedGroup = group.trim().toUpperCase();
            if (!GROUP_UPCOMING.equals(wantedGroup) && !GROUP_ATTENDED.equals(wantedGroup)
                    && !GROUP_EXPIRED.equals(wantedGroup)) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "group 只能是 UPCOMING、ATTENDED 或 EXPIRED");
            }
        }
        List<Ticket> tickets = ticketMapper.selectList(new LambdaQueryWrapper<Ticket>()
                .eq(Ticket::getUserId, principal.id())
                .orderByDesc(Ticket::getId));
        if (tickets.isEmpty()) {
            return List.of();
        }
        Map<Long, Activity> activities = activityMapper.selectBatchIds(
                        tickets.stream().map(Ticket::getActivityId).distinct().toList())
                .stream().collect(Collectors.toMap(Activity::getId, Function.identity()));
        Map<Long, Order> orders = orderMapper.selectBatchIds(
                        tickets.stream().map(Ticket::getOrderId).distinct().toList())
                .stream().collect(Collectors.toMap(Order::getId, Function.identity()));
        List<Long> typeIds = orders.values().stream().map(Order::getTicketTypeId).distinct().toList();
        Map<Long, TicketType> types = typeIds.isEmpty() ? Map.of()
                : ticketTypeMapper.selectBatchIds(typeIds).stream()
                .collect(Collectors.toMap(TicketType::getId, Function.identity()));
        Map<Long, RefundRequest> refunds = refundRequestMapper.selectList(new LambdaQueryWrapper<RefundRequest>()
                        .in(RefundRequest::getOrderId, tickets.stream().map(Ticket::getOrderId).distinct().toList()))
                .stream().collect(Collectors.toMap(RefundRequest::getOrderId, Function.identity()));
        LocalDateTime now = LocalDateTime.now();
        List<StudentActivityView> result = new ArrayList<>();
        for (Ticket ticket : tickets) {
            Activity activity = activities.get(ticket.getActivityId());
            if (activity == null) {
                continue;
            }
            if (from != null && activity.getStartTime().isBefore(from.atStartOfDay())) {
                continue;
            }
            if (to != null && !activity.getStartTime().isBefore(to.plusDays(1).atStartOfDay())) {
                continue;
            }
            String groupName = groupOf(ticket, activity, now);
            if (wantedGroup != null && !wantedGroup.equals(groupName)) {
                continue;
            }
            Order order = orders.get(ticket.getOrderId());
            TicketType type = order == null ? null : types.get(order.getTicketTypeId());
            RefundRequest refund = refunds.get(ticket.getOrderId());
            result.add(new StudentActivityView(
                    activity.getId(),
                    activity.getTitle(),
                    activity.getLocation(),
                    activity.getStartTime(),
                    activity.getEndTime(),
                    order == null ? null : order.getId(),
                    order == null ? null : order.getOrderNo(),
                    order == null ? null : order.getStatus(),
                    order == null ? null : order.getTicketTypeId(),
                    type == null ? null : type.getName(),
                    ticket.getTicketCode(),
                    ticket.getStatus(),
                    refund == null ? null : refund.getStatus(),
                    groupName,
                    TicketStatus.USED.equals(ticket.getStatus()) ? ticket.getUpdatedAt() : null));
        }
        return result;
    }

    private String groupOf(Ticket ticket, Activity activity, LocalDateTime now) {
        if (TicketStatus.USED.equals(ticket.getStatus())) {
            return GROUP_ATTENDED;
        }
        if (TicketStatus.VOID.equals(ticket.getStatus())) {
            return GROUP_EXPIRED;
        }
        return activity.getEndTime().isBefore(now) ? GROUP_EXPIRED : GROUP_UPCOMING;
    }

    private void validateDateRange(LocalDate from, LocalDate to) {
        if (from != null && to != null && from.isAfter(to)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "开始日期不能晚于结束日期");
        }
    }
}
