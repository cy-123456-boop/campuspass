@echo off
chcp 936 >nul
setlocal EnableExtensions

rem CampusPass 一键启动：MySQL + Redis + 后端（可选前端）
rem 用法：scripts\start-all.bat [--with-frontend] [--build]

set "ROOT=%~dp0.."
for %%I in ("%ROOT%") do set "ROOT=%%~fI"

set "WITH_FRONTEND="
set "DO_BUILD="
for %%A in (%*) do (
  if /I "%%~A"=="--with-frontend" set "WITH_FRONTEND=1"
  if /I "%%~A"=="--build" set "DO_BUILD=1"
)

if not defined MYSQL_HOST set "MYSQL_HOST=127.0.0.1"
if not defined MYSQL_PORT set "MYSQL_PORT=3306"
if not defined MYSQL_USER set "MYSQL_USER=root"
if not defined MYSQL_PWD set "MYSQL_PWD=123456"
if not defined REDIS_DIR set "REDIS_DIR=D:\dev\redis"
if not defined BACKEND_PORT set "BACKEND_PORT=8081"
if not defined FRONTEND_PORT set "FRONTEND_PORT=5174"

echo [start-all] ROOT = %ROOT%

rem ---------- 1) MySQL ----------
netstat -ano | findstr /C:":%MYSQL_PORT% " | findstr /C:"LISTENING" >nul
if errorlevel 1 (
  echo [start-all] MySQL 未监听 %MYSQL_PORT%，尝试 net start MySQL ...
  net start MySQL >nul 2>&1
  netstat -ano | findstr /C:":%MYSQL_PORT% " | findstr /C:"LISTENING" >nul
  if errorlevel 1 (
    echo [start-all] 失败：MySQL 未启动。请以管理员身份执行 net start MySQL，或手动启动 MySQL 后重试。
    exit /b 1
  )
)
echo [start-all] MySQL OK  ^(%MYSQL_HOST%:%MYSQL_PORT%^)

rem ---------- 1b) 首次运行：库不存在则导入 schema.sql ----------
mysql -h%MYSQL_HOST% -P%MYSQL_PORT% -u%MYSQL_USER% -N -e "SHOW DATABASES LIKE 'campuspass';" 2>nul | findstr /C:"campuspass" >nul
if errorlevel 1 (
  echo [start-all] 库 campuspass 不存在，导入 sql/schema.sql ...
  mysql -h%MYSQL_HOST% -P%MYSQL_PORT% -u%MYSQL_USER% --default-character-set=utf8mb4 < "%ROOT%\sql\schema.sql"
  if errorlevel 1 (
    echo [start-all] 失败：导库失败，请检查 MySQL 账号密码（MYSQL_USER / MYSQL_PWD）。
    exit /b 1
  )
)

rem ---------- 2) Redis ----------
netstat -ano | findstr /C:":6379 " | findstr /C:"LISTENING" >nul
if errorlevel 1 (
  if not exist "%REDIS_DIR%\redis-server.exe" (
    echo [start-all] 失败：找不到 %REDIS_DIR%\redis-server.exe，请设置 REDIS_DIR 环境变量。
    exit /b 1
  )
  echo [start-all] Redis 未监听 6379，启动 redis-server ...
  start "campuspass-redis" /min /d "%REDIS_DIR%" "%REDIS_DIR%\redis-server.exe" "%REDIS_DIR%\redis.windows.conf"
  set "REDIS_UP="
  for /l %%i in (1,1,15) do (
    if not defined REDIS_UP (
      netstat -ano | findstr /C:":6379 " | findstr /C:"LISTENING" >nul && set "REDIS_UP=1"
      if not defined REDIS_UP ping -n 2 127.0.0.1 >nul
    )
  )
  if not defined REDIS_UP (
    echo [start-all] 失败：Redis 启动超时。
    exit /b 1
  )
)
echo [start-all] Redis OK  ^(127.0.0.1:6379^)

rem ---------- 3) 后端 ----------
netstat -ano | findstr /C:":%BACKEND_PORT% " | findstr /C:"LISTENING" >nul
if errorlevel 1 (
  if defined DO_BUILD (
    echo [start-all] 重新打包后端 ...
    pushd "%ROOT%\backend"
    call mvn -q -DskipTests package
    if errorlevel 1 (
      popd
      echo [start-all] 失败：mvn package 失败。
      exit /b 1
    )
    popd
  )
  if not exist "%ROOT%\backend\target\campuspass-backend-0.1.0.jar" (
    echo [start-all] 未找到 jar，先打包 ...
    pushd "%ROOT%\backend"
    call mvn -q -DskipTests package
    if errorlevel 1 (
      popd
      echo [start-all] 失败：mvn package 失败。
      exit /b 1
    )
    popd
  )
  echo [start-all] 启动后端（日志 %ROOT%\backend.log）...
  start "campuspass-backend" /min /d "%ROOT%\backend" cmd /c "java -Dstdout.encoding=UTF-8 -jar target\campuspass-backend-0.1.0.jar > ..\backend.log 2>&1"
  call :wait_http "http://127.0.0.1:%BACKEND_PORT%/api/health" 60 "后端"
  if errorlevel 1 exit /b 1
) else (
  echo [start-all] 后端已在运行 :%BACKEND_PORT%
)
echo [start-all] 后端 OK  http://127.0.0.1:%BACKEND_PORT%/api/health

rem ---------- 4) 前端（可选） ----------
if defined WITH_FRONTEND (
  netstat -ano | findstr /C:":%FRONTEND_PORT% " | findstr /C:"LISTENING" >nul
  if errorlevel 1 (
    if not exist "%ROOT%\frontend\node_modules" (
      echo [start-all] 首次运行前端，npm install ...
      pushd "%ROOT%\frontend"
      call npm install
      if errorlevel 1 (
        popd
        echo [start-all] 失败：npm install 失败。
        exit /b 1
      )
      popd
    )
    echo [start-all] 启动前端 Vite（日志 %ROOT%\frontend.log）...
    start "campuspass-frontend" /min /d "%ROOT%\frontend" cmd /c "npm run dev > ..\frontend.log 2>&1"
    call :wait_port %FRONTEND_PORT% 60 "前端"
    if errorlevel 1 exit /b 1
  ) else (
    echo [start-all] 前端已在运行 :%FRONTEND_PORT%
  )
  echo [start-all] 前端 OK  http://localhost:%FRONTEND_PORT%
)

echo.
echo [start-all] 全部就绪：
echo   后端 API   http://127.0.0.1:%BACKEND_PORT%/api/health
echo   前端页面   http://localhost:%FRONTEND_PORT%  （加 --with-frontend 才启动）
echo   MySQL      %MYSQL_HOST%:%MYSQL_PORT%    Redis 127.0.0.1:6379
echo   停止       scripts\stop-all.bat
endlocal
exit /b 0

:wait_http
rem %1=url %2=秒数 %3=名字；成功返回 0
set "WAIT_OK="
for /l %%i in (1,1,%2) do (
  if not defined WAIT_OK (
    curl.exe -s -o nul -w "%%{http_code}" "%~1" | findstr /C:"200" >nul && set "WAIT_OK=1"
    if not defined WAIT_OK ping -n 2 127.0.0.1 >nul
  )
)
if not defined WAIT_OK (
  echo [start-all] 失败：%~3 在 %2 秒内未就绪，请查看日志。
  exit /b 1
)
exit /b 0

:wait_port
rem %1=端口 %2=秒数 %3=名字
set "WAIT_OK="
for /l %%i in (1,1,%2) do (
  if not defined WAIT_OK (
    netstat -ano | findstr /C:":%~1 " | findstr /C:"LISTENING" >nul && set "WAIT_OK=1"
    if not defined WAIT_OK ping -n 2 127.0.0.1 >nul
  )
)
if not defined WAIT_OK (
  echo [start-all] 失败：%~3 在 %2 秒内未监听端口 %~1，请查看日志。
  exit /b 1
)
exit /b 0
