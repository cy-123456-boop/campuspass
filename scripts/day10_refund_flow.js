// Day 10 退款申请 + 审核 全链路实测（可复跑）
// 用法：node scripts/day10_refund_flow.js
// 前置：后端 127.0.0.1:8081 已启动；scripts/day10_fixture.sql 已导入（活动 14/15，票种 19/20，organizer2）

const { execSync } = require('child_process')
const BASE = process.env.BASE || 'http://127.0.0.1:8081'
const mysql = (sql) =>
  execSync(`mysql -uroot -p123456 -N -e "${sql}"`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
const redis = (args) => execSync(`"D:/dev/redis/redis-cli.exe" ${args}`).toString().trim()

let failed = 0
function check(cond, label, detail = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${label}${detail ? ' | ' + detail : ''}`)
  if (!cond) failed++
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

async function call(method, path, token, body) {
  const headers = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const json = await res.json().catch(() => ({}))
  return { status: res.status, body: json }
}

async function grabAndPay(token, ticketTypeId) {
  const created = await call('POST', '/api/student/orders', token, { ticketTypeId })
  if (created.status !== 201) throw new Error(`grab failed ${created.status} ${JSON.stringify(created.body)}`)
  const paid = await call('POST', `/api/student/orders/${created.body.id}/pay`, token)
  if (paid.status !== 200) throw new Error(`pay failed ${paid.status} ${JSON.stringify(paid.body)}`)
  return { orderId: created.body.id, ticketCode: paid.body.ticketCode }
}

function snap(activityId, orderId, ticketTypeId) {
  const order = mysql(`SELECT status FROM campuspass.orders WHERE id=${orderId}`)
  const ticket = mysql(`SELECT status FROM campuspass.ticket WHERE order_id=${orderId}`) || '无'
  const refund = mysql(
    `SELECT CONCAT(status, '#', COALESCE(reviewed_by, '-')) FROM campuspass.refund_request WHERE order_id=${orderId}`
  ) || '无'
  const remaining = Number(mysql(`SELECT remaining FROM campuspass.ticket_type WHERE id=${ticketTypeId}`))
  const redisVal = Number(redis(`--raw get campuspass:stock:tt:${ticketTypeId}`))
  const refundRows = Number(mysql(`SELECT COUNT(*) FROM campuspass.refund_request WHERE order_id=${orderId}`))
  return { order, ticket, refund, refundRows, remaining, redis: redisVal }
}
const fmt = (s) => `order=${s.order} ticket=${s.ticket} refund=${s.refund} remaining=${s.remaining} redis=${s.redis}`

async function main() {
  const act1 = Number(mysql(`SELECT id FROM campuspass.activity WHERE title='Day10 退款测试'`))
  const act2 = Number(mysql(`SELECT id FROM campuspass.activity WHERE title='Day10 别人的活动'`))
  const TT1 = 19
  const TT2 = 20
  mysql(
    `DELETE FROM campuspass.refund_request WHERE activity_id IN (${act1},${act2});` +
      `DELETE FROM campuspass.ticket WHERE activity_id IN (${act1},${act2});` +
      `DELETE FROM campuspass.orders WHERE activity_id IN (${act1},${act2});` +
      `UPDATE campuspass.ticket_type SET remaining=stock WHERE id IN (${TT1},${TT2});` +
      `UPDATE campuspass.activity SET start_time='2026-12-31 19:00:00', end_time='2026-12-31 21:00:00' WHERE id=${act1};`
  )
  redis(`del campuspass:stock:tt:${TT1} campuspass:stock:tt:${TT2}`)
  console.log(`[reset] activity=${act1}(tt=${TT1})、${act2}(tt=${TT2}) 订单/票/退款清空，库存重置为 stock`)

  const admin = await login('admin')
  const organizer = await login('organizer')
  const organizer2 = await login('organizer2')

  // ---------- A 正常申请 + 主办方通过 ----------
  console.log('\n== A 正常申请 + 主办方通过（stu01） ==')
  const t1 = await login('stu01')
  const a = await grabAndPay(t1, TT1)
  console.log(`[A] 抢+付 order=${a.orderId} ticketCode=${a.ticketCode}`)
  const aApply = await call('POST', `/api/student/orders/${a.orderId}/refund`, t1)
  check(aApply.status === 201 && aApply.body.status === 'PENDING', 'A1 申请 201 PENDING', `status=${aApply.status} body=${JSON.stringify(aApply.body)}`)
  const rA = aApply.body.id
  const orgList1 = await call('GET', '/api/organizer/refunds?status=PENDING', organizer)
  check(orgList1.status === 200 && orgList1.body.some((r) => r.id === rA), 'A2 主办方待审列表含该申请', `count=${orgList1.body.length}`)
  const sA0 = snap(act1, a.orderId, TT1)
  check(sA0.order === 'PAID' && sA0.ticket === 'VALID' && sA0.remaining === 4 && sA0.redis === 4, 'A3 审核前状态', fmt(sA0))
  const aApprove = await call('POST', `/api/organizer/refunds/${rA}/approve`, organizer)
  check(aApprove.status === 200 && aApprove.body.status === 'APPROVED' && aApprove.body.reviewedBy != null, 'A4 主办方通过 200 APPROVED', `status=${aApprove.status}`)
  const sA1 = snap(act1, a.orderId, TT1)
  check(sA1.order === 'REFUNDED' && sA1.ticket === 'VOID' && sA1.remaining === 5 && sA1.redis === 5, 'A5 通过后 REFUNDED/VOID/库存+1', fmt(sA1))
  const aReapply = await call('POST', `/api/student/orders/${a.orderId}/refund`, t1)
  check(aReapply.status === 409 && aReapply.body.message === '当前状态为 REFUNDED，不允许该操作', 'A6 REFUNDED 订单再申请 409', `status=${aReapply.status} msg=${aReapply.body.message}`)

  // ---------- B 24h 截止 ----------
  console.log('\n== B 活动开始前 24 小时内申请（stu02） ==')
  const t2 = await login('stu02')
  const b = await grabAndPay(t2, TT1)
  mysql(`UPDATE campuspass.activity SET start_time=NOW() + INTERVAL 23 HOUR, end_time=NOW() + INTERVAL 25 HOUR WHERE id=${act1}`)
  const bApply = await call('POST', `/api/student/orders/${b.orderId}/refund`, t2)
  check(bApply.status === 400 && bApply.body.message === '活动开始前 24 小时内不可申请退款', 'B1 距开始 23h 申请 400', `status=${bApply.status} msg=${bApply.body.message}`)
  const sB = snap(act1, b.orderId, TT1)
  check(sB.refundRows === 0 && sB.order === 'PAID' && sB.ticket === 'VALID', 'B2 无退款记录、订单仍 PAID', fmt(sB))
  mysql(`UPDATE campuspass.activity SET start_time='2026-12-31 19:00:00', end_time='2026-12-31 21:00:00' WHERE id=${act1}`)

  // ---------- C 非 PAID / 重复申请 / 别人的订单 ----------
  console.log('\n== C 边界：非 PAID、重复申请、别人的订单（stu03/stu04） ==')
  const t3 = await login('stu03')
  const cCreate = await call('POST', '/api/student/orders', t3, { ticketTypeId: TT1 })
  const cOrder = cCreate.body.id
  const cApplyPending = await call('POST', `/api/student/orders/${cOrder}/refund`, t3)
  check(cApplyPending.status === 409 && cApplyPending.body.message === '当前状态为 PENDING_PAY，不允许该操作', 'C1 PENDING_PAY 申请 409', `status=${cApplyPending.status} msg=${cApplyPending.body.message}`)
  await call('POST', `/api/student/orders/${cOrder}/pay`, t3)
  const cApply = await call('POST', `/api/student/orders/${cOrder}/refund`, t3)
  check(cApply.status === 201 && cApply.body.status === 'PENDING', 'C2 支付后申请 201 PENDING', `status=${cApply.status}`)
  const rC = cApply.body.id
  const cApplyAgain = await call('POST', `/api/student/orders/${cOrder}/refund`, t3)
  check(cApplyAgain.status === 409 && cApplyAgain.body.message === '该订单已申请过退款', 'C3 重复申请 409', `status=${cApplyAgain.status} msg=${cApplyAgain.body.message}`)
  const t4 = await login('stu04')
  const cOther = await call('POST', `/api/student/orders/${cOrder}/refund`, t4)
  check(cOther.status === 403 && cOther.body.message === '只能操作自己的订单', 'C4 别人的订单申请 403', `status=${cOther.status} msg=${cOther.body.message}`)
  const cMissing = await call('POST', '/api/student/orders/9999999/refund', t1)
  check(cMissing.status === 404 && cMissing.body.message === '订单不存在', 'C5 订单不存在 404', `status=${cMissing.status} msg=${cMissing.body.message}`)

  // ---------- D 权限与主办方归属 ----------
  console.log('\n== D 权限：跨主办方 / 匿名 / 角色（stu05，活动 15） ==')
  const t5 = await login('stu05')
  const d = await grabAndPay(t5, TT2)
  const dApply = await call('POST', `/api/student/orders/${d.orderId}/refund`, t5)
  check(dApply.status === 201, 'D1 活动 15 申请 201', `status=${dApply.status}`)
  const rD = dApply.body.id
  const orgList2 = await call('GET', '/api/organizer/refunds?status=PENDING', organizer)
  check(orgList2.status === 200 && !orgList2.body.some((r) => r.id === rD), 'D2 organizer 列表看不到别人活动的申请', `count=${orgList2.body.length}`)
  const org2List = await call('GET', '/api/organizer/refunds?status=PENDING', organizer2)
  check(org2List.status === 200 && org2List.body.some((r) => r.id === rD), 'D3 organizer2 列表能看到', `count=${org2List.body.length}`)
  const dWrongOrg = await call('POST', `/api/organizer/refunds/${rD}/approve`, organizer)
  check(dWrongOrg.status === 403 && dWrongOrg.body.message === '只能审核自己活动的退款', 'D4 别的活动主办方审核 403', `status=${dWrongOrg.status} msg=${dWrongOrg.body.message}`)
  const dAnon = await call('POST', `/api/organizer/refunds/${rD}/approve`, null)
  check(dAnon.status === 401 && dAnon.body.message === '未登录或登录已过期', 'D5 匿名审核 401', `status=${dAnon.status} msg=${dAnon.body.message}`)
  const dStudent = await call('POST', `/api/organizer/refunds/${rD}/approve`, t5)
  check(dStudent.status === 403 && dStudent.body.message === '没有访问权限', 'D6 student 调审核接口 403', `status=${dStudent.status} msg=${dStudent.body.message}`)
  const dOrgOnAdmin = await call('POST', `/api/admin/refunds/${rD}/approve`, organizer)
  check(dOrgOnAdmin.status === 403 && dOrgOnAdmin.body.message === '没有访问权限', 'D7 organizer 调 admin 审核 403', `status=${dOrgOnAdmin.status} msg=${dOrgOnAdmin.body.message}`)
  const sD0 = snap(act2, d.orderId, TT2)
  check(sD0.order === 'PAID' && sD0.ticket === 'VALID' && sD0.remaining === 2 && sD0.redis === 2, 'D8 越权失败后数据不变', fmt(sD0))
  const dApprove = await call('POST', `/api/organizer/refunds/${rD}/approve`, organizer2)
  check(dApprove.status === 200 && dApprove.body.status === 'APPROVED', 'D9 organizer2 审核通过', `status=${dApprove.status}`)
  const sD1 = snap(act2, d.orderId, TT2)
  check(sD1.order === 'REFUNDED' && sD1.ticket === 'VOID' && sD1.remaining === 3 && sD1.redis === 3, 'D10 通过后库存回补到 3', fmt(sD1))

  // ---------- E 驳回 ----------
  console.log('\n== E 驳回（stu06） ==')
  const t6 = await login('stu06')
  const e = await grabAndPay(t6, TT1)
  const eApply = await call('POST', `/api/student/orders/${e.orderId}/refund`, t6)
  const rE = eApply.body.id
  const eReject = await call('POST', `/api/organizer/refunds/${rE}/reject`, organizer)
  check(eReject.status === 200 && eReject.body.status === 'REJECTED' && eReject.body.reviewedBy === 2, 'E1 驳回 200 REJECTED', `status=${eReject.status}`)
  const sE0 = snap(act1, e.orderId, TT1)
  check(sE0.order === 'PAID' && sE0.ticket === 'VALID' && sE0.refund === 'REJECTED#2' && sE0.remaining === sE0.redis, 'E2 驳回后订单/票/库存不变', fmt(sE0))
  const eReapply = await call('POST', `/api/student/orders/${e.orderId}/refund`, t6)
  check(eReapply.status === 409 && eReapply.body.message === '该订单已申请过退款', 'E3 驳回后再申请 409', `status=${eReapply.status} msg=${eReapply.body.message}`)
  const eApproveAgain = await call('POST', `/api/organizer/refunds/${rE}/approve`, organizer)
  check(eApproveAgain.status === 409 && eApproveAgain.body.message === '当前状态为 REJECTED，不允许该操作', 'E4 已驳回再通过 409', `status=${eApproveAgain.status} msg=${eApproveAgain.body.message}`)

  // ---------- F 并发 ----------
  console.log('\n== F 并发：双审核 / 双申请（stu07/stu08） ==')
  const t7 = await login('stu07')
  const f = await grabAndPay(t7, TT1)
  const fApply = await call('POST', `/api/student/orders/${f.orderId}/refund`, t7)
  const rF = fApply.body.id
  const beforeF = snap(act1, f.orderId, TT1)
  const fResults = await Promise.all([
    call('POST', `/api/organizer/refunds/${rF}/approve`, organizer),
    call('POST', `/api/organizer/refunds/${rF}/approve`, organizer),
  ])
  const fCodes = fResults.map((r) => r.status).sort().join(',')
  const fConflictMsg = fResults.find((r) => r.status === 409)?.body.message
  check(fCodes === '200,409' && fConflictMsg === '当前状态为 APPROVED，不允许该操作', 'F1 双审核 1×200 + 1×409', `codes=${fCodes} msg=${fConflictMsg}`)
  const sF = snap(act1, f.orderId, TT1)
  check(sF.order === 'REFUNDED' && sF.ticket === 'VOID' && sF.remaining === beforeF.remaining + 1 && sF.redis === sF.remaining, 'F2 库存只回补一次', `before rem=${beforeF.remaining} → ${fmt(sF)}`)

  const t8 = await login('stu08')
  const f2 = await grabAndPay(t8, TT1)
  const f2Results = await Promise.all([
    call('POST', `/api/student/orders/${f2.orderId}/refund`, t8),
    call('POST', `/api/student/orders/${f2.orderId}/refund`, t8),
  ])
  const f2Codes = f2Results.map((r) => r.status).sort().join(',')
  const f2ConflictMsg = f2Results.find((r) => r.status === 409)?.body.message
  const rF2 = f2Results.find((r) => r.status === 201)?.body.id
  check(f2Codes === '201,409' && f2ConflictMsg === '该订单已申请过退款', 'F3 双申请 1×201 + 1×409', `codes=${f2Codes} msg=${f2ConflictMsg}`)
  const f2Rows = Number(mysql(`SELECT COUNT(*) FROM campuspass.refund_request WHERE order_id=${f2.orderId}`))
  check(f2Rows === 1, 'F4 该订单只留 1 条退款申请', `rows=${f2Rows}`)
  const f2Approve = await call('POST', `/api/organizer/refunds/${rF2}/approve`, organizer)
  check(f2Approve.status === 200 && f2Approve.body.status === 'APPROVED', 'F5 并发申请胜者再通过', `status=${f2Approve.status}`)

  // ---------- G 异常回滚 + 管理员通过 ----------
  console.log('\n== G 异常回滚 + 管理员通过（stu09） ==')
  const t9 = await login('stu09')
  const g = await grabAndPay(t9, TT1)
  const gApply = await call('POST', `/api/student/orders/${g.orderId}/refund`, t9)
  const rG = gApply.body.id
  const beforeG = snap(act1, g.orderId, TT1)
  mysql(`UPDATE campuspass.ticket SET status='USED' WHERE order_id=${g.orderId}`)
  const gBadTicket = await call('POST', `/api/admin/refunds/${rG}/approve`, admin)
  check(gBadTicket.status === 409 && gBadTicket.body.message === '票状态为 USED，不允许退款', 'G1 票已 USED 审核通过 409', `status=${gBadTicket.status} msg=${gBadTicket.body.message}`)
  const sG0 = snap(act1, g.orderId, TT1)
  check(sG0.order === 'PAID' && sG0.ticket === 'USED' && sG0.refund === 'PENDING#-' && sG0.remaining === beforeG.remaining, 'G2 失败整单回滚：申请仍 PENDING、订单 PAID、库存不变', fmt(sG0))
  mysql(`UPDATE campuspass.ticket SET status='VALID' WHERE order_id=${g.orderId}`)
  const gApprove = await call('POST', `/api/admin/refunds/${rG}/approve`, admin)
  check(gApprove.status === 200 && gApprove.body.status === 'APPROVED' && gApprove.body.reviewedBy === 1, 'G3 管理员通过 200 APPROVED', `status=${gApprove.status}`)
  const sG1 = snap(act1, g.orderId, TT1)
  check(sG1.order === 'REFUNDED' && sG1.ticket === 'VOID' && sG1.remaining === beforeG.remaining + 1 && sG1.redis === sG1.remaining, 'G4 通过后 REFUNDED/VOID/库存+1', fmt(sG1))

  // ---------- H 订单状态异常回滚（管理员） ----------
  console.log('\n== H 订单状态异常回滚（stu10） ==')
  const t10 = await login('stu10')
  const h = await grabAndPay(t10, TT1)
  const hApply = await call('POST', `/api/student/orders/${h.orderId}/refund`, t10)
  const rH = hApply.body.id
  const beforeH = snap(act1, h.orderId, TT1)
  mysql(`UPDATE campuspass.orders SET status='CANCELLED' WHERE id=${h.orderId}`)
  const hBadOrder = await call('POST', `/api/admin/refunds/${rH}/approve`, admin)
  check(hBadOrder.status === 409 && hBadOrder.body.message === '当前状态为 CANCELLED，不允许该操作', 'H1 订单非 PAID 审核通过 409', `status=${hBadOrder.status} msg=${hBadOrder.body.message}`)
  const sH0 = snap(act1, h.orderId, TT1)
  check(sH0.order === 'CANCELLED' && sH0.refund === 'PENDING#-' && sH0.remaining === beforeH.remaining, 'H2 失败回滚：申请仍 PENDING、库存不变', fmt(sH0))
  mysql(`UPDATE campuspass.orders SET status='PAID' WHERE id=${h.orderId}`)
  const hApprove = await call('POST', `/api/admin/refunds/${rH}/approve`, admin)
  check(hApprove.status === 200 && hApprove.body.status === 'APPROVED', 'H3 管理员通过 200 APPROVED', `status=${hApprove.status}`)
  const sH1 = snap(act1, h.orderId, TT1)
  check(sH1.order === 'REFUNDED' && sH1.ticket === 'VOID' && sH1.remaining === beforeH.remaining + 1 && sH1.redis === sH1.remaining, 'H4 通过后 REFUNDED/VOID/库存+1', fmt(sH1))

  // 管理员列表
  const adminList = await call('GET', '/api/admin/refunds?status=APPROVED', admin)
  check(adminList.status === 200 && adminList.body.length >= 4, 'I1 管理员 APPROVED 列表可查', `count=${adminList.body.length}`)

  console.log('\n== 最终状态 ==')
  console.log(mysql(
    `SELECT CONCAT('order#',o.id,' act=',o.activity_id,' ',o.status,' ticket=',COALESCE((SELECT t.status FROM campuspass.ticket t WHERE t.order_id=o.id),'无'),' refund=',COALESCE((SELECT r.status FROM campuspass.refund_request r WHERE r.order_id=o.id),'无')) FROM campuspass.orders o WHERE o.activity_id IN (${act1},${act2}) ORDER BY o.id`
  ).split('\n').join('\n'))
  for (const [label, tt] of [['tt19', TT1], ['tt20', TT2]]) {
    console.log(
      `[final] ${label} remaining=${mysql(`SELECT remaining FROM campuspass.ticket_type WHERE id=${tt}`)} redis=${redis(`--raw get campuspass:stock:tt:${tt}`)}`
    )
  }
  console.log(`[result] ${failed === 0 ? 'ALL PASS' : failed + ' FAILED'}`)
  process.exit(failed === 0 ? 0 : 1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
