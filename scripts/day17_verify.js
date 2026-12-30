// Day 17/18 补强验证：活动状态条件更新（并发 submit / approve vs reject / 非可编辑态编辑）
// + 驳回后编辑重提（REJECTED 可编辑、可重新提交、并发双重重提只成功一次）+ 禁用用户拦截
// 用法：node scripts/day17_verify.js
// 前置：后端 8081 已启动；MySQL/Redis 本机可用；stu210 存在（day14 fixture）。

const { execSync } = require('child_process')
const BASE = process.env.BASE || 'http://127.0.0.1:8081'
const mysql = (sql) =>
  execSync(`mysql -uroot -p123456 -N -e "${sql}"`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()

const TITLE_A = 'Day17 状态条件更新测试'
const TITLE_B = 'Day17 草稿编辑测试'
const TITLE_C = 'Day17 驳回重提测试'
const TITLE_D = 'Day17 并发重提测试'
const TITLE_E = 'Day17 过期时间提交测试'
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

async function loginRaw(username, password = '123456') {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })
  const body = await res.json().catch(() => ({}))
  return { status: res.status, body, token: body.token }
}

async function call(method, path, token, body) {
  const headers = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(`${BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  const json = await res.json().catch(() => ({}))
  return { status: res.status, body: json }
}

function deleteActivity(id) {
  if (!id) return
  mysql(`DELETE FROM campuspass.orders WHERE activity_id=${id};` +
    `DELETE FROM campuspass.ticket WHERE activity_id=${id};` +
    `DELETE FROM campuspass.ticket_type WHERE activity_id=${id};` +
    `DELETE FROM campuspass.activity WHERE id=${id};`)
}

function resetActivities() {
  for (const title of [TITLE_A, TITLE_B, TITLE_C, TITLE_D, TITLE_E]) {
    const aid = mysql(`SELECT id FROM campuspass.activity WHERE title='${title}'`)
    if (aid) deleteActivity(aid)
  }
}

function bodyOf(title, name = '测试票', description = 'Day17 验证') {
  return {
    title,
    description,
    location: '测试场地',
    startTime: dt(72),
    endTime: dt(76),
    ticketTypes: [{ name, price: 1.0, stock: 5 }],
  }
}

async function main() {
  resetActivities()

  const organizer = await login('organizer')
  const admin = await login('admin')
  const stu = await login('stu210')

  console.log('\n== A 活动状态条件更新 ==')
  const created = await call('POST', '/api/organizer/activities', organizer, bodyOf(TITLE_A))
  const aid = created.body.id
  check(created.status === 201 && created.body.status === 'DRAFT', 'A0 建活动 201 DRAFT', `activity=${aid}`)

  // A1 并发双 submit（同一 token 两个请求）：条件更新只允许一个 200
  const [s1, s2] = await Promise.all([
    call('POST', `/api/organizer/activities/${aid}/submit`, organizer),
    call('POST', `/api/organizer/activities/${aid}/submit`, organizer),
  ])
  const submitCodes = [s1.status, s2.status].sort().join(',')
  const submitConflict = s1.status === 409 ? s1 : s2
  const dbAfterSubmit = mysql(`SELECT status FROM campuspass.activity WHERE id=${aid}`)
  check(submitCodes === '200,409' && dbAfterSubmit === 'PENDING', 'A1 并发双 submit → 1×200 + 1×409', `codes=${submitCodes} db=${dbAfterSubmit}`)
  check(submitConflict.status === 409 && submitConflict.body.message === '当前状态为 PENDING，不允许该操作',
    'A2 双 submit 失败方 409 文案', `status=${submitConflict.status} msg=${submitConflict.body.message || ''}`)

  // A3 PENDING 状态编辑 → 条件更新影响 0 行 → 409
  const editPending = await call('PUT', `/api/organizer/activities/${aid}`, organizer, bodyOf('Day17 改名尝试'))
  const dbTitle = mysql(`SELECT title FROM campuspass.activity WHERE id=${aid}`)
  check(editPending.status === 409 && editPending.body.message === '当前状态为 PENDING，不允许该操作' && dbTitle === TITLE_A,
    'A3 PENDING 状态编辑 409 且标题未变', `status=${editPending.status} msg=${editPending.body.message || ''} title=${dbTitle}`)

  // A4 并发 approve vs reject：同一 admin token 同时发，只有一个生效
  const [ap, rj] = await Promise.all([
    call('POST', `/api/admin/activities/${aid}/approve`, admin),
    call('POST', `/api/admin/activities/${aid}/reject`, admin, { reason: '并发驳回' }),
  ])
  const pairCodes = [ap.status, rj.status].sort().join(',')
  const winnerStatus = ap.status === 200 ? 'APPROVED' : 'REJECTED'
  const conflict = ap.status === 409 ? ap : rj
  const dbStatus = mysql(`SELECT status FROM campuspass.activity WHERE id=${aid}`)
  const dbReason = mysql(`SELECT reject_reason FROM campuspass.activity WHERE id=${aid}`)
  check(pairCodes === '200,409' && dbStatus === winnerStatus && (winnerStatus === 'REJECTED' ? dbReason === '并发驳回' : dbReason === ''),
    'A4 并发 approve vs reject → 1×200 + 1×409，库状态=赢家', `codes=${pairCodes} winner=${winnerStatus} db=${dbStatus} reason=${dbReason}`)
  check(conflict.status === 409 && conflict.body.message === `当前状态为 ${winnerStatus}，不允许该操作`,
    'A5 失败方 409 文案=当前状态为赢家状态', `status=${conflict.status} msg=${conflict.body.message || ''}`)

  // A6 已定态后再审核（另一个方向）→ 409（按赢家分支）
  const otherApprove = winnerStatus === 'APPROVED'
    ? await call('POST', `/api/admin/activities/${aid}/reject`, admin, { reason: '再驳回' })
    : await call('POST', `/api/admin/activities/${aid}/approve`, admin)
  check(otherApprove.status === 409 && otherApprove.body.message === `当前状态为 ${winnerStatus}，不允许该操作`,
    `A6 已 ${winnerStatus} 后再审核 → 409`, `status=${otherApprove.status} msg=${otherApprove.body.message || ''}`)

  // A7 DRAFT 编辑仍正常（条件更新的正常分支）
  const createdB = await call('POST', '/api/organizer/activities', organizer, bodyOf(TITLE_B))
  const bid = createdB.body.id
  const editDraft = await call('PUT', `/api/organizer/activities/${bid}`, organizer, bodyOf(TITLE_B + '已改'))
  const dbB = mysql(`SELECT CONCAT(status, '|', title) FROM campuspass.activity WHERE id=${bid}`)
  check(createdB.status === 201 && editDraft.status === 200 && dbB === 'DRAFT|' + TITLE_B + '已改',
    'A7 DRAFT 状态编辑 200 标题已改', `status=${editDraft.status} db=${dbB}`)

  console.log('\n== C 驳回后编辑 + 重新提交 ==')
  const createdC = await call('POST', '/api/organizer/activities', organizer, bodyOf(TITLE_C))
  const cid = createdC.body.id
  const cSubmit = await call('POST', `/api/organizer/activities/${cid}/submit`, organizer)
  const cReject = await call('POST', `/api/admin/activities/${cid}/reject`, admin, { reason: '请补充简介' })
  const cDb0 = mysql(`SELECT CONCAT(status, '|', reject_reason) FROM campuspass.activity WHERE id=${cid}`)
  check(createdC.status === 201 && cSubmit.status === 200 && cReject.status === 200 &&
    cReject.body.status === 'REJECTED' && cDb0 === 'REJECTED|请补充简介',
    'C0 建活动 → 提交 → 驳回 REJECTED（带驳回原因）', `id=${cid} db=${cDb0}`)

  // C1 REJECTED 可编辑：改标题 + 简介 → 200；状态仍 REJECTED，驳回原因保留（提交时才清）
  const cEdit = await call('PUT', `/api/organizer/activities/${cid}`, organizer,
    bodyOf(TITLE_C + '已改', '测试票', '已按要求补充简介'))
  const cDb1 = mysql(`SELECT CONCAT(status, '|', title, '|', reject_reason) FROM campuspass.activity WHERE id=${cid}`)
  check(cEdit.status === 200 && cEdit.body.title === TITLE_C + '已改' && cEdit.body.status === 'REJECTED' &&
    cDb1 === `REJECTED|${TITLE_C}已改|请补充简介`,
    'C1 驳回后编辑 200（状态仍 REJECTED、原因保留）', `status=${cEdit.status} db=${cDb1}`)

  // C2 重新提交：REJECTED → PENDING，reject_reason 清空
  const cResubmit = await call('POST', `/api/organizer/activities/${cid}/submit`, organizer)
  const cDb2 = mysql(`SELECT CONCAT(status, '|', reject_reason) FROM campuspass.activity WHERE id=${cid}`)
  check(cResubmit.status === 200 && cResubmit.body.status === 'PENDING' && cDb2 === 'PENDING|',
    'C2 重新提交 200 PENDING 且 reject_reason 清空', `status=${cResubmit.status} db=${cDb2}`)

  // C3 重提后管理员通过 → APPROVED
  const cApprove = await call('POST', `/api/admin/activities/${cid}/approve`, admin)
  const cDb3 = mysql(`SELECT status FROM campuspass.activity WHERE id=${cid}`)
  check(cApprove.status === 200 && cApprove.body.status === 'APPROVED' && cDb3 === 'APPROVED',
    'C3 重提后审核通过 200 APPROVED', `status=${cApprove.status} db=${cDb3}`)

  // C4 APPROVED 后：编辑 / 提交 / 审核 全部 409（不能被重提路径绕过）
  const cEditApproved = await call('PUT', `/api/organizer/activities/${cid}`, organizer, bodyOf('Day17 改名尝试2'))
  const cSubmitApproved = await call('POST', `/api/organizer/activities/${cid}/submit`, organizer)
  const cRejectApproved = await call('POST', `/api/admin/activities/${cid}/reject`, admin, { reason: '再驳回' })
  check(cEditApproved.status === 409 && cEditApproved.body.message === '当前状态为 APPROVED，不允许该操作' &&
    cSubmitApproved.status === 409 && cSubmitApproved.body.message === '当前状态为 APPROVED，不允许该操作' &&
    cRejectApproved.status === 409 && cRejectApproved.body.message === '当前状态为 APPROVED，不允许该操作',
    'C4 APPROVED 后编辑/提交/审核全部 409', `edit=${cEditApproved.status} submit=${cSubmitApproved.status} reject=${cRejectApproved.status}`)

  // C5 并发双重重提：驳回后两个 submit 同时发 → 1×200 + 1×409
  const createdD = await call('POST', '/api/organizer/activities', organizer, bodyOf(TITLE_D))
  const did = createdD.body.id
  await call('POST', `/api/organizer/activities/${did}/submit`, organizer)
  await call('POST', `/api/admin/activities/${did}/reject`, admin, { reason: '再改改' })
  const [r1, r2] = await Promise.all([
    call('POST', `/api/organizer/activities/${did}/submit`, organizer),
    call('POST', `/api/organizer/activities/${did}/submit`, organizer),
  ])
  const resubmitCodes = [r1.status, r2.status].sort().join(',')
  const resubmitConflict = r1.status === 409 ? r1 : r2
  const dDb = mysql(`SELECT status FROM campuspass.activity WHERE id=${did}`)
  check(resubmitCodes === '200,409' && dDb === 'PENDING' &&
    resubmitConflict.body.message === '当前状态为 PENDING，不允许该操作',
    'C5 并发双重重提 → 1×200 + 1×409（只进一次 PENDING）', `codes=${resubmitCodes} db=${dDb} msg=${resubmitConflict.body.message || ''}`)

  deleteActivity(aid)
  deleteActivity(bid)
  deleteActivity(cid)
  deleteActivity(did)

  // C6 开始时间已过的草稿：提交 → 400（条件里的 start_time > NOW() 不满足），状态仍 DRAFT
  const createdE = await call('POST', '/api/organizer/activities', organizer, bodyOf(TITLE_E))
  const eid = createdE.body.id
  mysql(`UPDATE campuspass.activity SET start_time = NOW() - INTERVAL 1 DAY, end_time = NOW() - INTERVAL 1 HOUR WHERE id=${eid}`)
  const eSubmitPast = await call('POST', `/api/organizer/activities/${eid}/submit`, organizer)
  const eDb0 = mysql(`SELECT status FROM campuspass.activity WHERE id=${eid}`)
  check(eSubmitPast.status === 400 && eSubmitPast.body.message === '活动开始时间已过，请先编辑修改开始时间' && eDb0 === 'DRAFT',
    'C6 开始时间已过的草稿提交 → 400，状态仍 DRAFT', `status=${eSubmitPast.status} msg=${eSubmitPast.body.message || ''} db=${eDb0}`)

  // C7 编辑改回未来 → 提交 → 驳回；再把开始时间改成过去 → 重新提交 → 400 仍 REJECTED
  const eEdit = await call('PUT', `/api/organizer/activities/${eid}`, organizer, bodyOf(TITLE_E + '已改'))
  await call('POST', `/api/organizer/activities/${eid}/submit`, organizer)
  await call('POST', `/api/admin/activities/${eid}/reject`, admin, { reason: '时间有误' })
  mysql(`UPDATE campuspass.activity SET start_time = NOW() - INTERVAL 1 DAY WHERE id=${eid}`)
  const eResubmitPast = await call('POST', `/api/organizer/activities/${eid}/submit`, organizer)
  const eDb1 = mysql(`SELECT status FROM campuspass.activity WHERE id=${eid}`)
  check(eEdit.status === 200 && eResubmitPast.status === 400 &&
    eResubmitPast.body.message === '活动开始时间已过，请先编辑修改开始时间' && eDb1 === 'REJECTED',
    'C7 驳回后开始时间已过：重新提交 → 400，仍 REJECTED',
    `edit=${eEdit.status} resubmit=${eResubmitPast.status} msg=${eResubmitPast.body.message || ''} db=${eDb1}`)

  // C8 过期驳回活动：编辑把时间改回未来 → 200，再重新提交 → 200 PENDING
  const eFix = await call('PUT', `/api/organizer/activities/${eid}`, organizer, bodyOf(TITLE_E + '已改2'))
  const eResubmitOk = await call('POST', `/api/organizer/activities/${eid}/submit`, organizer)
  const eDb2 = mysql(`SELECT status FROM campuspass.activity WHERE id=${eid}`)
  check(eFix.status === 200 && eResubmitOk.status === 200 && eResubmitOk.body.status === 'PENDING' && eDb2 === 'PENDING',
    'C8 过期驳回活动编辑改回未来时间 → 重新提交 200 PENDING', `edit=${eFix.status} resubmit=${eResubmitOk.status} db=${eDb2}`)

  // C9 开始时间已过的 PENDING：审核通过 → 400（状态仍 PENDING）
  mysql(`UPDATE campuspass.activity SET start_time = NOW() - INTERVAL 1 DAY WHERE id=${eid}`)
  const eApprovePast = await call('POST', `/api/admin/activities/${eid}/approve`, admin)
  const eDb3 = mysql(`SELECT status FROM campuspass.activity WHERE id=${eid}`)
  check(eApprovePast.status === 400 && eApprovePast.body.message === '活动开始时间已过，不能通过审核' && eDb3 === 'PENDING',
    'C9 开始时间已过的 PENDING 审核通过 → 400，状态仍 PENDING', `status=${eApprovePast.status} msg=${eApprovePast.body.message || ''} db=${eDb3}`)

  // C10 过期 PENDING 仍可驳回（驳回不受时间校验拦截）
  const eRejectPast = await call('POST', `/api/admin/activities/${eid}/reject`, admin, { reason: '时间已过，请修改后重提' })
  const eDb4 = mysql(`SELECT status FROM campuspass.activity WHERE id=${eid}`)
  check(eRejectPast.status === 200 && eRejectPast.body.status === 'REJECTED' && eDb4 === 'REJECTED',
    'C10 过期 PENDING 仍可驳回 200 REJECTED', `status=${eRejectPast.status} db=${eDb4}`)

  deleteActivity(eid)

  console.log('\n== B 禁用用户拦截 ==')
  const meBefore = await call('GET', '/api/auth/me', stu)
  mysql("UPDATE campuspass.sys_user SET status=0 WHERE username='stu210'")
  let meDisabled, ordersDisabled, reloginDisabled
  try {
    meDisabled = await call('GET', '/api/auth/me', stu)
    ordersDisabled = await call('GET', '/api/student/orders', stu)
    reloginDisabled = await loginRaw('stu210')
  } finally {
    mysql("UPDATE campuspass.sys_user SET status=1 WHERE username='stu210'")
  }
  check(meBefore.status === 200, 'B1 禁用前 /api/auth/me 200', `status=${meBefore.status}`)
  check(meDisabled.status === 403 && meDisabled.body.message === '账号已被禁用',
    'B2 禁用后旧 token 调 /me → 403 账号已被禁用', `status=${meDisabled.status} msg=${meDisabled.body.message || ''}`)
  check(ordersDisabled.status === 403 && ordersDisabled.body.message === '账号已被禁用',
    'B3 禁用后旧 token 调 /api/student/orders → 403 账号已被禁用', `status=${ordersDisabled.status} msg=${ordersDisabled.body.message || ''}`)
  check(reloginDisabled.status === 403 && reloginDisabled.body.message === '账号已被禁用',
    'B4 禁用后重新登录 → 403 账号已被禁用', `status=${reloginDisabled.status} msg=${reloginDisabled.body.message || ''}`)
  const meRestored = await call('GET', '/api/auth/me', stu)
  const reloginOk = await loginRaw('stu210')
  check(meRestored.status === 200 && reloginOk.status === 200 && !!reloginOk.token,
    'B5 恢复 status=1 后旧 token 与重新登录都 200', `me=${meRestored.status} relogin=${reloginOk.status}`)
  const dbStatusAfter = mysql("SELECT status FROM campuspass.sys_user WHERE username='stu210'")
  check(dbStatusAfter === '1', 'B6 收尾 stu210.status 已恢复 1', `status=${dbStatusAfter}`)

  console.log(failed === 0 ? '\n[result] ALL PASS' : `\n[result] FAILED ${failed}`)
  process.exit(failed === 0 ? 0 : 1)
}

async function login(username) {
  const r = await loginRaw(username)
  if (!r.token) throw new Error(`login ${username} failed ${r.status} ${JSON.stringify(r.body)}`)
  return r.token
}

main().catch((err) => {
  console.error(err)
  try { mysql("UPDATE campuspass.sys_user SET status=1 WHERE username='stu210'") } catch {}
  process.exit(1)
})
