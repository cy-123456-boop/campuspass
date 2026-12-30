-- Day 14 演示 / 并发压测测试数据（可重复执行）
USE campuspass;

-- 演示用干净学生 stu210 / stu211
INSERT IGNORE INTO sys_user (username, password, nickname, status)
WITH RECURSIVE seq(n) AS (
    SELECT 210
    UNION ALL
    SELECT n + 1 FROM seq WHERE n < 211
)
SELECT CONCAT('stu', seq.n), s.password, CONCAT('测试学生', seq.n), 1
FROM seq
CROSS JOIN (SELECT password FROM sys_user WHERE username = 'student') s;

INSERT IGNORE INTO sys_user_role (user_id, role_id)
SELECT u.id, r.id
FROM sys_user u
         JOIN sys_role r ON r.code = 'STUDENT'
WHERE u.username IN ('stu210', 'stu211');

-- 并发抢票验证活动「Day14 并发压测」+ 票种「压测票」stock=100
INSERT INTO activity (organizer_id, title, description, location, start_time, end_time, status)
SELECT 2, 'Day14 并发压测', '', '测试场地', '2026-12-31 19:00:00', '2026-12-31 21:00:00', 'APPROVED'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM activity WHERE title = 'Day14 并发压测');

INSERT INTO ticket_type (activity_id, name, price, stock, remaining)
SELECT a.id, '压测票', 1.00, 100, 100
FROM activity a
WHERE a.title = 'Day14 并发压测'
  AND NOT EXISTS (SELECT 1 FROM ticket_type t WHERE t.activity_id = a.id AND t.name = '压测票');

SELECT a.id AS activity_id, a.title, t.id AS ticket_type_id, t.stock, t.remaining
FROM activity a
         JOIN ticket_type t ON t.activity_id = a.id
WHERE a.title = 'Day14 并发压测';
