@echo off
chcp 936 >nul
set "ROOT=%~dp0"
call "%ROOT%scripts\stop-all.bat"
echo 已停止后端、前端和 Redis（MySQL 服务保持运行）。
ping -n 3 127.0.0.1 >nul
