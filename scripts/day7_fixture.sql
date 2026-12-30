-- Day 7 抢票并发 / 补偿 / 状态机测试数据（可重复执行）
USE campuspass;

-- 120 个测试学生 stu01..stu120（stu01..30 已存在会被 IGNORE 跳过；密码同种子账号 123456）
-- 注意：LPAD(100, 2, '0') 在 MySQL 会截断成 '10'，所以这里用 IF 补零
INSERT IGNORE INTO sys_user (username, password, nickname, status)
WITH RECURSIVE seq(n) AS (
    SELECT 1
    UNION ALL
    SELECT n + 1 FROM seq WHERE n < 120
)
SELECT CONCAT('stu', IF(seq.n < 10, '0', ''), seq.n), s.password, CONCAT('测试学生', LPAD(seq.n, 2, '0')), 1
FROM seq
CROSS JOIN (SELECT password FROM sys_user WHERE username = 'student') s;

INSERT IGNORE INTO sys_user_role (user_id, role_id)
SELECT u.id, r.id
FROM sys_user u
         JOIN sys_role r ON r.code = 'STUDENT'
WHERE u.username REGEXP '^stu[0-9]+$';

-- Day 7 测试活动 1：抢票并发验收（Lua票 stock=100）
INSERT INTO activity (organizer_id, title, description, location, start_time, end_time, status)
SELECT 2, 'Day7 抢票压测', '', '测试场地', '2026-12-31 19:00:00', '2026-12-31 21:00:00', 'APPROVED'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM activity WHERE title = 'Day7 抢票压测');

INSERT INTO ticket_type (activity_id, name, price, stock, remaining)
SELECT a.id, 'Lua票', 2.00, 100, 100
FROM activity a
WHERE a.title = 'Day7 抢票压测'
  AND NOT EXISTS (SELECT 1 FROM ticket_type t WHERE t.activity_id = a.id AND t.name = 'Lua票');

-- Day 7 测试活动 2：pay / cancel 状态机验收（状态票 stock=5，单独一个活动避免和抢票压测的一人一单冲突）
INSERT INTO activity (organizer_id, title, description, location, start_time, end_time, status)
SELECT 2, 'Day7 状态机测试', '', '测试场地', '2026-12-31 19:00:00', '2026-12-31 21:00:00', 'APPROVED'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM activity WHERE title = 'Day7 状态机测试');

INSERT INTO ticket_type (activity_id, name, price, stock, remaining)
SELECT a.id, '状态票', 3.00, 5, 5
FROM activity a
WHERE a.title = 'Day7 状态机测试'
  AND NOT EXISTS (SELECT 1 FROM ticket_type t WHERE t.activity_id = a.id AND t.name = '状态票');

SELECT a.id AS activity_id, a.title, t.id AS ticket_type_id, t.name, t.stock, t.remaining
FROM activity a
         JOIN ticket_type t ON t.activity_id = a.id
WHERE a.title IN ('Day7 抢票压测', 'Day7 状态机测试')
ORDER BY a.id, t.id;
