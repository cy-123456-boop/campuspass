-- Day 11 报名名单 / 核销台测试数据（可重复执行）
USE campuspass;

-- organizer2（Day10 fixture 也建过，这里保证单独可跑）
INSERT IGNORE INTO sys_user (username, password, nickname, status)
SELECT 'organizer2', password, '主办方2', 1 FROM sys_user WHERE username = 'organizer';

INSERT IGNORE INTO sys_user_role (user_id, role_id)
SELECT u.id, r.id
FROM sys_user u
         JOIN sys_role r ON r.code = 'ORGANIZER'
WHERE u.username = 'organizer2';

-- 活动 16「Day11 核销测试」+ 票种 21「核销票」stock=5（organizer 自己的活动）
INSERT INTO activity (organizer_id, title, description, location, start_time, end_time, status)
SELECT 2, 'Day11 核销测试', '', '测试场地', '2026-12-31 19:00:00', '2026-12-31 21:00:00', 'APPROVED'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM activity WHERE title = 'Day11 核销测试');

INSERT INTO ticket_type (activity_id, name, price, stock, remaining)
SELECT a.id, '核销票', 12.00, 5, 5
FROM activity a
WHERE a.title = 'Day11 核销测试'
  AND NOT EXISTS (SELECT 1 FROM ticket_type t WHERE t.activity_id = a.id AND t.name = '核销票');

-- 活动 17「Day11 别人的核销」+ 票种 22「核销票」stock=2（organizer2 的活动，测跨主办方 403）
INSERT INTO activity (organizer_id, title, description, location, start_time, end_time, status)
SELECT u.id, 'Day11 别人的核销', '', '测试场地', '2026-12-31 19:00:00', '2026-12-31 21:00:00', 'APPROVED'
FROM sys_user u
WHERE u.username = 'organizer2'
  AND NOT EXISTS (SELECT 1 FROM activity WHERE title = 'Day11 别人的核销');

INSERT INTO ticket_type (activity_id, name, price, stock, remaining)
SELECT a.id, '核销票', 12.00, 2, 2
FROM activity a
WHERE a.title = 'Day11 别人的核销'
  AND NOT EXISTS (SELECT 1 FROM ticket_type t WHERE t.activity_id = a.id AND t.name = '核销票');

SELECT a.id AS activity_id, a.title, t.id AS ticket_type_id, t.name, t.stock, t.remaining
FROM activity a
         JOIN ticket_type t ON t.activity_id = a.id
WHERE a.title IN ('Day11 核销测试', 'Day11 别人的核销')
ORDER BY a.id;
