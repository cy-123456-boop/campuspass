package com.campuspass.activity;

/**
 * 活动状态机：DRAFT → PENDING → APPROVED / REJECTED。
 * 用常量而不是 enum，是为了让实体字段直接映射 VARCHAR，不引入 MyBatis-Plus 的枚举转换。
 */
public final class ActivityStatus {

    public static final String DRAFT = "DRAFT";
    public static final String PENDING = "PENDING";
    public static final String APPROVED = "APPROVED";
    public static final String REJECTED = "REJECTED";

    private ActivityStatus() {
    }
}
