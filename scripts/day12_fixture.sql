-- Day 12 我的订单 / 我的活动 / 主办方活动列表测试数据（可重复执行）
USE campuspass;

-- organizer2（单独可跑兜底）
INSERT IGNORE INTO sys_user (username, password, nickname, status)
SELECT 'organizer2', password, '主办方2', 1 FROM sys_user WHERE username = 'organizer';

INSERT IGNORE INTO sys_user_role (user_id, role_id)
SELECT u.id, r.id
FROM sys_user u
         JOIN sys_role r ON r.code = 'ORGANIZER'
WHERE u.username = 'organizer2';

-- 干净测试学生 stu200..stu203（之前测试没用过）
INSERT IGNORE INTO sys_user (username, password, nickname, status)
WITH RECURSIVE seq(n) AS (
    SELECT 200
    UNION ALL
    SELECT n + 1 FROM seq WHERE n < 203
)
SELECT CONCAT('stu', seq.n), s.password, CONCAT('测试学生', seq.n), 1
FROM seq
CROSS JOIN (SELECT password FROM sys_user WHERE username = 'student') s;

INSERT IGNORE INTO sys_user_role (user_id, role_id)
SELECT u.id, r.id
FROM sys_user u
         JOIN sys_role r ON r.code = 'STUDENT'
WHERE u.username IN ('stu200', 'stu201', 'stu202', 'stu203');

-- 活动「Day12 我的订单测试」+ 票种「日票」15.00 stock=10
INSERT INTO activity (organizer_id, title, description, location, start_time, end_time, status)
SELECT 2, 'Day12 我的订单测试', '', '测试场地', '2026-12-31 19:00:00', '2026-12-31 21:00:00', 'APPROVED'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM activity WHERE title = 'Day12 我的订单测试');

INSERT INTO ticket_type (activity_id, name, price, stock, remaining)
SELECT a.id, '日票', 15.00, 10, 10
FROM activity a
WHERE a.title = 'Day12 我的订单测试'
  AND NOT EXISTS (SELECT 1 FROM ticket_type t WHERE t.activity_id = a.id AND t.name = '日票');

-- 活动「Day12 时间分类测试」+ 票种「日票」5.00 stock=3
INSERT INTO activity (organizer_id, title, description, location, start_time, end_time, status)
SELECT 2, 'Day12 时间分类测试', '', '测试场地', '2026-12-31 19:00:00', '2026-12-31 21:00:00', 'APPROVED'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM activity WHERE title = 'Day12 时间分类测试');

INSERT INTO ticket_type (activity_id, name, price, stock, remaining)
SELECT a.id, '日票', 5.00, 3, 3
FROM activity a
WHERE a.title = 'Day12 时间分类测试'
  AND NOT EXISTS (SELECT 1 FROM ticket_type t WHERE t.activity_id = a.id AND t.name = '日票');

SELECT a.id AS activity_id, a.title, t.id AS ticket_type_id, t.name, t.stock, t.remaining
FROM activity a
         JOIN ticket_type t ON t.activity_id = a.id
WHERE a.title IN ('Day12 我的订单测试', 'Day12 时间分类测试')
ORDER BY a.id;
