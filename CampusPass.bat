@echo off
chcp 936 >nul
setlocal EnableExtensions
set "ROOT=%~dp0"
cd /d "%ROOT%"

echo ============================================
echo   CampusPass 一键启动
echo ============================================
call "%ROOT%scripts\start-all.bat" --with-frontend
if errorlevel 1 (
  echo.
  echo 启动失败，请查看上面的提示。
  echo 日志：%ROOT%backend.log  /  %ROOT%frontend.log
  pause
  exit /b 1
)

if /I "%~1"=="--no-open" goto :done
echo.
echo 正在打开浏览器 http://localhost:5174 ...
start "" "http://localhost:5174"
:done
ping -n 4 127.0.0.1 >nul
endlocal
