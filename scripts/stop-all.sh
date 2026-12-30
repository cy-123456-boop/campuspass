#!/usr/bin/env bash
# CampusPass 停止：后端 + 前端 + Redis（MySQL 服务保持运行）
# 用法：bash scripts/stop-all.sh [--keep-redis]
set -uo pipefail

BACKEND_PORT="${BACKEND_PORT:-8081}"
FRONTEND_PORT="${FRONTEND_PORT:-5174}"
KEEP_REDIS=0
for arg in "$@"; do
  case "$arg" in
    --keep-redis) KEEP_REDIS=1 ;;
    *) echo "[stop-all] 未知参数: $arg（可用 --keep-redis）"; exit 2 ;;
  esac
done

kill_port() { # port name
  local port="$1" name="$2" pids pid found=0
  pids="$(netstat -ano 2>/dev/null | grep -E "[:.]$port[[:space:]]" | grep LISTENING | awk '{print $NF}' | sort -u)"
  for pid in $pids; do
    [ "$pid" = "0" ] && continue
    if taskkill //PID "$pid" //F >/dev/null 2>&1 || kill -9 "$pid" >/dev/null 2>&1; then
      echo "[stop-all] 已停止 $name (PID $pid, 端口 $port)"
      found=1
    fi
  done
  [ "$found" = "0" ] && echo "[stop-all] $name 未在运行 (端口 $port)"
}

kill_port "$BACKEND_PORT" backend
kill_port "$FRONTEND_PORT" frontend
[ "$KEEP_REDIS" = "1" ] || kill_port 6379 redis
echo "[stop-all] 完成（MySQL 服务保持运行）"
