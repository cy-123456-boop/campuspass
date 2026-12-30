-- Day 9 超时释放测试数据（可重复执行）
USE campuspass;

-- 一个专门的 APPROVED 测试活动 + 票种「释放票」stock=5
INSERT INTO activity (organizer_id, title, description, location, start_time, end_time, status)
SELECT 2, 'Day9 超时释放测试', '', '测试场地', '2026-12-31 19:00:00', '2026-12-31 21:00:00', 'APPROVED'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM activity WHERE title = 'Day9 超时释放测试');

INSERT INTO ticket_type (activity_id, name, price, stock, remaining)
SELECT a.id, '释放票', 6.60, 5, 5
FROM activity a
WHERE a.title = 'Day9 超时释放测试'
  AND NOT EXISTS (SELECT 1 FROM ticket_type t WHERE t.activity_id = a.id AND t.name = '释放票');

SELECT a.id AS activity_id, t.id AS ticket_type_id, t.name, t.stock, t.remaining
FROM activity a
         JOIN ticket_type t ON t.activity_id = a.id
WHERE a.title = 'Day9 超时释放测试'
  AND t.name = '释放票';
