#!/usr/bin/env bash
# CampusPass 一键启动：MySQL + Redis + 后端（--with-frontend 同时起前端；--build 强制重新打包）
# 用法：bash scripts/start-all.sh [--with-frontend] [--build]
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WITH_FRONTEND=0
DO_BUILD=0
for arg in "$@"; do
  case "$arg" in
    --with-frontend) WITH_FRONTEND=1 ;;
    --build) DO_BUILD=1 ;;
    *) echo "[start-all] 未知参数: $arg（可用 --with-frontend / --build）"; exit 2 ;;
  esac
done

MYSQL_HOST="${MYSQL_HOST:-127.0.0.1}"
MYSQL_PORT="${MYSQL_PORT:-3306}"
MYSQL_USER="${MYSQL_USER:-root}"
MYSQL_PWD="${MYSQL_PWD:-123456}"
REDIS_DIR="${REDIS_DIR:-D:/dev/redis}"
BACKEND_PORT="${BACKEND_PORT:-8081}"
FRONTEND_PORT="${FRONTEND_PORT:-5174}"
export MYSQL_PWD

port_listening() {
  netstat -ano 2>/dev/null | grep -E "[:.]$1[[:space:]]" | grep -q LISTENING
}

wait_port() { # port seconds name
  for _ in $(seq 1 "$2"); do
    port_listening "$1" && return 0
    sleep 1
  done
  echo "[start-all] 失败：$3 在 $2 秒内未监听端口 $1" >&2
  return 1
}

echo "[start-all] ROOT = $ROOT"

# 1) MySQL：已监听则跳过；否则尝试启动服务
if ! port_listening "$MYSQL_PORT"; then
  echo "[start-all] MySQL 未监听 $MYSQL_PORT，尝试启动服务 MySQL ..."
  if command -v net >/dev/null 2>&1; then
    net start MySQL >/dev/null 2>&1 || true
  elif command -v systemctl >/dev/null 2>&1; then
    sudo systemctl start mysql >/dev/null 2>&1 || true
  elif command -v service >/dev/null 2>&1; then
    sudo service mysql start >/dev/null 2>&1 || true
  fi
  if ! port_listening "$MYSQL_PORT"; then
    echo "[start-all] 失败：MySQL 未启动。请以管理员身份执行 net start MySQL（或手动启动 MySQL）后重试。" >&2
    exit 1
  fi
fi
echo "[start-all] MySQL OK ($MYSQL_HOST:$MYSQL_PORT)"

# 1b) 首次运行：库不存在则导入 schema.sql
if ! mysql -h"$MYSQL_HOST" -P"$MYSQL_PORT" -u"$MYSQL_USER" -N -e "SHOW DATABASES LIKE 'campuspass';" 2>/dev/null | grep -q campuspass; then
  echo "[start-all] 库 campuspass 不存在，导入 sql/schema.sql ..."
  mysql -h"$MYSQL_HOST" -P"$MYSQL_PORT" -u"$MYSQL_USER" --default-character-set=utf8mb4 < "$ROOT/sql/schema.sql"
fi

# 2) Redis：已监听则跳过；否则起 redis-server
if ! port_listening 6379; then
  if [ -x "$REDIS_DIR/redis-server.exe" ]; then
    echo "[start-all] Redis 未监听 6379，启动 redis-server ..."
    (cd "$REDIS_DIR" && ./redis-server.exe redis.windows.conf >/dev/null 2>&1 &)
  elif [ -x "$REDIS_DIR/redis-server" ]; then
    echo "[start-all] Redis 未监听 6379，启动 redis-server ..."
    (cd "$REDIS_DIR" && ./redis-server >/dev/null 2>&1 &)
  elif command -v redis-server >/dev/null 2>&1; then
    redis-server --daemonize yes >/dev/null 2>&1
  else
    echo "[start-all] 失败：找不到 redis-server（REDIS_DIR=$REDIS_DIR）" >&2
    exit 1
  fi
  wait_port 6379 15 "Redis"
fi
echo "[start-all] Redis OK (127.0.0.1:6379)"

# 3) 后端：没在跑才启动；jar 缺失或 --build 时先打包；等 /api/health 200
if ! port_listening "$BACKEND_PORT"; then
  JAR="$ROOT/backend/target/campuspass-backend-0.1.0.jar"
  if [ "$DO_BUILD" = "1" ] || [ ! -f "$JAR" ]; then
    echo "[start-all] 打包后端（mvn -q -DskipTests package）..."
    (cd "$ROOT/backend" && mvn -q -DskipTests package)
  fi
  echo "[start-all] 启动后端（日志 $ROOT/backend.log）..."
  (cd "$ROOT/backend" && nohup java -Dstdout.encoding=UTF-8 -jar target/campuspass-backend-0.1.0.jar > "$ROOT/backend.log" 2>&1 &)
  UP=0
  for _ in $(seq 1 60); do
    if curl -fsS -o /dev/null "http://127.0.0.1:$BACKEND_PORT/api/health" 2>/dev/null; then
      UP=1
      break
    fi
    sleep 1
  done
  if [ "$UP" != "1" ]; then
    echo "[start-all] 失败：后端 60 秒内未就绪，查看 $ROOT/backend.log" >&2
    exit 1
  fi
else
  echo "[start-all] 后端已在运行 :$BACKEND_PORT"
fi
echo "[start-all] 后端 OK  http://127.0.0.1:$BACKEND_PORT/api/health"

# 4) 前端（可选）：--with-frontend 才启动 Vite
if [ "$WITH_FRONTEND" = "1" ]; then
  if ! port_listening "$FRONTEND_PORT"; then
    if [ ! -d "$ROOT/frontend/node_modules" ]; then
      echo "[start-all] 首次运行前端，npm install ..."
      (cd "$ROOT/frontend" && npm install)
    fi
    echo "[start-all] 启动前端 Vite（日志 $ROOT/frontend.log）..."
    (cd "$ROOT/frontend" && nohup npm run dev > "$ROOT/frontend.log" 2>&1 &)
    wait_port "$FRONTEND_PORT" 60 "前端"
  else
    echo "[start-all] 前端已在运行 :$FRONTEND_PORT"
  fi
  echo "[start-all] 前端 OK  http://localhost:$FRONTEND_PORT"
fi

echo
echo "[start-all] 全部就绪："
echo "  后端 API   http://127.0.0.1:$BACKEND_PORT/api/health"
echo "  前端页面   http://localhost:$FRONTEND_PORT  （加 --with-frontend 才启动）"
echo "  MySQL      $MYSQL_HOST:$MYSQL_PORT    Redis 127.0.0.1:6379"
echo "  停止       bash scripts/stop-all.sh"
