-- Day 12 迁移（已有库执行一次；新库直接用 schema.sql 即可，不要重复执行本文件）
USE campuspass;

-- 1) 我的订单索引：WHERE user_id=? ORDER BY created_at DESC, id DESC（二级索引自带主键 id）
ALTER TABLE orders
    ADD KEY idx_user_created (user_id, created_at);

-- 2) 订单仅有效状态唯一：PENDING_PAY / PAID 占位，CANCELLED / REFUNDED 生成 NULL（NULL 不参与唯一冲突）
ALTER TABLE orders
    ADD COLUMN active_user_activity VARCHAR(64) GENERATED ALWAYS AS (
        IF(status IN ('PENDING_PAY', 'PAID'), CONCAT(user_id, ':', activity_id), NULL)
    ) STORED COMMENT '仅有效订单占位：CANCELLED/REFUNDED 为 NULL',
    ADD UNIQUE KEY uk_active_user_activity (active_user_activity),
    DROP INDEX uk_user_activity;

-- 3) 票仅有效状态唯一：VALID / USED 占位，VOID 生成 NULL
ALTER TABLE ticket
    ADD COLUMN active_ticket_user VARCHAR(64) GENERATED ALWAYS AS (
        IF(status IN ('VALID', 'USED'), CONCAT(activity_id, ':', user_id), NULL)
    ) STORED COMMENT '仅有效票占位：VOID 为 NULL',
    ADD UNIQUE KEY uk_active_ticket_user (active_ticket_user),
    DROP INDEX uk_activity_user;
