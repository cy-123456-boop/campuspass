-- CampusPass：用户 / 角色 / 活动 / 票种
-- 重复执行安全：表用 IF NOT EXISTS，种子用 INSERT IGNORE

CREATE DATABASE IF NOT EXISTS campuspass
    DEFAULT CHARACTER SET utf8mb4
    COLLATE utf8mb4_0900_ai_ci;

USE campuspass;

CREATE TABLE IF NOT EXISTS sys_user (
    id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    username   VARCHAR(50)     NOT NULL,
    password   VARCHAR(100)    NOT NULL COMMENT 'BCrypt',
    nickname   VARCHAR(50)     NOT NULL DEFAULT '',
    status     TINYINT         NOT NULL DEFAULT 1 COMMENT '1 正常 / 0 禁用',
    created_at DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_username (username)
) ENGINE = InnoDB COMMENT = '用户';

CREATE TABLE IF NOT EXISTS sys_role (
    id   BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    code VARCHAR(32)     NOT NULL COMMENT 'ADMIN / ORGANIZER / STUDENT',
    name VARCHAR(32)     NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_code (code)
) ENGINE = InnoDB COMMENT = '角色';

CREATE TABLE IF NOT EXISTS sys_user_role (
    user_id BIGINT UNSIGNED NOT NULL,
    role_id BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (user_id, role_id),
    KEY idx_role_id (role_id)
) ENGINE = InnoDB COMMENT = '用户角色';

-- 三个种子账号，密码均为 123456
INSERT IGNORE INTO sys_role (code, name)
VALUES ('ADMIN', '管理员'),
       ('ORGANIZER', '主办方'),
       ('STUDENT', '学生');

INSERT IGNORE INTO sys_user (username, password, nickname, status)
VALUES ('admin', '$2a$10$qaJtvd.AJmsqYDKGxfWXM.bYyyf55T/yLH0WAnUBCdqBarNHfBj4q', '管理员', 1),
       ('organizer', '$2a$10$qaJtvd.AJmsqYDKGxfWXM.bYyyf55T/yLH0WAnUBCdqBarNHfBj4q', '主办方', 1),
       ('student', '$2a$10$qaJtvd.AJmsqYDKGxfWXM.bYyyf55T/yLH0WAnUBCdqBarNHfBj4q', '学生', 1);

INSERT IGNORE INTO sys_user_role (user_id, role_id)
SELECT u.id, r.id
FROM sys_user u
         JOIN sys_role r ON r.code = 'ADMIN'
WHERE u.username = 'admin';

INSERT IGNORE INTO sys_user_role (user_id, role_id)
SELECT u.id, r.id
FROM sys_user u
         JOIN sys_role r ON r.code = 'ORGANIZER'
WHERE u.username = 'organizer';

INSERT IGNORE INTO sys_user_role (user_id, role_id)
SELECT u.id, r.id
FROM sys_user u
         JOIN sys_role r ON r.code = 'STUDENT'
WHERE u.username = 'student';

-- Day 3：活动 / 票种

CREATE TABLE IF NOT EXISTS activity (
    id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organizer_id  BIGINT UNSIGNED NOT NULL COMMENT 'sys_user.id',
    title         VARCHAR(100)    NOT NULL,
    description   VARCHAR(2000)   NOT NULL DEFAULT '',
    location      VARCHAR(200)    NOT NULL,
    start_time    DATETIME        NOT NULL,
    end_time      DATETIME        NOT NULL,
    status        VARCHAR(16)     NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT / PENDING / APPROVED / REJECTED',
    reject_reason VARCHAR(200)    NOT NULL DEFAULT '',
    created_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_organizer_id (organizer_id),
    KEY idx_status_start (status, start_time)
) ENGINE = InnoDB COMMENT = '活动';

CREATE TABLE IF NOT EXISTS ticket_type (
    id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    activity_id BIGINT UNSIGNED NOT NULL,
    name        VARCHAR(50)     NOT NULL,
    price       DECIMAL(10, 2)  NOT NULL DEFAULT 0.00,
    stock       INT             NOT NULL COMMENT '总库存',
    remaining   INT             NOT NULL COMMENT '剩余库存，抢票时扣减',
    created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_activity_name (activity_id, name),
    KEY idx_activity_id (activity_id)
) ENGINE = InnoDB COMMENT = '票种';

-- Day 6：订单 / 票

CREATE TABLE IF NOT EXISTS orders (
    id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    order_no       VARCHAR(40)     NOT NULL,
    user_id        BIGINT UNSIGNED NOT NULL,
    activity_id    BIGINT UNSIGNED NOT NULL,
    ticket_type_id BIGINT UNSIGNED NOT NULL,
    amount         DECIMAL(10, 2)  NOT NULL DEFAULT 0.00,
    status         VARCHAR(20)     NOT NULL DEFAULT 'PENDING_PAY' COMMENT 'PENDING_PAY / PAID / CANCELLED / REFUNDED',
    created_at     DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at     DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    active_user_activity VARCHAR(64) GENERATED ALWAYS AS (
        IF(status IN ('PENDING_PAY', 'PAID'), CONCAT(user_id, ':', activity_id), NULL)
    ) STORED COMMENT '仅有效订单占位：CANCELLED/REFUNDED 为 NULL',
    PRIMARY KEY (id),
    UNIQUE KEY uk_order_no (order_no),
    UNIQUE KEY uk_active_user_activity (active_user_activity),
    KEY idx_user_created (user_id, created_at),
    KEY idx_ticket_type_id (ticket_type_id),
    KEY idx_status_created (status, created_at)
) ENGINE = InnoDB COMMENT = '订单';

CREATE TABLE IF NOT EXISTS ticket (
    id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    ticket_code VARCHAR(64)     NOT NULL COMMENT '票码（核销用）',
    order_id    BIGINT UNSIGNED NOT NULL,
    user_id     BIGINT UNSIGNED NOT NULL,
    activity_id BIGINT UNSIGNED NOT NULL,
    status      VARCHAR(16)     NOT NULL DEFAULT 'VALID' COMMENT 'VALID / USED / VOID',
    created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    active_ticket_user VARCHAR(64) GENERATED ALWAYS AS (
        IF(status IN ('VALID', 'USED'), CONCAT(activity_id, ':', user_id), NULL)
    ) STORED COMMENT '仅有效票占位：VOID 为 NULL',
    PRIMARY KEY (id),
    UNIQUE KEY uk_ticket_code (ticket_code),
    UNIQUE KEY uk_order_id (order_id),
    UNIQUE KEY uk_active_ticket_user (active_ticket_user),
    KEY idx_activity_id (activity_id)
) ENGINE = InnoDB COMMENT = '票（支付后出票）';

-- Day 8：支付 / 下单幂等记录

CREATE TABLE IF NOT EXISTS idempotency_record (
    id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id    BIGINT UNSIGNED NOT NULL,
    idem_key   VARCHAR(64)     NOT NULL,
    scope      VARCHAR(20)     NOT NULL COMMENT 'ORDER_CREATE / ORDER_PAY',
    biz_id     BIGINT UNSIGNED NULL COMMENT 'orders.id',
    created_at DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_user_key (user_id, idem_key)
) ENGINE = InnoDB COMMENT = '幂等键记录';

-- Day 10：退款申请

CREATE TABLE IF NOT EXISTS refund_request (
    id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    order_id    BIGINT UNSIGNED NOT NULL,
    user_id     BIGINT UNSIGNED NOT NULL,
    activity_id BIGINT UNSIGNED NOT NULL,
    status      VARCHAR(16)     NOT NULL DEFAULT 'PENDING' COMMENT 'PENDING / APPROVED / REJECTED',
    reviewed_by BIGINT UNSIGNED NULL COMMENT '审核人 sys_user.id',
    reviewed_at DATETIME        NULL,
    created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_order_id (order_id),
    KEY idx_activity_status (activity_id, status),
    KEY idx_user_id (user_id)
) ENGINE = InnoDB COMMENT = '退款申请';
