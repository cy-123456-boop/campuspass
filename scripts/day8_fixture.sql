-- Day 8 支付 / 幂等测试数据（可重复执行）
USE campuspass;

-- 一个专门的 APPROVED 测试活动 + 票种「支付票」stock=10
INSERT INTO activity (organizer_id, title, description, location, start_time, end_time, status)
SELECT 2, 'Day8 支付幂等测试', '', '测试场地', '2026-12-31 19:00:00', '2026-12-31 21:00:00', 'APPROVED'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM activity WHERE title = 'Day8 支付幂等测试');

INSERT INTO ticket_type (activity_id, name, price, stock, remaining)
SELECT a.id, '支付票', 8.80, 10, 10
FROM activity a
WHERE a.title = 'Day8 支付幂等测试'
  AND NOT EXISTS (SELECT 1 FROM ticket_type t WHERE t.activity_id = a.id AND t.name = '支付票');

SELECT a.id AS activity_id, t.id AS ticket_type_id, t.name, t.stock, t.remaining
FROM activity a
         JOIN ticket_type t ON t.activity_id = a.id
WHERE a.title = 'Day8 支付幂等测试'
  AND t.name = '支付票';
