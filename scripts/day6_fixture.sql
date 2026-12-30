-- Day 6 抢票并发 / 重复报名测试数据（可重复执行）
USE campuspass;

-- 30 个测试学生 stu01..stu30，密码同种子账号 123456（直接复用 student 的 BCrypt 串）
INSERT IGNORE INTO sys_user (username, password, nickname, status)
WITH RECURSIVE seq(n) AS (
    SELECT 1
    UNION ALL
    SELECT n + 1 FROM seq WHERE n < 30
)
SELECT CONCAT('stu', LPAD(seq.n, 2, '0')), s.password, CONCAT('测试学生', LPAD(seq.n, 2, '0')), 1
FROM seq
CROSS JOIN (SELECT password FROM sys_user WHERE username = 'student') s;

INSERT IGNORE INTO sys_user_role (user_id, role_id)
SELECT u.id, r.id
FROM sys_user u
         JOIN sys_role r ON r.code = 'STUDENT'
WHERE u.username LIKE 'stu__';

-- 一个专门的 APPROVED 测试活动 + 1 个库存 10 的票种
INSERT INTO activity (organizer_id, title, description, location, start_time, end_time, status)
SELECT 2, 'Day6 抢票压测', '', '测试场地', '2026-12-31 19:00:00', '2026-12-31 21:00:00', 'APPROVED'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM activity WHERE title = 'Day6 抢票压测');

INSERT INTO ticket_type (activity_id, name, price, stock, remaining)
SELECT a.id, '压测票', 1.00, 10, 10
FROM activity a
WHERE a.title = 'Day6 抢票压测'
  AND NOT EXISTS (SELECT 1 FROM ticket_type t WHERE t.activity_id = a.id AND t.name = '压测票');

SELECT a.id AS activity_id, t.id AS ticket_type_id, t.stock, t.remaining
FROM activity a
         JOIN ticket_type t ON t.activity_id = a.id
WHERE a.title = 'Day6 抢票压测'
  AND t.name = '压测票';
