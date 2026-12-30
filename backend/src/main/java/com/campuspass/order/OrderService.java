package com.campuspass.order;

import com.campuspass.activity.ActivityStatus;
import com.campuspass.activity.entity.Activity;
import com.campuspass.activity.entity.TicketType;
import com.campuspass.activity.mapper.ActivityMapper;
import com.campuspass.activity.mapper.TicketTypeMapper;
import com.campuspass.common.ApiException;
import com.campuspass.order.dto.CreateOrderRequest;
import com.campuspass.order.dto.OrderView;
import com.campuspass.order.dto.PayView;
import com.campuspass.order.entity.IdempotencyRecord;
import com.campuspass.order.entity.Order;
import com.campuspass.order.entity.Ticket;
import com.campuspass.order.mapper.IdempotencyRecordMapper;
import com.campuspass.order.mapper.OrderMapper;
import com.campuspass.order.mapper.TicketMapper;
import com.campuspass.security.AuthPrincipal;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.UUID;

@Service
public class OrderService {

    private static final String NO_SUCH_ORDER = "订单不存在";
    private static final String NOT_MY_ORDER = "只能操作自己的订单";
    private static final String SCOPE_CREATE = "ORDER_CREATE";
    private static final String SCOPE_PAY = "ORDER_PAY";
    private static final String IDEM_LOCK_PREFIX = "campuspass:idem:";
    private static final Duration IDEM_LOCK_TTL = Duration.ofSeconds(30);
    private static final String MSG_IDEM_PROCESSING = "相同幂等键的请求正在处理中，请稍后重试";

    private final OrderMapper orderMapper;
    private final TicketTypeMapper ticketTypeMapper;
    private final ActivityMapper activityMapper;
    private final StockStore stockStore;
    private final TicketMapper ticketMapper;
    private final IdempotencyRecordMapper idempotencyRecordMapper;
    private final StringRedisTemplate redis;

    public OrderService(OrderMapper orderMapper,
                        TicketTypeMapper ticketTypeMapper,
                        ActivityMapper activityMapper,
                        StockStore stockStore,
                        TicketMapper ticketMapper,
                        IdempotencyRecordMapper idempotencyRecordMapper,
                        StringRedisTemplate redis) {
        this.orderMapper = orderMapper;
        this.ticketTypeMapper = ticketTypeMapper;
        this.activityMapper = activityMapper;
        this.stockStore = stockStore;
        this.ticketMapper = ticketMapper;
        this.idempotencyRecordMapper = idempotencyRecordMapper;
        this.redis = redis;
    }

    /**
     * 抢票：带 Idempotency-Key 时走幂等；不带则按普通流程。
     * 幂等三层：Redis SETNX 前置去重 → idempotency_record 唯一索引 → 订单唯一索引/条件更新。
     */
    @Transactional
    public OrderView create(AuthPrincipal principal, CreateOrderRequest request, String rawIdemKey) {
        String idemKey = normalizeIdemKey(rawIdemKey);
        if (idemKey == null) {
            return doCreate(principal, request);
        }
        if (!tryIdemLock(principal.id(), idemKey)) {
            IdempotencyRecord existing = idempotencyRecordMapper.find(principal.id(), idemKey);
            if (existing != null) {
                return replayCreate(existing);
            }
            throw new ApiException(HttpStatus.CONFLICT, MSG_IDEM_PROCESSING);
        }
        try {
            IdempotencyRecord existing = idempotencyRecordMapper.find(principal.id(), idemKey);
            if (existing != null) {
                return replayCreate(existing);
            }
            IdempotencyRecord record = new IdempotencyRecord();
            record.setUserId(principal.id());
            record.setIdemKey(idemKey);
            record.setScope(SCOPE_CREATE);
            record.setCreatedAt(LocalDateTime.now());
            try {
                idempotencyRecordMapper.insert(record);
            } catch (DuplicateKeyException e) {
                IdempotencyRecord winner = idempotencyRecordMapper.findForUpdate(principal.id(), idemKey);
                if (winner == null) {
                    throw new ApiException(HttpStatus.CONFLICT, MSG_IDEM_PROCESSING);
                }
                return replayCreate(winner);
            }
            OrderView view = doCreate(principal, request);
            record.setBizId(view.id());
            idempotencyRecordMapper.updateById(record);
            return view;
        } finally {
            releaseIdemLock(principal.id(), idemKey);
        }
    }

    /**
     * 抢票本体：Redis Lua 原子预扣 → MySQL 条件更新 + 插订单（最终校验）→ 落库失败回补 Redis。
     */
    private OrderView doCreate(AuthPrincipal principal, CreateOrderRequest request) {
        TicketType type = ticketTypeMapper.selectById(request.ticketTypeId());
        if (type == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, "票种不存在");
        }
        Activity activity = activityMapper.selectById(type.getActivityId());
        if (activity == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, "活动不存在");
        }
        if (!ActivityStatus.APPROVED.equals(activity.getStatus())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "活动未开放报名");
        }
        if (!activity.getStartTime().isAfter(LocalDateTime.now())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "活动已开始，无法报名");
        }

        stockStore.ensureInitialized(type.getId(), type.getRemaining());
        long deducted = stockStore.tryDeduct(type.getId());
        if (deducted < 0) {
            // key 在初始化和 Lua 之间消失（例如 Redis 刚重启）：再初始化一次并重试
            stockStore.ensureInitialized(type.getId(), type.getRemaining());
            deducted = stockStore.tryDeduct(type.getId());
        }
        if (deducted < 0) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "库存服务未就绪，请稍后再试");
        }
        if (deducted == 0) {
            throw new ApiException(HttpStatus.CONFLICT, "门票已售罄");
        }

        try {
            return persistOrder(principal, type);
        } catch (RuntimeException e) {
            // 落库失败（DB 售罄 / 唯一索引重复 / 其它异常）：回补 Redis 预扣的 1 张
            stockStore.restore(type.getId());
            throw e;
        }
    }

    private OrderView persistOrder(AuthPrincipal principal, TicketType type) {
        int updated = ticketTypeMapper.deductRemaining(type.getId());
        if (updated == 0) {
            throw new ApiException(HttpStatus.CONFLICT, "门票已售罄");
        }

        LocalDateTime now = LocalDateTime.now();
        Order order = new Order();
        order.setOrderNo("CP" + UUID.randomUUID().toString().replace("-", ""));
        order.setUserId(principal.id());
        order.setActivityId(type.getActivityId());
        order.setTicketTypeId(type.getId());
        order.setAmount(type.getPrice());
        order.setStatus(OrderStatus.PENDING_PAY);
        order.setCreatedAt(now);
        order.setUpdatedAt(now);
        try {
            orderMapper.insert(order);
        } catch (DuplicateKeyException e) {
            // 唯一索引挡重复报名；抛 RuntimeException 让事务回滚，上面扣掉的库存一起还原
            throw new ApiException(HttpStatus.CONFLICT, "你已报名过该活动");
        }
        return toView(order);
    }

    private OrderView replayCreate(IdempotencyRecord record) {
        if (!SCOPE_CREATE.equals(record.getScope())) {
            throw new ApiException(HttpStatus.CONFLICT, "幂等键已被用于其他操作");
        }
        Order order = orderMapper.selectById(record.getBizId());
        if (order == null) {
            throw new ApiException(HttpStatus.CONFLICT, "幂等记录对应的订单不存在");
        }
        return toView(order);
    }

    /**
     * 模拟支付 + 出票（票码）：PENDING_PAY → PAID（条件更新）→ 写 ticket(VALID)。
     * 带 Idempotency-Key 时：同一 key 重放返回同一张票，不会再出第二张。
     */
    @Transactional
    public PayView pay(AuthPrincipal principal, Long orderId, String rawIdemKey) {
        String idemKey = normalizeIdemKey(rawIdemKey);
        if (idemKey == null) {
            return doPay(principal, orderId);
        }
        if (!tryIdemLock(principal.id(), idemKey)) {
            IdempotencyRecord existing = idempotencyRecordMapper.find(principal.id(), idemKey);
            if (existing != null) {
                return replayPay(existing, orderId, principal);
            }
            throw new ApiException(HttpStatus.CONFLICT, MSG_IDEM_PROCESSING);
        }
        try {
            IdempotencyRecord existing = idempotencyRecordMapper.find(principal.id(), idemKey);
            if (existing != null) {
                return replayPay(existing, orderId, principal);
            }
            IdempotencyRecord record = new IdempotencyRecord();
            record.setUserId(principal.id());
            record.setIdemKey(idemKey);
            record.setScope(SCOPE_PAY);
            record.setBizId(orderId);
            record.setCreatedAt(LocalDateTime.now());
            try {
                idempotencyRecordMapper.insert(record);
            } catch (DuplicateKeyException e) {
                IdempotencyRecord winner = idempotencyRecordMapper.findForUpdate(principal.id(), idemKey);
                if (winner == null) {
                    throw new ApiException(HttpStatus.CONFLICT, MSG_IDEM_PROCESSING);
                }
                return replayPay(winner, orderId, principal);
            }
            return doPay(principal, orderId);
        } finally {
            releaseIdemLock(principal.id(), idemKey);
        }
    }

    private PayView doPay(AuthPrincipal principal, Long orderId) {
        Order order = requireOwned(orderId, principal);
        int updated = orderMapper.updateStatusIf(orderId, OrderStatus.PENDING_PAY, OrderStatus.PAID);
        if (updated == 0) {
            throw statusConflict(orderId);
        }
        LocalDateTime now = LocalDateTime.now();
        Ticket ticket = new Ticket();
        ticket.setTicketCode("TK" + UUID.randomUUID().toString().replace("-", ""));
        ticket.setOrderId(orderId);
        ticket.setUserId(order.getUserId());
        ticket.setActivityId(order.getActivityId());
        ticket.setStatus(TicketStatus.VALID);
        ticket.setCreatedAt(now);
        ticket.setUpdatedAt(now);
        ticketMapper.insert(ticket);
        return new PayView(order.getId(), order.getOrderNo(), order.getAmount(),
                OrderStatus.PAID, ticket.getTicketCode());
    }

    private PayView replayPay(IdempotencyRecord record, Long orderId, AuthPrincipal principal) {
        if (!SCOPE_PAY.equals(record.getScope())) {
            throw new ApiException(HttpStatus.CONFLICT, "幂等键已被用于其他操作");
        }
        if (record.getBizId() != null && !record.getBizId().equals(orderId)) {
            throw new ApiException(HttpStatus.CONFLICT, "幂等键已用于其他订单");
        }
        Order order = requireOwned(orderId, principal);
        Ticket ticket = ticketMapper.findByOrderId(orderId);
        if (ticket == null) {
            throw new ApiException(HttpStatus.CONFLICT, "订单尚未出票");
        }
        return new PayView(order.getId(), order.getOrderNo(), order.getAmount(),
                order.getStatus(), ticket.getTicketCode());
    }

    /**
     * 取消（PENDING_PAY → CANCELLED）：条件更新成功才回补库存（DB + Redis）。
     */
    @Transactional
    public OrderView cancel(AuthPrincipal principal, Long orderId) {
        Order order = requireOwned(orderId, principal);
        int updated = orderMapper.updateStatusIf(orderId, OrderStatus.PENDING_PAY, OrderStatus.CANCELLED);
        if (updated == 0) {
            throw statusConflict(orderId);
        }
        ticketTypeMapper.restoreRemaining(order.getTicketTypeId());
        stockStore.restore(order.getTicketTypeId());
        order.setStatus(OrderStatus.CANCELLED);
        return toView(order);
    }

    /**
     * 超时释放：PENDING_PAY → CANCELLED（条件更新），只有影响 1 行才回补库存（DB + Redis）。
     * 与并发 pay / cancel 竞争时只有一个条件更新能成功，所以不会重复回补。
     */
    @Transactional
    public boolean releaseExpired(Long orderId) {
        Order order = orderMapper.selectById(orderId);
        if (order == null) {
            return false;
        }
        int updated = orderMapper.updateStatusIf(orderId, OrderStatus.PENDING_PAY, OrderStatus.CANCELLED);
        if (updated == 0) {
            return false;
        }
        ticketTypeMapper.restoreRemaining(order.getTicketTypeId());
        stockStore.restore(order.getTicketTypeId());
        return true;
    }

    private String normalizeIdemKey(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String key = raw.trim();
        if (key.length() > 64) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Idempotency-Key 长度不能超过 64");
        }
        return key;
    }

    private String idemLockKey(Long userId, String idemKey) {
        return IDEM_LOCK_PREFIX + userId + ":" + idemKey;
    }

    private boolean tryIdemLock(Long userId, String idemKey) {
        Boolean ok = redis.opsForValue().setIfAbsent(idemLockKey(userId, idemKey), "1", IDEM_LOCK_TTL);
        return Boolean.TRUE.equals(ok);
    }

    private void releaseIdemLock(Long userId, String idemKey) {
        redis.delete(idemLockKey(userId, idemKey));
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

    private ApiException statusConflict(Long orderId) {
        // 条件更新影响 0 行说明被并发事务抢先改了；普通 select 受 REPEATABLE READ 快照影响会读到旧状态，
        // 所以用 FOR UPDATE 当前读拿最新已提交状态。
        Order latest = orderMapper.selectByIdForUpdate(orderId);
        String status = latest == null ? "未知" : latest.getStatus();
        return new ApiException(HttpStatus.CONFLICT, "当前状态为 " + status + "，不允许该操作");
    }

    private OrderView toView(Order order) {
        return new OrderView(order.getId(), order.getOrderNo(), order.getActivityId(),
                order.getTicketTypeId(), order.getAmount(), order.getStatus(), order.getCreatedAt());
    }
}
