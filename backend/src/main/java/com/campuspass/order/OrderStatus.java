package com.campuspass.order;

/**
 * 订单状态机：PENDING_PAY → PAID / CANCELLED；PAID → REFUNDED（退款审核通过后）。
 * 用常量而不是 enum，和 ActivityStatus 保持一致。
 */
public final class OrderStatus {

    public static final String PENDING_PAY = "PENDING_PAY";
    public static final String PAID = "PAID";
    public static final String CANCELLED = "CANCELLED";
    public static final String REFUNDED = "REFUNDED";

    private OrderStatus() {
    }
}
