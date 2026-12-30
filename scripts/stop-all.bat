@echo off
chcp 936 >nul
setlocal EnableExtensions

rem CampusPass 停止：后端 + 前端 + Redis（MySQL 服务保持运行）
rem 用法：scripts\stop-all.bat [--keep-redis]

set "BACKEND_PORT=8081"
set "FRONTEND_PORT=5174"
set "KEEP_REDIS="
for %%A in (%*) do (
  if /I "%%~A"=="--keep-redis" set "KEEP_REDIS=1"
)

call :kill_port %BACKEND_PORT% backend
call :kill_port %FRONTEND_PORT% frontend
if not defined KEEP_REDIS call :kill_port 6379 redis

echo [stop-all] 完成（MySQL 服务保持运行）
endlocal
exit /b 0

:kill_port
set "STOPPED="
for /f "tokens=5" %%P in ('netstat -ano ^| findstr /C:":%~1 " ^| findstr /C:"LISTENING"') do (
  if not "%%P"=="0" (
    taskkill /PID %%P /F >nul 2>&1
    if not errorlevel 1 (
      echo [stop-all] 已停止 %~2 ^(PID %%P, 端口 %~1^)
      set "STOPPED=1"
    )
  )
)
if not defined STOPPED echo [stop-all] %~2 未在运行 ^(端口 %~1^)
exit /b 0
