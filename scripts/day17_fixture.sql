-- Day 17 并发压测数据（可重复执行）：把测试学生补到 stu01..stu500（500 并发抢 100 张用）
-- stu01..stu120 及 stu200..211 已存在会被 IGNORE 跳过；密码同种子账号 123456
USE campuspass;

INSERT IGNORE INTO sys_user (username, password, nickname, status)
WITH RECURSIVE seq(n) AS (
    SELECT 1
    UNION ALL
    SELECT n + 1 FROM seq WHERE n < 500
)
SELECT CONCAT('stu', IF(seq.n < 10, '0', ''), seq.n), s.password, CONCAT('测试学生', LPAD(seq.n, 3, '0')), 1
FROM seq
CROSS JOIN (SELECT password FROM sys_user WHERE username = 'student') s;

INSERT IGNORE INTO sys_user_role (user_id, role_id)
SELECT u.id, r.id
FROM sys_user u
         JOIN sys_role r ON r.code = 'STUDENT'
WHERE u.username REGEXP '^stu[0-9]+$';

SELECT COUNT(*) AS stu_users FROM sys_user WHERE username REGEXP '^stu[0-9]+$';
