// Day 14 端到端演示：登录 → 建活动 → 审核 → 搜索 → 抢票 → 支付 → 核销 → 退款
// 用法：node scripts/day14_e2e_demo.js
// 前置：后端 8081 已启动；scripts/day14_fixture.sql 已导入（stu210 / stu211）；MySQL / Redis 本机可用。

const { execSync } = require('child_process')
const BASE = process.env.BASE || 'http://127.0.0.1:8081'
const mysql = (sql) =>
  execSync(`mysql -uroot -p123456 -N -e "${sql}"`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
const redis = (args) => execSync(`"D:/dev/redis/redis-cli.exe" ${args}`).toString().trim()

const TITLE = 'Day14 端到端演示'
let failed = 0
function check(cond, label, detail = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${label}${detail ? ' | ' + detail : ''}`)
  if (!cond) failed++
}
const pad = (n) => String(n).padStart(2, '0')
function dt(offsetHours) {
  const d = new Date(Date.now() + offsetHours * 3600 * 1000)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

async function login(username) {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: '123456' }),
  })
  const body = await res.json()
  if (!res.ok) throw new Error(`login ${username} failed ${res.status}`)
  return body.token
}

async function call(method, path, token, body, headers = {}) {
  const h = { ...headers }
  if (token) h.Authorization = `Bearer ${token}`
  if (body !== undefined) h['Content-Type'] = 'application/json'
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: h,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const json = await res.json().catch(() => ({}))
  return { status: res.status, body: json }
}

function resetDemoActivity() {
  const aid = mysql(`SELECT id FROM campuspass.activity WHERE title='${TITLE}' LIMIT 1`)
  if (!aid) return
  const tids = mysql(`SELECT id FROM campuspass.ticket_type WHERE activity_id=${aid}`)
  mysql(
    `DELETE FROM campuspass.refund_request WHERE activity_id=${aid};` +
      `DELETE FROM campuspass.ticket WHERE activity_id=${aid};` +
      `DELETE FROM campuspass.orders WHERE activity_id=${aid};` +
      `DELETE FROM campuspass.ticket_type WHERE activity_id=${aid};` +
      `DELETE FROM campuspass.activity WHERE id=${aid};`
  )
  for (const tid of tids.split(/\s+/).filter(Boolean)) redis(`del campuspass:stock:tt:${tid}`)
}

async function main() {
  resetDemoActivity()
  console.log(`[reset] 已清理旧演示活动「${TITLE}」`)

  const organizer = await login('organizer')
  const admin = await login('admin')
  const stuA = await login('stu210')
  const stuB = await login('stu211')

  // ① 登录 + 建活动 + 提交审核
  console.log('\n== ① 建活动 → 提交 → 管理员审核 ==')
  const startTime = dt(72) // 3 天后（满足退款 24h 截止）
  const endTime = dt(76)
  const created = await call('POST', '/api/organizer/activities', organizer, {
    title: TITLE,
    description: '端到端演示活动：建活动→审核→搜索→抢票→支付→核销→退款',
    location: '演示场地',
    startTime,
    endTime,
    ticketTypes: [{ name: '演示票', price: 9.9, stock: 2 }],
  })
  const activityId = created.body.id
  const ticketTypeId = created.body.ticketTypes?.[0]?.id
  check(created.status === 201 && created.body.status === 'DRAFT' && !!ticketTypeId, '①-1 organizer 建活动 201 DRAFT', `activity=${activityId} ticketType=${ticketTypeId}`)
  const submitted = await call('POST', `/api/organizer/activities/${activityId}/submit`, organizer)
  check(submitted.status === 200 && submitted.body.status === 'PENDING', '①-2 提交审核 200 PENDING', `status=${submitted.body.status}`)
  const pendingList = await call('GET', '/api/admin/activities?status=PENDING', admin)
  check(pendingList.status === 200 && pendingList.body.some((a) => a.id === activityId), '①-3 管理员待审列表含该活动')
  const approved = await call('POST', `/api/admin/activities/${activityId}/approve`, admin)
  check(approved.status === 200 && approved.body.status === 'APPROVED', '①-4 管理员通过 200 APPROVED', `status=${approved.body.status}`)

  // ② 公开搜索 / 详情
  console.log('\n== ② 公开搜索 / 详情 ==')
  const searched = await call('GET', `/api/activities?keyword=${encodeURIComponent(TITLE)}&page=1&size=10`, null)
  const found = searched.body.items?.find((a) => a.id === activityId)
  check(searched.status === 200 && !!found && found.title === TITLE, '②-1 公开列表按标题搜到已通过活动', `total=${searched.body.total}`)
  const detail = await call('GET', `/api/activities/${activityId}`, null)
  const detailType = detail.body.ticketTypes?.find((t) => t.id === ticketTypeId)
  check(detail.status === 200 && detailType && detailType.remaining === 2, '②-2 活动详情余量 2', `remaining=${detailType?.remaining}`)

  // ③ 学生 A：抢票（幂等）→ 支付（幂等 + 票码）
  console.log('\n== ③ 抢票 → 支付（stu210，幂等重放） ==')
  const createKeyA = 'demo-create-A-' + Date.now()
  const orderA1 = await call('POST', '/api/student/orders', stuA, { ticketTypeId }, { 'Idempotency-Key': createKeyA })
  const orderA2 = await call('POST', '/api/student/orders', stuA, { ticketTypeId }, { 'Idempotency-Key': createKeyA })
  const oA = orderA1.body.id
  check(orderA1.status === 201 && orderA2.status === 201 && orderA2.body.id === oA && orderA1.body.status === 'PENDING_PAY', '③-1 带 key 下单 201 + 重放同一订单', `order=${oA}`)
  const payKeyA = 'demo-pay-A-' + Date.now()
  const payA1 = await call('POST', `/api/student/orders/${oA}/pay`, stuA, undefined, { 'Idempotency-Key': payKeyA })
  const payA2 = await call('POST', `/api/student/orders/${oA}/pay`, stuA, undefined, { 'Idempotency-Key': payKeyA })
  const ticketA = payA1.body.ticketCode
  check(payA1.status === 200 && payA1.body.status === 'PAID' && payA2.status === 200 && payA2.body.ticketCode === ticketA, '③-2 带 key 支付 200 + 出票，重放同一票码', `ticketCode=${ticketA}`)

  // ④ 主办方名单 / 预览 / 核销
  console.log('\n== ④ 名单 → 预览 → 核销（organizer） ==')
  const roster1 = await call('GET', `/api/organizer/activities/${activityId}/roster`, organizer)
  const rowA = roster1.body.find((r) => r.ticketCode === ticketA)
  check(roster1.status === 200 && roster1.body.length === 1 && rowA?.ticketStatus === 'VALID' && rowA?.username === 'stu210', '④-1 报名名单 1 张 VALID（stu210）', `count=${roster1.body.length}`)
  const preview = await call('GET', `/api/organizer/checkins/${ticketA}`, organizer)
  check(preview.status === 200 && preview.body.ticketStatus === 'VALID', '④-2 票码预览 200 VALID')
  const verified = await call('POST', '/api/organizer/checkins/verify', organizer, { ticketCode: ticketA })
  check(verified.status === 200 && verified.body.ticketStatus === 'USED' && verified.body.checkedAt != null, '④-3 核销 200 USED + checkedAt')
  const reverify = await call('POST', '/api/organizer/checkins/verify', organizer, { ticketCode: ticketA })
  check(reverify.status === 409 && reverify.body.message === '票状态为 USED，不允许核销', '④-4 重复核销 409', `msg=${reverify.body.message}`)

  // ⑤ 学生 B：抢票 → 支付 → 申请退款 → 主办方审核通过
  console.log('\n== ⑤ 抢票 → 支付 → 申请退款 → 审核通过（stu211） ==')
  const orderB = await call('POST', '/api/student/orders', stuB, { ticketTypeId })
  const oB = orderB.body.id
  const payB = await call('POST', `/api/student/orders/${oB}/pay`, stuB)
  const ticketB = payB.body.ticketCode
  check(orderB.status === 201 && payB.status === 200 && !!ticketB, '⑤-1 stu211 下单 + 支付出票', `order=${oB}`)
  const applyB = await call('POST', `/api/student/orders/${oB}/refund`, stuB)
  const refundId = applyB.body.id
  check(applyB.status === 201 && applyB.body.status === 'PENDING', '⑤-2 申请退款 201 PENDING', `refund=${refundId}`)
  const pendingRefunds = await call('GET', '/api/organizer/refunds?status=PENDING', organizer)
  check(pendingRefunds.status === 200 && pendingRefunds.body.some((r) => r.id === refundId), '⑤-3 主办方待审退款列表含该申请')
  const approveB = await call('POST', `/api/organizer/refunds/${refundId}/approve`, organizer)
  check(approveB.status === 200 && approveB.body.status === 'APPROVED', '⑤-4 主办方通过退款 200 APPROVED')
  const verifyB = await call('POST', '/api/organizer/checkins/verify', organizer, { ticketCode: ticketB })
  check(verifyB.status === 409 && verifyB.body.message === '票状态为 VOID，不允许核销', '⑤-5 退款作废票核销 409', `msg=${verifyB.body.message}`)
  const myOrdersB = await call('GET', '/api/student/orders', stuB)
  const rowB = myOrdersB.body.items?.find((x) => x.id === oB)
  check(myOrdersB.status === 200 && rowB?.status === 'REFUNDED' && rowB?.refundStatus === 'APPROVED' && rowB?.ticketStatus === 'VOID', '⑤-6 我的订单显示 REFUNDED / APPROVED / VOID')
  const rosterFinal = await call('GET', `/api/organizer/activities/${activityId}/roster`, organizer)
  check(rosterFinal.status === 200 && rosterFinal.body.length === 2 && rosterFinal.body.every((r) => r.ticketStatus !== 'VALID'), '④-5 最终名单 2 行：USED + VOID')

  // ⑥ 库存对账：stock=2，A 占用 1、B 退款退回 1 → remaining=1
  const dbRemaining = Number(mysql(`SELECT remaining FROM campuspass.ticket_type WHERE id=${ticketTypeId}`))
  const redisRemaining = Number(redis(`--raw get campuspass:stock:tt:${ticketTypeId}`))
  check(dbRemaining === 1 && redisRemaining === 1, '⑥ 库存对账 remaining=1（DB=Redis）', `db=${dbRemaining} redis=${redisRemaining}`)
  const dbState = mysql(
    `SELECT CONCAT(o.id,':',o.status,':',t.status,':',COALESCE(r.status,'无')) FROM campuspass.orders o JOIN campuspass.ticket t ON t.order_id=o.id LEFT JOIN campuspass.refund_request r ON r.order_id=o.id WHERE o.activity_id=${activityId} ORDER BY o.id`
  )
  console.log(`[state] order:status:ticket:refund → ${dbState.split('\n').map((x) => x.trim()).join('; ')}`)
  console.log(`[ids] activity=${activityId} ticketType=${ticketTypeId} ticketA=${ticketA} ticketB=${ticketB}`)
  console.log(`[result] ${failed === 0 ? 'ALL PASS' : failed + ' FAILED'}`)
  process.exit(failed === 0 ? 0 : 1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
