// Day 11 主办方报名名单 + 核销台 全链路实测（可复跑）
// 用法：node scripts/day11_checkin_flow.js
// 前置：后端 127.0.0.1:8081 已启动；scripts/day11_fixture.sql 已导入（活动 16/17，票种 21/22）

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

function ticketSnap(ticketCode) {
  const row = mysql(
    `SELECT CONCAT(t.status, '|', o.status, '|', COALESCE(r.status, '无'), '|', COALESCE(r.reviewed_by, '-')) ` +
      `FROM campuspass.ticket t JOIN campuspass.orders o ON o.id = t.order_id ` +
      `LEFT JOIN campuspass.refund_request r ON r.order_id = o.id WHERE t.ticket_code = '${ticketCode}'`
  )
  const [ticket, order, refund, reviewedBy] = row.split('|')
  return { ticket, order, refund, reviewedBy, text: `ticket=${ticket} order=${order} refund=${refund}` }
}

async function verify(token, ticketCode) {
  return call('POST', '/api/organizer/checkins/verify', token, { ticketCode })
}

async function main() {
  const act1 = Number(mysql(`SELECT id FROM campuspass.activity WHERE title='Day11 核销测试'`))
  const act2 = Number(mysql(`SELECT id FROM campuspass.activity WHERE title='Day11 别人的核销'`))
  const TT1 = 21
  const TT2 = 22
  mysql(
    `DELETE FROM campuspass.refund_request WHERE activity_id IN (${act1},${act2});` +
      `DELETE FROM campuspass.ticket WHERE activity_id IN (${act1},${act2});` +
      `DELETE FROM campuspass.orders WHERE activity_id IN (${act1},${act2});` +
      `UPDATE campuspass.ticket_type SET remaining=stock WHERE id IN (${TT1},${TT2});`
  )
  redis(`del campuspass:stock:tt:${TT1} campuspass:stock:tt:${TT2}`)
  console.log(`[reset] activity=${act1}(tt=${TT1})、${act2}(tt=${TT2}) 订单/票/退款清空，库存重置为 stock`)

  const organizer = await login('organizer')
  const organizer2 = await login('organizer2')

  // ---------- A 名单 + 预览 + 核销成功 + 重复核销 ----------
  console.log('\n== A 名单 + 核销成功 + 重复核销（stu01） ==')
  const t1 = await login('stu01')
  const a = await grabAndPay(t1, TT1)
  const rosterA = await call('GET', `/api/organizer/activities/${act1}/roster`, organizer)
  const itemA = rosterA.body.find((r) => r.ticketCode === a.ticketCode)
  check(
    rosterA.status === 200 && rosterA.body.length === 1 && itemA && itemA.ticketStatus === 'VALID' &&
      itemA.orderStatus === 'PAID' && itemA.username === 'stu01' && itemA.checkedAt === null,
    'A1 报名名单含该票（VALID/PAID/stu01）',
    `count=${rosterA.body.length}`
  )
  const previewA = await call('GET', `/api/organizer/checkins/${a.ticketCode}`, organizer)
  check(previewA.status === 200 && previewA.body.ticketStatus === 'VALID', 'A2 核销码预览 200 VALID', `status=${previewA.status}`)
  const verifyA = await verify(organizer, a.ticketCode)
  check(verifyA.status === 200 && verifyA.body.ticketStatus === 'USED' && verifyA.body.checkedAt != null, 'A3 核销 200 USED 且有 checkedAt', `status=${verifyA.status}`)
  const sA = ticketSnap(a.ticketCode)
  check(sA.ticket === 'USED' && sA.order === 'PAID' && sA.refund === '无', 'A4 库里票 USED、订单 PAID', sA.text)
  const verifyA2 = await verify(organizer, a.ticketCode)
  check(verifyA2.status === 409 && verifyA2.body.message === '票状态为 USED，不允许核销', 'A5 重复核销 409', `status=${verifyA2.status} msg=${verifyA2.body.message}`)
  const rosterUsed = await call('GET', `/api/organizer/activities/${act1}/roster?status=USED`, organizer)
  check(rosterUsed.status === 200 && rosterUsed.body.length === 1 && rosterUsed.body[0].ticketCode === a.ticketCode && rosterUsed.body[0].checkedAt != null, 'A6 名单按 USED 筛选命中', `count=${rosterUsed.body.length}`)
  const aApplyUsed = await call('POST', `/api/student/orders/${a.orderId}/refund`, t1)
  const aRefundRows = Number(mysql(`SELECT COUNT(*) FROM campuspass.refund_request WHERE order_id=${a.orderId}`))
  check(aApplyUsed.status === 409 && aApplyUsed.body.message === '票状态为 USED，不允许退款' && aRefundRows === 0, 'A7 已核销票申请退款 409、不建申请', `status=${aApplyUsed.status} msg=${aApplyUsed.body.message} rows=${aRefundRows}`)

  // ---------- B 待审退款拦截 → 驳回后放行 ----------
  console.log('\n== B 待审退款拦截 → 驳回后放行（stu02） ==')
  const t2 = await login('stu02')
  const b = await grabAndPay(t2, TT1)
  const bApply = await call('POST', `/api/student/orders/${b.orderId}/refund`, t2)
  check(bApply.status === 201 && bApply.body.status === 'PENDING', 'B1 申请退款 201 PENDING', `status=${bApply.status}`)
  const rB = bApply.body.id
  const bVerify1 = await verify(organizer, b.ticketCode)
  check(bVerify1.status === 409 && bVerify1.body.message === '该订单有待审核的退款申请，不允许核销', 'B2 待审退款票核销 409', `status=${bVerify1.status} msg=${bVerify1.body.message}`)
  const sB0 = ticketSnap(b.ticketCode)
  check(sB0.ticket === 'VALID' && sB0.refund === 'PENDING', 'B3 被拦后票仍 VALID', sB0.text)
  const bReject = await call('POST', `/api/organizer/refunds/${rB}/reject`, organizer)
  check(bReject.status === 200 && bReject.body.status === 'REJECTED', 'B4 驳回退款 200 REJECTED', `status=${bReject.status}`)
  const bVerify2 = await verify(organizer, b.ticketCode)
  check(bVerify2.status === 200 && bVerify2.body.ticketStatus === 'USED', 'B5 驳回后核销 200 USED', `status=${bVerify2.status}`)
  const sB1 = ticketSnap(b.ticketCode)
  check(sB1.ticket === 'USED' && sB1.order === 'PAID' && sB1.refund === 'REJECTED', 'B6 库里票 USED、退款 REJECTED', sB1.text)

  // ---------- C 已退款作废票不能核销 ----------
  console.log('\n== C 已退款（VOID）票不能核销（stu03） ==')
  const t3 = await login('stu03')
  const c = await grabAndPay(t3, TT1)
  const cApply = await call('POST', `/api/student/orders/${c.orderId}/refund`, t3)
  const rC = cApply.body.id
  const cApprove = await call('POST', `/api/organizer/refunds/${rC}/approve`, organizer)
  check(cApply.status === 201 && cApprove.status === 200 && cApprove.body.status === 'APPROVED', 'C1 申请并审核通过', `apply=${cApply.status} approve=${cApprove.status}`)
  const cVerify = await verify(organizer, c.ticketCode)
  check(cVerify.status === 409 && cVerify.body.message === '票状态为 VOID，不允许核销', 'C2 VOID 票核销 409', `status=${cVerify.status} msg=${cVerify.body.message}`)
  const sC = ticketSnap(c.ticketCode)
  check(sC.ticket === 'VOID' && sC.order === 'REFUNDED' && sC.refund === 'APPROVED', 'C3 库里票 VOID、订单 REFUNDED', sC.text)

  // ---------- D 并发双核销 ----------
  console.log('\n== D 并发双核销（stu04） ==')
  const t4 = await login('stu04')
  const d = await grabAndPay(t4, TT1)
  const dResults = await Promise.all([verify(organizer, d.ticketCode), verify(organizer, d.ticketCode)])
  const dCodes = dResults.map((r) => r.status).sort().join(',')
  const dMsg = dResults.find((r) => r.status === 409)?.body.message
  check(dCodes === '200,409' && dMsg === '票状态为 USED，不允许核销', 'D1 并发核销 1×200 + 1×409', `codes=${dCodes} msg=${dMsg}`)
  const sD = ticketSnap(d.ticketCode)
  const dRows = Number(mysql(`SELECT COUNT(*) FROM campuspass.ticket WHERE order_id=${d.orderId}`))
  check(sD.ticket === 'USED' && dRows === 1, 'D2 票 USED 且仍只有 1 行', `rows=${dRows} ${sD.text}`)

  // ---------- E 核销 vs 退款审核并发 ----------
  console.log('\n== E 核销 vs 退款审核并发（stu05） ==')
  const t5 = await login('stu05')
  const e = await grabAndPay(t5, TT1)
  const eApply = await call('POST', `/api/student/orders/${e.orderId}/refund`, t5)
  const rE = eApply.body.id
  const eResults = await Promise.all([verify(organizer, e.ticketCode), call('POST', `/api/organizer/refunds/${rE}/approve`, organizer)])
  const eVerify = eResults[0]
  const eApprove = eResults[1]
  const sE = ticketSnap(e.ticketCode)
  let eOk = false
  let eBranch = ''
  if (sE.ticket === 'USED') {
    eBranch = `核销赢：verify=${eVerify.status} approve=${eApprove.status} ${eApprove.body.message || ''}`
    eOk = eVerify.status === 200 && eApprove.status === 409 && eApprove.body.message === '票状态为 USED，不允许退款' &&
      sE.order === 'PAID' && sE.refund === 'PENDING'
  } else if (sE.ticket === 'VOID') {
    eBranch = `退款赢：verify=${eVerify.status} ${eVerify.body.message || ''} approve=${eApprove.status}`
    eOk = eApprove.status === 200 && eVerify.status === 409 &&
      ['该订单有待审核的退款申请，不允许核销', '票状态为 VOID，不允许核销'].includes(eVerify.body.message) &&
      sE.order === 'REFUNDED' && sE.refund === 'APPROVED'
  }
  check(eOk, 'E1 核销与退款通过只有一个赢、状态一致', `${eBranch} | ${sE.text}`)

  // ---------- F 权限与边界 ----------
  console.log('\n== F 权限与边界（活动 17 归 organizer2，stu06） ==')
  const t6 = await login('stu06')
  const f = await grabAndPay(t6, TT2)
  const fPreviewOther = await call('GET', `/api/organizer/checkins/${f.ticketCode}`, organizer)
  check(fPreviewOther.status === 403 && fPreviewOther.body.message === '只能核销自己活动的票', 'F1 别的活动预览 403', `status=${fPreviewOther.status} msg=${fPreviewOther.body.message}`)
  const fVerifyOther = await verify(organizer, f.ticketCode)
  check(fVerifyOther.status === 403 && fVerifyOther.body.message === '只能核销自己活动的票', 'F2 别的活动核销 403', `status=${fVerifyOther.status} msg=${fVerifyOther.body.message}`)
  const fRosterOther = await call('GET', `/api/organizer/activities/${act2}/roster`, organizer)
  check(fRosterOther.status === 403 && fRosterOther.body.message === '只能操作自己的活动', 'F3 别的活动名单 403', `status=${fRosterOther.status} msg=${fRosterOther.body.message}`)
  const fPreviewOrg2 = await call('GET', `/api/organizer/checkins/${f.ticketCode}`, organizer2)
  check(fPreviewOrg2.status === 200 && fPreviewOrg2.body.ticketStatus === 'VALID' && fPreviewOrg2.body.username === 'stu06', 'F4 所属主办方预览 200 VALID', `status=${fPreviewOrg2.status}`)
  const fUnknown = await verify(organizer, 'TKday11notexist')
  check(fUnknown.status === 404 && fUnknown.body.message === '票码不存在', 'F5 票码不存在 404', `status=${fUnknown.status} msg=${fUnknown.body.message}`)
  const fPreviewUnknown = await call('GET', '/api/organizer/checkins/TKday11notexist', organizer)
  check(fPreviewUnknown.status === 404 && fPreviewUnknown.body.message === '票码不存在', 'F6 预览票码不存在 404', `status=${fPreviewUnknown.status} msg=${fPreviewUnknown.body.message}`)
  const fAnon = await verify(null, f.ticketCode)
  check(fAnon.status === 401 && fAnon.body.message === '未登录或登录已过期', 'F7 匿名核销 401', `status=${fAnon.status} msg=${fAnon.body.message}`)
  const fStudent = await verify(t1, f.ticketCode)
  check(fStudent.status === 403 && fStudent.body.message === '没有访问权限', 'F8 student 核销 403', `status=${fStudent.status} msg=${fStudent.body.message}`)
  const fBlank = await call('POST', '/api/organizer/checkins/verify', organizer, { ticketCode: '   ' })
  check(fBlank.status === 400 && fBlank.body.message === 'ticketCode 不能为空', 'F9 空白票码 400', `status=${fBlank.status} msg=${fBlank.body.message}`)

  // 名单总数 / 状态筛选与库一致
  const rosterAll = await call('GET', `/api/organizer/activities/${act1}/roster`, organizer)
  const rosterVoid = await call('GET', `/api/organizer/activities/${act1}/roster?status=VOID`, organizer)
  const dbVoid = Number(mysql(`SELECT COUNT(*) FROM campuspass.ticket WHERE activity_id=${act1} AND status='VOID'`))
  check(
    rosterAll.status === 200 && rosterAll.body.length === 5 && rosterVoid.status === 200 && rosterVoid.body.length === dbVoid,
    'F10 名单共 5 行，VOID 筛选与库一致',
    `all=${rosterAll.body.length} void=${rosterVoid.body.length}/${dbVoid}`
  )

  console.log('\n== 最终状态 ==')
  console.log(
    mysql(
      `SELECT CONCAT('order#',o.id,' act=',o.activity_id,' ',o.status,' ticket=',t.status,' refund=',COALESCE(r.status,'无')) ` +
        `FROM campuspass.orders o JOIN campuspass.ticket t ON t.order_id=o.id ` +
        `LEFT JOIN campuspass.refund_request r ON r.order_id=o.id ` +
        `WHERE o.activity_id IN (${act1},${act2}) ORDER BY o.id`
    ).split('\n').join('\n')
  )
  for (const [label, tt] of [['tt21', TT1], ['tt22', TT2]]) {
    console.log(`[final] ${label} remaining=${mysql(`SELECT remaining FROM campuspass.ticket_type WHERE id=${tt}`)} redis=${redis(`--raw get campuspass:stock:tt:${tt}`)}`)
  }
  console.log(`[result] ${failed === 0 ? 'ALL PASS' : failed + ' FAILED'}`)
  process.exit(failed === 0 ? 0 : 1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
