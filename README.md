# CampusPass · 校园活动预约与电子票务系统

> 校园活动预约 + 电子票务（抢票 → 订单 → 支付出票 → 核销 → 退款）+ 幂等 + 防超卖。
> **状态：功能完成（v1.0）**。技术栈：Spring Boot 3 + Spring Security/JWT + MyBatis-Plus + MySQL 8 + Redis + Vue 3。
> 实测数据均可按脚本复跑（§9）；一键启动见 §7；环境与排查看 `docs/部署说明.md`。

**5 分钟上手**：双击 `CampusPass.bat`（或桌面 `CampusPass` 图标）→ 浏览器打开 `http://localhost:5174`（`student / 123456` 登录）→ 双击 `演示主流程.bat` 看 20 项 `PASS` + `[result] ALL PASS` → 双击 `并发压测.bat` 看 `可售 100，成功 100，超卖 0`。

## 1. 项目简介

学生浏览校园活动并抢票，下单后模拟支付获得电子票码；主办方建活动、提交管理员审核后发布，活动当天在核销台按票码核销；已支付订单可在活动开始前 24 小时申请退款，主办方/管理员审核通过后订单退款、票作废、库存回补。

核心目标：**不超卖、不重复出票/退款、状态迁移可并发、有可复跑的实测数据**。

## 2. 功能清单

- **学生**：登录、活动列表（分页/标题搜索）、活动详情、抢票下单（Redis Lua 预占 + MySQL 条件扣减）、模拟支付出票（票码 `TK`+UUID）、取消、申请退款（24h 截止）、我的订单（状态/创建日期/分页）、我的活动（待参加 / 已参加 / 已失效）。
- **主办方**：登录、我的活动管理（建草稿/编辑/提交审核/**驳回后编辑并重新提交**/`status`+`keyword` 筛选）、报名名单（按票状态筛选）、核销码预览与核销、退款审核（只能审自己活动的申请）。
- **管理员**：活动审核（待审/通过/驳回）、退款审核（全部活动）。
- **系统**：订单超时释放（每 30s 扫描过期未支付订单并回补库存）、`Idempotency-Key` 幂等（下单/支付）、状态迁移统一条件更新（活动 / 订单 / 票 / 退款 / 核销）、订单/票「仅有效状态唯一」、统一鉴权（Spring Security + JWT + Redis 会话 + 禁用用户 403）。

## 3. 技术栈

- 后端：Java 21 / Spring Boot 3.5 / Spring Security 6 + JWT (jjwt 0.12.6) / MyBatis-Plus 3.5 / MySQL 8 / Spring Data Redis (Lettuce) / Maven
- 前端：Vue 3.5 / Vite 5 / Pinia / Vue Router / Element Plus / Axios
- 端口与命名：后端 `8081`、前端 `5174`（Vite `host: 0.0.0.0`，用 `http://localhost:5174` 或局域网 IP 访问）、MySQL `127.0.0.1:3306`、Redis `127.0.0.1:6379` DB0（key 统一前缀 `campuspass:`），工程/包名 `campuspass` / `com.campuspass`

## 4. 架构图

```text
                         ┌──────────────────────────────────────────────┐
                         │        浏览器（学生 / 主办方 / 管理员）         │
                         └──────────────────────┬───────────────────────┘
                                                │ HTTP  /api/**  (Vite proxy)
┌───────────────────────────────────────────────▼───────────────────────────────────────────────┐
│ 前端 Vue 3 + Element Plus（:5174）                                                             │
│  活动列表/详情/抢票 · 我的订单/我的活动 · 我的活动管理 · 核销台 · 退款审核 · 活动审核               │
└───────────────────────────────────────────────┬───────────────────────────────────────────────┘
                                                │ /api/**  JSON + JWT (Authorization: Bearer)
┌───────────────────────────────────────────────▼───────────────────────────────────────────────┐
│ 后端 Spring Boot（:8081）                                                                       │
│  Spring Security：JWT 过滤器 + 路径角色规则（/api/student/** /api/organizer/** /api/admin/**）   │
│  Controller → Service（事务/状态机）→ Mapper(MyBatis-Plus)                                      │
│   auth 鉴权/会话   activity 活动与审核   order 订单/支付/退款/核销/我的订单·活动   web 健康检查    │
│  OrderTimeoutScheduler：每 30s 扫描 PENDING_PAY 超时订单 → 条件更新 CANCELLED + 回补库存        │
└───────────────┬───────────────────────────────────────────────┬───────────────────────────────┘
                │ JDBC（HikariCP）                               │ Lettuce
┌───────────────▼───────────────────────────────┐   ┌───────────▼───────────────────────────────┐
│ MySQL 8：campuspass（:3306）                   │   │ Redis（:6379，DB0，前缀 campuspass:）      │
│ sys_user/sys_role/sys_user_role/activity/      │   │ auth:sess:{userId}   登录会话（7 天）      │
│ ticket_type/orders/ticket/idempotency_record/  │   │ stock:tt:{ticketTypeId}  库存（Lua 预扣/回补）│
│ refund_request                                 │   │ idem:{userId}:{key}  幂等前置锁（TTL 30s）  │
└───────────────────────────────────────────────┘   └───────────────────────────────────────────┘
```

**纯文字版**：浏览器访问前端（Vite :5174，`/api` 代理到 :8081）→ 后端 Spring Boot 的 JWT 过滤器依次校验：JWT 验签 → Redis 会话 `campuspass:auth:sess:{userId}`（登出/踢下线即删）→ `sys_user.status`（禁用 403）→ 路径角色规则（`/api/student/**`、`/api/organizer/**`、`/api/admin/**`）→ Controller/Service 用 MySQL 存业务数据（9 张表）、用 Redis 做会话/库存/幂等前置锁；定时任务在后端进程内扫描超时未付订单。所有数据事实以 MySQL 为准，Redis 只做快速前置与缓存，库存失败有回补、幂等记录与业务同事务。

## 5. 核心设计（一句话版）

| 主题 | 做法 | 日志 |
|---|---|---|
| 不超卖 | Redis Lua 原子预扣（`campuspass:stock:tt:{id}`）→ MySQL 条件更新 `remaining >= 1` 最终裁决 → DB 失败回补 Redis；120 并发抢 100 张 0 超卖 | Day 6/7 |
| 订单状态机 | `PENDING_PAY → PAID / CANCELLED`；`PAID → REFUNDED`；迁移一律条件更新 `WHERE id=? AND status=?`，影响 0 行用 `FOR UPDATE` 当前读 | Day 7/8/10 |
| 超时释放 | 每 30s 扫 `PENDING_PAY` 且 `created_at < now-15min`（`idx_status_created`）；逐单独立事务条件更新 `CANCELLED`，影响 1 行才回补 DB/Redis | Day 9 |
| 幂等 | 下单/支付可选 `Idempotency-Key`：Redis SETNX 前置 + `idempotency_record` `UNIQUE(user_id, idem_key)` 同事务 + 业务条件更新/唯一索引兜底 | Day 8 |
| 退款 | 独立 `refund_request`（`uk_order_id`，`PENDING/APPROVED/REJECTED`，订单无 `REFUNDING`）；距开始 ≥24h 可申请；审核通过条件更新 + 订单 `REFUNDED` + 票 `VOID` + 库存 +1；并发双审核只回补一次 | Day 10 |
| 核销 | `VALID → USED` 条件更新；待审退款票 409、已核销票申请退款 409、作废票 409；并发双核销只成功一次 | Day 11 |
| 仅有效状态唯一 | MySQL 8 生成列 `active_user_activity` / `active_ticket_user`（有效状态占位，`CANCELLED/REFUNDED/VOID` 为 `NULL` 不冲突）+ 唯一索引：取消/超时/退款后可再报同一活动，有效状态仍唯一 | Day 12 |
| 我的订单索引 | `idx_user_created(user_id, created_at)`：`Backward index scan` 无 filesort（迁移前 `Using filesort`） | Day 12 |
| 全链路条件更新 | 活动 submit / approve / reject / 编辑草稿 + 订单 / 票 / 退款 / 核销全部 `UPDATE ... WHERE id=? AND status=?`；影响 0 行 `FOR UPDATE` 当前读 → 409 `当前状态为 X，不允许该操作`；并发双 submit / approve vs reject 只一个生效 | Day 7/8/10/17 |
| 禁用用户拦截 | 登录拦截（403 `账号已被禁用`）+ JWT 过滤器每次请求查 `sys_user.status`：禁用后旧 token 立即 403 `账号已被禁用` | Day 1/17 |
| 驳回后编辑重提 | `REJECTED` 视同可编辑：编辑与重新提交的条件更新为 `WHERE status IN ('DRAFT','REJECTED')`（重提清空 `reject_reason`）；提交/重新提交另带 `start_time > NOW()`，开始时间已过 → 400 `活动开始时间已过，请先编辑修改开始时间`；审核通过同样校验 `start_time > NOW()`，过期 → 400 `活动开始时间已过，不能通过审核`（仍可驳回）；`APPROVED` 仍不可编辑/提交；并发双重重提 1×200 + 1×409 | Day 18 补 |

## 6. 目录结构

```text
campuspass/
├─ CampusPass.bat            一键启动：起服务 + 打开 http://localhost:5174（桌面快捷方式同名）
├─ 停止CampusPass.bat         一键停止：后端 + 前端 + Redis（保留 MySQL 服务）
├─ 演示主流程.bat / 并发压测.bat  双击跑 day14_e2e_demo.js / 重置活动 20 + flood 25 120（桌面快捷方式同名）
├─ backend/                 Spring Boot 后端（com.campuspass.*）
├─ frontend/                Vue 3 + Element Plus 前端
├─ sql/
│  ├─ schema.sql            新库全量建库建表脚本（9 张表 + 种子角色/账号）
│  └─ day12_migration.sql   旧库一次性升级脚本（生成列唯一索引 + idx_user_created）
├─ scripts/
│  ├─ start-all.bat / .sh   一键启动：MySQL + Redis + 后端（--with-frontend 加前端，--build 重打包）
│  ├─ stop-all.bat / .sh    停止后端 + 前端 + Redis（--keep-redis 保留 Redis）
│  ├─ day6_grab.js          抢票并发/重复报名（flood <票种id> <人数> / dup）
│  ├─ day9_timeout_race.js  超时释放 vs pay/cancel 竞态（需后端 100ms 快扫描参数）
│  ├─ day10_refund_flow.js  退款全链路 41 项断言
│  ├─ day11_checkin_flow.js 核销全链路 29 项断言
│  ├─ day12_my_test.js      我的订单/我的活动 + 仅有效状态唯一 27 项断言（需快扫描）
│  ├─ day14_e2e_demo.js     端到端演示 20 项断言（自清理可重复跑）
│  ├─ day17_verify.js       活动条件更新 + 驳回重提 + 禁用拦截 + 过期校验 25 项断言
│  └─ day*_fixture.sql      各天测试数据（organizer2、stu01..stu500、演示/压测活动等）
├─ docs/
│  └─ 部署说明.md           环境、一键启动/停止、环境变量、首次建库与排查
└─ README.md
```

## 7. 本地运行

**一键启动（推荐）**：双击 `CampusPass.bat`（或桌面 `CampusPass` 图标）→ 自动检查/拉起 MySQL 3306、Redis 6379、后端 8081、前端 5174，`/api/health` 返回 200 后用默认浏览器打开 `http://localhost:5174`；停止双击 `停止CampusPass.bat`。命令行等价：`scripts\start-all.bat --with-frontend` / `scripts\stop-all.bat`（Git Bash 用 `bash scripts/start-all.sh`）。脚本幂等（已在跑的跳过）、库不存在会自动导入 `sql/schema.sql`；环境变量与排查见 [docs/部署说明.md](docs/部署说明.md)。

**手动分步（不用脚本时）**：

```bash
# 1) 依赖：MySQL 8（3306，root/123456）已启动；Redis 手动启动
"D:/dev/redis/redis-server.exe" "D:/dev/redis/redis.windows.conf"

cd campuspass   # 进入项目根目录

# 2) 数据库：新库跑 schema.sql（幂等）；旧库升级另跑一次 day12_migration.sql（旧库只跑一次）
mysql -uroot -p123456 --default-character-set=utf8mb4 < sql/schema.sql
mysql -uroot -p123456 --default-character-set=utf8mb4 < sql/day12_migration.sql   # 仅旧库
mysql -uroot -p123456 --default-character-set=utf8mb4 < scripts/day14_fixture.sql # stu210/211 + 活动 20/票种 25（演示与压测用）
mysql -uroot -p123456 --default-character-set=utf8mb4 < scripts/day17_fixture.sql # 可选：补齐 stu01..stu500（500 并发用）

# 3) 后端（:8081）；测超时释放可加 --campuspass.order.release-interval-ms=100 --campuspass.order.release-initial-delay-ms=100
cd backend && mvn -q -DskipTests package
java -Dstdout.encoding=UTF-8 -jar target/campuspass-backend-0.1.0.jar

# 4) 前端（:5174，从另一个终端启动）
cd frontend && npm install && npm run dev    # 打开 http://localhost:5174
```

种子账号（密码均 `123456`）：`admin`（管理员）、`organizer`（主办方）、`student`（学生）；`organizer2`、`stu01..stu500` 等测试账号由 `scripts/day*_fixture.sql` 创建。

**陌生人验收清单（照做）**

| # | 动作 | 期望 |
|---|---|---|
| 1 | 双击 `CampusPass.bat` | 黑窗口依次走完 MySQL / Redis / 后端 / 前端 → 浏览器自动开 `http://localhost:5174` |
| 2 | `student / 123456` 登录 → 活动详情「抢票」→「立即支付」 | 得到 `TK` 开头票码；「我的订单」显示 `PAID` |
| 3 | 双击 `演示主流程.bat` | 20 行 `PASS` + `[result] ALL PASS` |
| 4 | 双击 `并发压测.bat` | `[verdict] 可售 100，成功 100，超卖 0`（120 并发，约 0.5s） |
| 5 | 双击 `停止CampusPass.bat` | 8081 / 5174 / 6379 关闭（MySQL 服务保留） |

### 局域网演示（把网址给同一 WiFi 下的其他人）

前端 `vite.config.js` 已配 `server.host: '0.0.0.0'` 与 `allowedHosts: true`，`npm run dev` 会打印 `Network: http://<本机局域网IP>:5174/`（IP 随网络变化，以 Vite 打印为准）。

- 同一 WiFi / 手机热点下的同学直接打开这个网址；后端、Redis 仍跑在你电脑上，`/api` 由 Vite 代理到本机 8081。
- 对方用你提供的账号登录（如 `stu210 / 123456`），目前没有注册功能，需要更多账号可在数据库加。
- 别人打不开时：Windows 防火墙放行 TCP 5174（管理员执行 `netsh advfirewall firewall add rule name="CampusPass 5174" dir=in action=allow protocol=TCP localport=5174`）；校园网可能隔离设备，改连同一个手机热点再试。
- 只放行 5174，不要放行 3306 / 6379 / 8081；这是「同网演示」不是公网部署——正式上线 = 前端 `npm run build` 产物放 Nginx、`/api` 反代 8081、只开 80/443（见 `docs/部署说明.md` §7 / §8）。

## 8. 演示流程

**桌面三图标演示（约 2 分钟）**

| 顺序 | 双击 | 做什么 |
|---|---|---|
| 1 | `CampusPass` | 起 MySQL + Redis + 后端 + 前端，自动打开 `http://localhost:5174` |
| 2 | （可选）浏览器 | `organizer / 123456` 建活动并提交 → `admin / 123456` 审核通过 → `student / 123456` 搜到活动、抢票、支付出票 → 主办方核销台预览/核销 → 学生申请退款 → 主办方退款审核通过（也可先被 admin 驳回 → 主办方「我的活动管理」看驳回原因 → 编辑 → 重新提交 → 通过） |
| 3 | `演示主流程` | API 全链路脚本 `day14_e2e_demo.js`：20 项 `PASS` + `[result] ALL PASS`，结束停在结果处 |
| 4 | `并发压测` | 重置活动 20 → `flood 25 120`：`201 OK × 100; 409 门票已售罄 × 20`、`可售 100，成功 100，超卖 0` |

> 两个脚本只动自己的数据：`演示主流程` 只清理/重建标题为「Day14 端到端演示」的活动；`并发压测` 只重置活动 20（票种 25）。脚本登录的账号（`organizer` / `admin` / `stu210` / `stu211` / `stu01..120`）会覆盖其 Redis 会话，浏览器若正登着同账号会被跳回登录页（重新登录即可）。

**命令行等价（Git Bash / cmd，项目根目录）**

```bash
node scripts/day14_e2e_demo.js
# 登录 → 建活动 → 提交 → 管理员通过 → 搜索 → 抢票（幂等重放）→ 支付（幂等重放票码）
# → 名单/预览/核销/重复核销 409 → 另一学生抢票支付 → 申请退款 → 通过 → 作废票核销 409 → 库存对账

# 并发抢票验证（0 超卖）：先重置活动 20，再 flood；500 并发需先导入 scripts/day17_fixture.sql 并同样先重置
mysql -uroot -p123456 -e "DELETE FROM campuspass.refund_request WHERE activity_id=20; DELETE FROM campuspass.ticket WHERE activity_id=20; DELETE FROM campuspass.orders WHERE activity_id=20; UPDATE campuspass.ticket_type SET remaining=stock WHERE id=25;" 2>/dev/null
"D:/dev/redis/redis-cli.exe" del campuspass:stock:tt:25
node scripts/day6_grab.js flood 25 120     # 120 并发：100×201 + 20×409，约 0.5s
node scripts/day6_grab.js flood 25 500     # 500 并发（先重置）：100×201 + 400×409，约 1.8s
```

## 9. 实测数据（摘要，均可按脚本复跑）

| 项目 | 结果 | 复跑命令 / 日志 |
|---|---|---|
| **500 并发抢 100 张（Day 17）** | **100×201 + 400×409 `门票已售罄`，1769ms**；orders=100（distinct user=100，全 PENDING_PAY）、DB remaining=0、Redis=0、tickets=0，**0 超卖** | `node scripts/day6_grab.js flood 25 500`（前置 `scripts/day17_fixture.sql` + 重置活动 20），Day 17 日志 |
| 120 并发抢 100 张（Day 15/16 复跑） | 100×201 + 20×409 `门票已售罄`，约 0.5s（515ms / 526ms）；orders=100 人，remaining=0=Redis，0 超卖 | `node scripts/day6_grab.js flood 25 120` |
| 端到端演示（Day 14） | 20 项断言全 PASS：幂等重放同一订单 / 同一票码、核销 USED、重复核销 409、退款通过 VOID、remaining=1 DB=Redis | `node scripts/day14_e2e_demo.js`，Day 14 日志 |
| 状态条件更新 + 驳回重提 + 禁用用户（Day 17/18） | 25 项断言全 PASS：并发双 submit 与 approve vs reject 均 1×200+1×409、PENDING 编辑 409、驳回后编辑 200（原因保留）→ 重新提交 PENDING（原因清空）→ 通过 200、APPROVED 后编辑/提交/审核全 409、并发双重重提 1×200+1×409、开始时间已过：提交/重新提交 400（状态不变）→ 编辑改回未来时间后 200 PENDING、过期 PENDING 审核通过 400（仍可驳回 200）、禁用后旧 token/重新登录 403 `账号已被禁用`、恢复后 200 | `node scripts/day17_verify.js`，Day 17/18 日志 |
| 超时释放竞态（Day 9） | 5 单到期前后并发 pay/cancel → 2 PAID + 3 CANCELLED，票 2 = PAID 数，remaining 3 = 5-2 = Redis | `node scripts/day9_timeout_race.js 18 5`（后端需 100ms 快扫描），Day 9 日志 |
| 退款全链路（Day 10） | 41 项断言全 PASS（24h 400、重复/非 PAID 409、驳回不变、双审核只回补一次、异常整单回滚） | `node scripts/day10_refund_flow.js`，Day 10 日志 |
| 核销全链路（Day 11） | 29 项断言全 PASS（重复核销 409、待审退款拦截、并发双核销 1 成功、已核销禁止退款） | `node scripts/day11_checkin_flow.js`，Day 11 日志 |
| 我的订单/活动 + 仅有效状态唯一（Day 12） | 27 项断言全 PASS；取消/退款/超时释放后再报 201；`EXPLAIN` `idx_user_created` + `Backward index scan` | `node scripts/day12_my_test.js`（后端需快扫描），Day 12 日志 |
| 幂等并发（Day 8） | 5 并发同 key 支付：1×200 + 4×409 `处理中`，只出 1 张票；重放同票码 | Day 8 日志 |
| 一键启动 / 演示（Day 16） | 全停 → 双击 `CampusPass` → `health=200`、`frontend=200`、`day14_e2e_demo` 20 PASS | `CampusPass.bat`，Day 16 日志 |

## 10. 接口概览（节选）

- 认证：`POST /api/auth/login`、`POST /api/auth/logout`、`GET /api/auth/me`
- 公开活动：`GET /api/activities?keyword=&page=&size=`、`GET /api/activities/{id}`
- 学生：`POST /api/student/orders`（可选 `Idempotency-Key`）、`POST /api/student/orders/{id}/pay`（可选 `Idempotency-Key`）、`POST /api/student/orders/{id}/cancel`、`POST /api/student/orders/{id}/refund`、`GET /api/student/orders?status=&from=&to=&page=&size=`、`GET /api/student/activities?group=&from=&to=`
- 主办方：`POST/GET /api/organizer/activities`（`status/keyword` 可选）、`PUT /api/organizer/activities/{id}`、`POST /api/organizer/activities/{id}/submit`、`GET /api/organizer/activities/{id}/roster?status=`、`GET /api/organizer/checkins/{ticketCode}`、`POST /api/organizer/checkins/verify`、`GET /api/organizer/refunds?status=`、`POST /api/organizer/refunds/{id}/approve|reject`
- 管理员：`GET /api/admin/activities?status=`、`POST /api/admin/activities/{id}/approve|reject`、`GET /api/admin/refunds?status=`、`POST /api/admin/refunds/{id}/approve|reject`
- 健康检查：`GET /api/health`（免登录）

**约定**：带 `Idempotency-Key` 请求头的接口为 `POST /api/student/orders`、`POST /api/student/orders/{id}/pay`（可选，长度 ≤ 64）；成功码——创建资源（下单、申请退款）`201`，状态变更/查询 `200`；统一错误体 `{code, message}`：业务 4xx 由 `GlobalExceptionHandler` 写；401 `未登录或登录已过期` 由 entry point；路径角色不符 403 `没有访问权限` 由 `accessDeniedHandler`；禁用用户 403 `账号已被禁用`（登录时 + JWT 过滤器）。

## 11. 文档索引

- 部署 / 环境 / 排查：`docs/部署说明.md`
- 实测脚本：`scripts/`（见 §9 表内命令）；start/stop 脚本见 §7
- 本 README：项目介绍、架构图、核心设计、演示步骤、实测数据、已知限制

## 12. 后续

功能已完成并冻结（v1.0）；后续只做 bug 修复与小优化，方向见 §13。

## 13. 已知限制与 MVP 取舍

| 限制 | 现状 | 说明 |
|---|---|---|
| 没有注册 | 只有种子账号 + fixture 学生（`admin/organizer/student`、`organizer2`、`stu01..stu500`） | 演示用现成账号；需要更多账号可 SQL 加或后续补注册接口 |
| 禁用用户只有拦截、没有入口 | `sys_user.status=0` 只能 SQL 改；登录 403、旧 token 403、恢复后 200 | 拦截层已就位；无管理员封号接口 / 页面 |
| 主办方 / 管理员列表无分页 | `GET /api/organizer/activities`、`/api/admin/activities` 返回数组 | 数据量小；学生「我的订单」已分页 |
| 支付是模拟的 | 支付接口直接把订单改 `PAID` 并出票，不接真实支付 | 重点是幂等与状态机；真实支付需回调 + 验签 |
| 单会话 | 同一账号后登录覆盖 Redis 会话，旧 token 失效 | 简单安全默认；多端登录需把会话 key 改集合 |
| 基础组件仅本机配置 | JWT secret、MySQL root 密码、Redis 无密码在 `application.yml` / 本机 | 上线前换环境变量 + Redis 密码 + 内网隔离（`docs/部署说明.md` §7 / §8） |
| 无 HTTPS / 生产部署 | 本机 Vite dev 5174（局域网共享是同网演示） | 上线：`npm run build` 产物放 Nginx、`/api` 反代 8081、只开 80/443 |
