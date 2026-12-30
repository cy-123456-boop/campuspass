@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title CampusPass 并发压测（120 并发抢 100 张）

echo ============================================
echo   CampusPass 并发压测（day6_grab.js flood 25 120）
echo ============================================
curl.exe -fsS -o nul http://127.0.0.1:8081/api/health
if errorlevel 1 (
  echo.
  echo 后端没在运行：请先双击桌面 CampusPass 图标启动服务，再回来双击本文件。
  echo.
  pause
  exit /b 1
)

echo [1/3] 重置活动 20 的订单/票/退款与库存...
mysql -uroot -p123456 -e "DELETE FROM campuspass.refund_request WHERE activity_id=20; DELETE FROM campuspass.ticket WHERE activity_id=20; DELETE FROM campuspass.orders WHERE activity_id=20; UPDATE campuspass.ticket_type SET remaining=stock WHERE id=25;" 2>nul
echo [2/3] 删除 Redis 库存 key...
"D:\dev\redis\redis-cli.exe" del campuspass:stock:tt:25 >nul
echo [3/3] 发起 120 并发抢 100 张...
node scripts\day6_grab.js flood 25 120
echo.
echo ============================================
echo   压测结束（最后一行应为：可售 100，成功 100，超卖 0）
echo ============================================
pause
endlocal
