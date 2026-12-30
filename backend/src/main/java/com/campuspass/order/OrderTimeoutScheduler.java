package com.campuspass.order;

import com.campuspass.order.mapper.OrderMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 订单超时释放：定时扫描 PENDING_PAY 且 created_at 早于 deadline 的订单（走 idx_status_created），
 * 逐单调用 OrderService.releaseExpired（单独事务：条件更新 + 回补库存）。
 */
@Component
public class OrderTimeoutScheduler {

    private static final Logger log = LoggerFactory.getLogger(OrderTimeoutScheduler.class);
    private static final int BATCH_SIZE = 100;

    private final OrderMapper orderMapper;
    private final OrderService orderService;
    private final long payTimeoutMinutes;

    public OrderTimeoutScheduler(OrderMapper orderMapper,
                                 OrderService orderService,
                                 @Value("${campuspass.order.pay-timeout-minutes:15}") long payTimeoutMinutes) {
        this.orderMapper = orderMapper;
        this.orderService = orderService;
        this.payTimeoutMinutes = payTimeoutMinutes;
    }

    @Scheduled(fixedDelayString = "${campuspass.order.release-interval-ms:30000}",
            initialDelayString = "${campuspass.order.release-initial-delay-ms:30000}")
    public void releaseExpiredOrders() {
        LocalDateTime deadline = LocalDateTime.now().minusMinutes(payTimeoutMinutes);
        List<Long> ids = orderMapper.findExpiredIds(deadline, BATCH_SIZE);
        if (ids.isEmpty()) {
            return;
        }
        int released = 0;
        for (Long id : ids) {
            try {
                if (orderService.releaseExpired(id)) {
                    released++;
                }
            } catch (RuntimeException e) {
                log.warn("超时释放订单 {} 失败", id, e);
            }
        }
        log.info("超时释放：扫描到 {} 张过期未付订单，释放 {} 张", ids.size(), released);
    }
}
