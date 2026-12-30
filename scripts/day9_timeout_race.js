// Day 9 超时释放并发竞态实测：让一批订单在定时扫描触发前后同时被 pay / cancel 抢
// 用法（后端需以快扫描启动：--campuspass.order.release-interval-ms=100 --campuspass.order.release-initial-delay-ms=100）：
//   node scripts/day9_timeout_race.js <ticketTypeId> [userCount=5]
// 前置：scripts/day9_fixture.sql 已导入；stu01.. 存在；MySQL/Redis 在本机默认端口。

const { execSync } = require('child_process')
const mysql = (sql) =>
  execSync(`mysql -uroot -p123456 -N -e "${sql}"`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
const redis = (args) => execSync(`"D:/dev/redis/redis-cli.exe" ${args}`).toString().trim()
const BASE = process.env.BASE || 'http://127.0.0.1:8081'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function login(username) {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: '123456' }),
  })
  const body = await res.json()
  if (!res.ok) throw new Error(`login ${username} failed: ${res.status}`)
  return body.token
}

async function grab(token, ticketTypeId) {
  const res = await fetch(`${BASE}/api/student/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ ticketTypeId }),
  })
  const body = await res.json().catch(() => ({}))
  if (res.status !== 201) throw new Error(`grab failed ${res.status} ${JSON.stringify(body)}`)
  return body.id
}

async function fire(token, orderId, action) {
  const res = await fetch(`${BASE}/api/student/orders/${orderId}/${action}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  })
  const body = await res.json().catch(() => ({}))
  return { status: res.status, message: body.message || body.status || 'OK' }
}

async function main() {
  const [, , ttArg, userCountArg] = process.argv
  const ticketTypeId = Number(ttArg)
  const n = Number(userCountArg || 5)
  if (!ticketTypeId) {
    console.error('usage: node scripts/day9_timeout_race.js <ticketTypeId> [userCount]')
    process.exit(1)
  }
  const meta = mysql(`SELECT activity_id, stock FROM campuspass.ticket_type WHERE id=${ticketTypeId}`).split(/\s+/)
  const activityId = Number(meta[0])
  const stock = Number(meta[1])

  // 重置该活动数据：订单 / 票 / DB 库存 / Redis 库存 key
  mysql(`DELETE FROM campuspass.ticket WHERE activity_id=${activityId}; DELETE FROM campuspass.orders WHERE activity_id=${activityId}; UPDATE campuspass.ticket_type SET remaining=stock WHERE id=${ticketTypeId};`)
  redis(`del campuspass:stock:tt:${ticketTypeId}`)
  console.log(`[reset] activity=${activityId} ticketType=${ticketTypeId} stock=${stock} orders=0`)

  const tokens = await Promise.all(Array.from({ length: n }, (_, i) => login(`stu${String(i + 1).padStart(2, '0')}`)))
  const orderIds = []
  for (const tk of tokens) orderIds.push(await grab(tk, ticketTypeId))
  console.log(`[grab] ${n} 个学生抢到订单: ${orderIds.join(',')}；remaining=${mysql(`SELECT remaining FROM campuspass.ticket_type WHERE id=${ticketTypeId}`)}`)

  // 让订单在约 1 秒后越过 15 分钟超时线（created_at = NOW() - 14min59s）
  mysql(`UPDATE campuspass.orders SET created_at = NOW() - INTERVAL 14 MINUTE - INTERVAL 59 SECOND WHERE id IN (${orderIds.join(',')});`)
  const expirySec = Number(mysql(`SELECT UNIX_TIMESTAMP(created_at + INTERVAL 15 MINUTE) FROM campuspass.orders WHERE id=${orderIds[0]}`))
  const expiryMs = expirySec * 1000
  console.log(`[shift] 到期时刻=${new Date(expiryMs).toLocaleTimeString()}；各订单在到期前后错开到达（扫描每 100ms 一次）`)

  const actions = orderIds.map((_, i) => (i % 2 === 0 ? 'pay' : 'cancel'))
  const offsets = [-120, -40, 0, 40, 120]
  const results = new Array(n).fill(null)
  const worker = async (i) => {
    await sleep(Math.max(0, expiryMs + offsets[i % offsets.length] - Date.now()))
    const deadline = Date.now() + 1200
    while (!results[i] && Date.now() < deadline) {
      const r = await fire(tokens[i], orderIds[i], actions[i])
      if (!results[i]) results[i] = { action: actions[i], ...r }
      await sleep(10)
    }
  }
  await Promise.all(orderIds.map((_, i) => worker(i)))
  await sleep(600) // 等扫描把剩余过期订单处理完

  console.log('[requests] ' + results.map((r, i) => `#${orderIds[i]}(${actions[i]}): ${r ? r.status + ' ' + r.message : '无响应'}`).join('; '))

  const rows = mysql(
    `SELECT o.id, o.status, (SELECT COUNT(*) FROM campuspass.ticket t WHERE t.order_id=o.id) FROM campuspass.orders o WHERE o.activity_id=${activityId} ORDER BY o.id`
  )
    .split('\n')
    .map((l) => l.split(/\s+/))
  const dbRemaining = Number(mysql(`SELECT remaining FROM campuspass.ticket_type WHERE id=${ticketTypeId}`))
  const redisRemaining = Number(redis(`--raw get campuspass:stock:tt:${ticketTypeId}`))
  const paid = rows.filter((r) => r[1] === 'PAID')
  const cancelled = rows.filter((r) => r[1] === 'CANCELLED')
  const ticketRows = rows.filter((r) => Number(r[2]) > 0)
  const ok =
    paid.length === ticketRows.length &&
    paid.every((r) => Number(r[2]) === 1) &&
    cancelled.every((r) => Number(r[2]) === 0) &&
    paid.length + cancelled.length === n &&
    dbRemaining === stock - paid.length &&
    redisRemaining === dbRemaining
  console.log('[db] ' + rows.map((r) => `${r[0]}:${r[1]}:ticket=${r[2]}`).join('; '))
  console.log(`[invariant] paid=${paid.length} cancelled=${cancelled.length} tickets=${ticketRows.length} db_remaining=${dbRemaining} redis=${redisRemaining} expected_remaining=${stock - paid.length}`)
  console.log(`[verdict] ${ok ? 'PASS' : 'FAIL'}（每个订单只落到 PAID 或 CANCELLED 之一；票数=PAID 数；剩余=stock-PAID 数；DB=Redis）`)
  process.exit(ok ? 0 : 1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
