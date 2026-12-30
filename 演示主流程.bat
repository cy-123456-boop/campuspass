@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title CampusPass 主流程演示（day14_e2e_demo.js）

echo ============================================
echo   CampusPass 主流程演示（day14_e2e_demo.js）
echo ============================================
curl.exe -fsS -o nul http://127.0.0.1:8081/api/health
if errorlevel 1 (
  echo.
  echo 后端没在运行：请先双击桌面 CampusPass 图标启动服务，再回来双击本文件。
  echo.
  pause
  exit /b 1
)

node scripts\day14_e2e_demo.js
echo.
echo ============================================
echo   演示结束（上面最后一行应为 [result] ALL PASS，共 20 项 PASS）
echo ============================================
pause
endlocal
