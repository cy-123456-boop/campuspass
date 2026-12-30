package com.campuspass.order;

/**
 * 退款申请状态机：PENDING → APPROVED / REJECTED（审核条件更新）。
 */
public final class RefundStatus {

    public static final String PENDING = "PENDING";
    public static final String APPROVED = "APPROVED";
    public static final String REJECTED = "REJECTED";

    private RefundStatus() {
    }
}
