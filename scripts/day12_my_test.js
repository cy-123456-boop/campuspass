// Day 12 我的订单 / 我的活动 / 主办方活动管理列表 / 唯一索引放宽 全链路实测（可复跑）
// 用法：node scripts/day12_my_test.js
// 前置：已执行 sql/day12_migration.sql + scripts/day12_fixture.sql；后端用快扫描启动：
//   --campuspass.order.release-interval-ms=500 --campuspass.order.release-initial-delay-ms=500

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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const pad = (n) => String(n).padStart(2, '0')
const dateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const dayOffset = (offset) => {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return dateStr(d)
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

async function grab(token, ticketTypeId) {
  const created = await call('POST', '/api/student/orders', token, { ticketTypeId })
  if (created.status !== 201) throw new Error(`grab failed ${created.status} ${JSON.stringify(created.body)}`)
  return created.body.id
}

async function pay(token, orderId) {
  const paid = await call('POST', `/api/student/orders/${orderId}/pay`, token)
  if (paid.status !== 200) throw new Error(`pay failed ${paid.status} ${JSON.stringify(paid.body)}`)
  return paid.body.ticketCode
}

async function grabAndPay(token, ticketTypeId) {
  const orderId = await grab(token, ticketTypeId)
  return { orderId, ticketCode: await pay(token, orderId) }
}

const uid = (username) => Number(mysql(`SELECT id FROM campuspass.sys_user WHERE username='${username}'`))

async function main() {
  const actOrder = Number(mysql(`SELECT id FROM campuspass.activity WHERE title='Day12 我的订单测试'`))
  const actTime = Number(mysql(`SELECT id FROM campuspass.activity WHERE title='Day12 时间分类测试'`))
  const ttOrder = Number(mysql(`SELECT id FROM campuspass.ticket_type WHERE activity_id=${actOrder} AND name='日票'`))
  const ttTime = Number(mysql(`SELECT id FROM campuspass.ticket_type WHERE activity_id=${actTime} AND name='日票'`))
  mysql(
    `DELETE FROM campuspass.refund_request WHERE activity_id IN (${actOrder},${actTime});` +
      `DELETE FROM campuspass.ticket WHERE activity_id IN (${actOrder},${actTime});` +
      `DELETE FROM campuspass.orders WHERE activity_id IN (${actOrder},${actTime});` +
      `UPDATE campuspass.ticket_type SET remaining=stock WHERE id IN (${ttOrder},${ttTime});` +
      `UPDATE campuspass.activity SET start_time='2026-12-31 19:00:00', end_time='2026-12-31 21:00:00' WHERE id IN (${actOrder},${actTime});`
  )
  redis(`del campuspass:stock:tt:${ttOrder} campuspass:stock:tt:${ttTime}`)
  console.log(`[reset] activity=${actOrder}(tt=${ttOrder} stock=10)、${actTime}(tt=${ttTime} stock=3) 清空，库存重置`)

  const organizer = await login('organizer')
  const organizer2 = await login('organizer2')
  const t200 = await login('stu200')
  const t201 = await login('stu201')
  const t202 = await login('stu202')
  const t203 = await login('stu203')

  // ---------- A 取消/退款后再报 + 我的订单筛选 ----------
  console.log('\n== A 取消/退款后再报 + 我的订单（stu200） ==')
  const o1 = await grab(t200, ttOrder)
  const c1 = await call('POST', `/api/student/orders/${o1}/cancel`, t200)
  check(c1.status === 200 && c1.body.status === 'CANCELLED', 'A1 取消 PENDING_PAY 订单', `order=${o1}`)
  const o2 = await grab(t200, ttOrder)
  check(o2 !== o1, 'A2 取消后可再抢同一活动（新订单 201）', `o1=${o1} → o2=${o2}`)
  const tkB = await pay(t200, o2)
  const applyB = await call('POST', `/api/student/orders/${o2}/refund`, t200)
  const rB = applyB.body.id
  const apprB = await call('POST', `/api/organizer/refunds/${rB}/approve`, organizer)
  check(applyB.status === 201 && apprB.status === 200 && apprB.body.status === 'APPROVED', 'A3 订单 o2 申请并退款通过', `o2=${o2}`)
  const o3 = await grab(t200, ttOrder)
  check(o3 !== o2, 'A4 退款后可再抢同一活动（新订单 201）', `o2=${o2} → o3=${o3}`)
  const tkC = await pay(t200, o3)
  const dup = await call('POST', '/api/student/orders', t200, { ticketTypeId: ttOrder })
  check(dup.status === 409 && dup.body.message === '你已报名过该活动', 'A5 有效 PAID 订单仍挡重复报名 409', `status=${dup.status} msg=${dup.body.message}`)
  const remA = Number(mysql(`SELECT remaining FROM campuspass.ticket_type WHERE id=${ttOrder}`))
  const redisA = Number(redis(`--raw get campuspass:stock:tt:${ttOrder}`))
  check(remA === 9 && redisA === 9, 'A6 库存对账（10 - o3 占用 1 = 9）', `remaining=${remA} redis=${redisA}`)

  const u200 = uid('stu200')
  const activeRows = mysql(
    `SELECT CONCAT(id,':',status,':',COALESCE(active_user_activity,'NULL')) FROM campuspass.orders WHERE user_id=${u200} AND activity_id=${actOrder} ORDER BY id`
  ).split('\n').map((x) => x.trim()).filter(Boolean)
  check(
    activeRows.length === 3 && activeRows[0].endsWith('CANCELLED:NULL') && activeRows[1].endsWith('REFUNDED:NULL') &&
      activeRows[2].endsWith(`PAID:${u200}:${actOrder}`),
    'A7 订单生成列：CANCELLED/REFUNDED 为 NULL，PAID 占位',
    activeRows.join('; ')
  )
  const ticketRows = mysql(
    `SELECT CONCAT(status,':',COALESCE(active_ticket_user,'NULL')) FROM campuspass.ticket WHERE user_id=${u200} AND activity_id=${actOrder} ORDER BY id`
  ).split('\n').map((x) => x.trim()).filter(Boolean)
  check(
    ticketRows.length === 2 && ticketRows[0] === 'VOID:NULL' && ticketRows[1] === `VALID:${actOrder}:${u200}`,
    'A8 票生成列：VOID 为 NULL、VALID 占位（同一用户同活动两行共存）',
    ticketRows.join('; ')
  )

  const list = await call('GET', '/api/student/orders', t200)
  const items = list.body.items || []
  check(
    list.status === 200 && list.body.total === 3 && items.length === 3 && items.map((x) => x.id).join(',') === [o3, o2, o1].join(','),
    'A9 我的订单默认：3 条按时间倒序',
    `total=${list.body.total} items=${items.map((x) => x.id + ':' + x.status).join(',')}`
  )
  check(
    items[0].activityTitle === 'Day12 我的订单测试' && items[0].ticketTypeName === '日票' && items[0].ticketStatus === 'VALID' &&
      items[0].ticketCode === tkC && items[0].refundStatus === null &&
      items[1].ticketStatus === 'VOID' && items[1].ticketCode === tkB && items[1].refundStatus === 'APPROVED' &&
      items[1].refundRequestId === rB && items[2].ticketStatus === null && items[2].ticketCode === null && items[2].refundStatus === null,
    'A10 订单行字段（活动/票种/票码/票状态/退款状态）',
    `o3=${items[0].ticketStatus}/${items[0].ticketCode?.slice(0, 6)} o2=${items[1].ticketStatus}/${items[1].refundStatus} o1=${items[2].ticketStatus}`
  )
  const qStatus = async (s) => (await call('GET', `/api/student/orders?status=${s}`, t200)).body
  const pPaid = await qStatus('PAID')
  const pCancel = await qStatus('CANCELLED')
  const pRef = await qStatus('REFUNDED')
  const pPend = await qStatus('PENDING_PAY')
  check(
    pPaid.total === 1 && pPaid.items[0].id === o3 && pCancel.total === 1 && pCancel.items[0].id === o1 &&
      pRef.total === 1 && pRef.items[0].id === o2 && pPend.total === 0 && pPend.items.length === 0,
    'A11 状态筛选 PAID/CANCELLED/REFUNDED/PENDING_PAY = 1/1/1/0',
    `paid=${pPaid.total} cancelled=${pCancel.total} refunded=${pRef.total} pending=${pPend.total}`
  )
  const today = dayOffset(0)
  const qDate = async (query) => call('GET', `/api/student/orders?${query}`, t200)
  const dToday = await qDate(`from=${today}&to=${today}`)
  const dFuture = await qDate(`from=${dayOffset(1)}`)
  const dPast = await qDate(`to=${dayOffset(-1)}`)
  const dBad = await qDate(`from=${dayOffset(1)}&to=${today}`)
  check(
    dToday.status === 200 && dToday.body.total === 3 && dFuture.body.total === 0 && dPast.body.total === 0 &&
      dBad.status === 400 && dBad.body.message === '开始日期不能晚于结束日期',
    'A12 日期筛选：今天 3 / 明天起 0 / 昨天前 0 / from>to 400',
    `today=${dToday.body.total} future=${dFuture.body.total} past=${dPast.body.total} bad=${dBad.status} ${dBad.body.message}`
  )
  const dBadFmt = await qDate('from=abc')
  check(dBadFmt.status === 400 && dBadFmt.body.message === 'from 格式不正确', 'A13 from 格式非法 400', `status=${dBadFmt.status} msg=${dBadFmt.body.message}`)
  const page1 = await call('GET', '/api/student/orders?page=1&size=2', t200)
  const page2 = await call('GET', '/api/student/orders?page=2&size=2', t200)
  const page0 = await call('GET', '/api/student/orders?page=0', t200)
  const sizeBig = await call('GET', '/api/student/orders?size=51', t200)
  check(
    page1.body.items.length === 2 && page1.body.total === 3 && page1.body.pages === 2 &&
      page2.body.items.length === 1 && page2.body.items[0].id === o1 && page2.body.page === 2 &&
      page0.status === 400 && page0.body.message === 'page 必须大于 0' &&
      sizeBig.status === 400 && sizeBig.body.message === 'size 必须在 1 到 50 之间',
    'A14 分页：size=2 第1页 2 条/第2页 1 条；page=0、size=51 → 400',
    `p1=${page1.body.items.length} p2=${page2.body.items.length} p0=${page0.status} s51=${sizeBig.status}`
  )
  const oAnon = await call('GET', '/api/student/orders', null)
  const oOrg = await call('GET', '/api/student/orders', organizer)
  check(
    oAnon.status === 401 && oAnon.body.message === '未登录或登录已过期' &&
      oOrg.status === 403 && oOrg.body.message === '没有访问权限',
    'A15 我的订单鉴权：匿名 401 / organizer 403',
    `anon=${oAnon.status} org=${oOrg.status}`
  )

  // ---------- B 我的活动（stu200：UPCOMING + EXPIRED / VOID） ----------
  console.log('\n== B 我的活动：待参加 / 已失效（stu200） ==')
  const myAct = await call('GET', '/api/student/activities', t200)
  const ma = myAct.body || []
  check(
    myAct.status === 200 && ma.length === 2 &&
      ma[0].ticketStatus === 'VALID' && ma[0].group === 'UPCOMING' && ma[0].orderStatus === 'PAID' && ma[0].checkedAt === null &&
      ma[1].ticketStatus === 'VOID' && ma[1].group === 'EXPIRED' && ma[1].orderStatus === 'REFUNDED' && ma[1].refundStatus === 'APPROVED',
    'B1 我的活动 2 条：新票 UPCOMING + 作废票 EXPIRED（已取消无票的订单不出现）',
    ma.map((x) => `${x.ticketStatus}/${x.group}/${x.orderStatus}`).join('; ')
  )
  check(
    ma[0].ticketCode === tkC && ma[0].title === 'Day12 我的订单测试' && ma[0].ticketTypeName === '日票' && ma[0].location === '测试场地',
    'B2 我的活动字段（活动标题/场地/票种/票码）',
    `${ma[0].title}/${ma[0].location}/${ma[0].ticketTypeName}`
  )
  const mq = async (query) => (await call('GET', `/api/student/activities?${query}`, t200)).body
  const mUp = await mq('group=UPCOMING')
  const mExp = await mq('group=EXPIRED')
  const mAtt = await mq('group=ATTENDED')
  const mBad = await mq('group=XXX')
  check(
    Array.isArray(mUp) && mUp.length === 1 && mUp[0].ticketStatus === 'VALID' &&
      mExp.length === 1 && mExp[0].ticketStatus === 'VOID' && mAtt.length === 0 &&
      mBad.code === 400 && mBad.message === 'group 只能是 UPCOMING、ATTENDED 或 EXPIRED',
    'B3 分组筛选 UPCOMING/EXPIRED/ATTENDED = 1/1/0；非法 group 400',
    `up=${mUp.length} exp=${mExp.length} att=${mAtt.length} bad=${mBad.code}`
  )
  const mFrom = await mq('from=2027-01-01')
  const mTo = await mq('to=2026-12-30')
  const mRange = await mq('from=2026-12-31&to=2026-12-31')
  const mCombo = await mq('from=2026-12-31&to=2026-12-31&group=UPCOMING')
  check(
    mFrom.length === 0 && mTo.length === 0 && mRange.length === 2 && mCombo.length === 1,
    'B4 活动开始日期筛选：2027 起 0 / 12-30 前 0 / 12-31 当天 2 / 加 group=UPCOMING 1',
    `from=${mFrom.length} to=${mTo.length} range=${mRange.length} combo=${mCombo.length}`
  )

  // ---------- C stu201 已参加（ATTENDED） ----------
  console.log('\n== C 已参加：核销后 ATTENDED（stu201） ==')
  const c201 = await grabAndPay(t201, ttOrder)
  const verify = await call('POST', '/api/organizer/checkins/verify', organizer, { ticketCode: c201.ticketCode })
  const act201 = await call('GET', '/api/student/activities?group=ATTENDED', t201)
  const a201 = act201.body || []
  check(
    verify.status === 200 && verify.body.ticketStatus === 'USED' && act201.status === 200 && a201.length === 1 &&
      a201[0].group === 'ATTENDED' && a201[0].ticketStatus === 'USED' && a201[0].orderStatus === 'PAID' && a201[0].checkedAt != null,
    'C1 核销 USED 的票 → 我的活动 ATTENDED 且 checkedAt 有值',
    `order=${c201.orderId} ticket=${a201[0]?.ticketStatus}/${a201[0]?.group}`
  )

  // ---------- D stu202 时间分类：活动结束 → EXPIRED ----------
  console.log('\n== D 时间分类：活动已结束（stu202） ==')
  const d202 = await grabAndPay(t202, ttTime)
  const before = await call('GET', '/api/student/activities', t202)
  mysql(`UPDATE campuspass.activity SET start_time=NOW() - INTERVAL 2 HOUR, end_time=NOW() - INTERVAL 1 HOUR WHERE id=${actTime}`)
  const after = await call('GET', '/api/student/activities', t202)
  const aBefore = before.body || []
  const aAfter = after.body || []
  check(
    aBefore.length === 1 && aBefore[0].group === 'UPCOMING' &&
      aAfter.length === 1 && aAfter[0].group === 'EXPIRED' && aAfter[0].ticketStatus === 'VALID' && aAfter[0].orderStatus === 'PAID',
    'D1 活动时间过掉后 VALID 票从 UPCOMING 变 EXPIRED（订单仍 PAID）',
    `before=${aBefore[0]?.group} after=${aAfter[0]?.group}`
  )
  mysql(`UPDATE campuspass.activity SET start_time='2026-12-31 19:00:00', end_time='2026-12-31 21:00:00' WHERE id=${actTime}`)

  // ---------- E 超时释放后再报（stu203） ----------
  console.log('\n== E 超时释放后可再报同一活动（stu203） ==')
  const e1 = await grab(t203, ttOrder)
  const remBefore = Number(mysql(`SELECT remaining FROM campuspass.ticket_type WHERE id=${ttOrder}`))
  mysql(`UPDATE campuspass.orders SET created_at = NOW() - INTERVAL 16 MINUTE WHERE id=${e1}`)
  await sleep(1800)
  const e1Status = mysql(`SELECT status FROM campuspass.orders WHERE id=${e1}`)
  const remMid = Number(mysql(`SELECT remaining FROM campuspass.ticket_type WHERE id=${ttOrder}`))
  const redisMid = Number(redis(`--raw get campuspass:stock:tt:${ttOrder}`))
  check(
    e1Status === 'CANCELLED' && remMid === remBefore + 1 && redisMid === remMid,
    'E1 过期订单被扫描释放 CANCELLED 且库存 +1',
    `order=${e1} status=${e1Status} rem ${remBefore}→${remMid} redis=${redisMid}`
  )
  const e2 = await grab(t203, ttOrder)
  check(e2 !== e1, 'E2 超时释放后可再抢同一活动（201 新订单）', `e1=${e1} → e2=${e2}`)
  const eCancel = await call('POST', `/api/student/orders/${e2}/cancel`, t203)
  const eRows = mysql(
    `SELECT CONCAT(status,':',COALESCE(active_user_activity,'NULL')) FROM campuspass.orders WHERE user_id=${uid('stu203')} AND activity_id=${actOrder} ORDER BY id`
  ).split('\n').map((x) => x.trim()).filter(Boolean)
  check(
    eCancel.status === 200 && eRows.length === 2 && eRows[0] === 'CANCELLED:NULL' && eRows[1] === 'CANCELLED:NULL',
    'E3 两条 CANCELLED 订单生成列都为 NULL 可共存',
    eRows.join('; ')
  )
  const eMyAct = await call('GET', '/api/student/activities', t203)
  check(eMyAct.status === 200 && eMyAct.body.length === 0, 'E4 只有取消订单没有票 → 我的活动 0 条', `count=${eMyAct.body.length}`)

  // ---------- F 主办方活动管理列表筛选 ----------
  console.log('\n== F 主办方活动管理列表筛选 ==')
  const enc = encodeURIComponent
  const fKw = await call('GET', `/api/organizer/activities?keyword=${enc('Day12')}`, organizer)
  const fKwApp = await call('GET', `/api/organizer/activities?status=APPROVED&keyword=${enc('Day12')}`, organizer)
  const fKwDraft = await call('GET', `/api/organizer/activities?status=DRAFT&keyword=${enc('Day12')}`, organizer)
  const fNone = await call('GET', `/api/organizer/activities?keyword=${enc('不存在的活动xyz')}`, organizer)
  const fOrg2 = await call('GET', `/api/organizer/activities?keyword=${enc('Day12')}`, organizer2)
  const allOrg = await call('GET', '/api/organizer/activities', organizer)
  const ownCount = Number(mysql(`SELECT COUNT(*) FROM campuspass.activity WHERE organizer_id=2`))
  check(
    fKw.status === 200 && fKw.body.length === 2 && fKw.body.every((x) => x.title.startsWith('Day12')) &&
      fKwApp.body.length === 2 && fKwDraft.body.length === 0 && fNone.body.length === 0 && fOrg2.body.length === 0,
    'F1 关键字/状态筛选：Day12=2、APPROVED=2、DRAFT=0、无匹配=0、organizer2=0',
    `kw=${fKw.body.length} app=${fKwApp.body.length} draft=${fKwDraft.body.length} none=${fNone.body.length} org2=${fOrg2.body.length}`
  )
  check(
    allOrg.status === 200 && Array.isArray(allOrg.body) && allOrg.body.length === ownCount && allOrg.body.some((x) => x.title === 'Day12 我的订单测试'),
    'F2 默认列表（无参）仍是全部自己的活动数组',
    `len=${allOrg.body.length} db=${ownCount}`
  )

  console.log('\n== 最终状态 ==')
  console.log(
    mysql(
      `SELECT CONCAT('order#',id,' act=',activity_id,' user=',user_id,' ',status,' active=',COALESCE(active_user_activity,'NULL')) FROM campuspass.orders WHERE activity_id IN (${actOrder},${actTime}) ORDER BY id`
    ).split('\n').join('\n')
  )
  console.log(
    mysql(
      `SELECT CONCAT('ticket#',id,' order=',order_id,' user=',user_id,' ',status,' active=',COALESCE(active_ticket_user,'NULL')) FROM campuspass.ticket WHERE activity_id IN (${actOrder},${actTime}) ORDER BY id`
    ).split('\n').join('\n')
  )
  for (const [label, tt] of [['ttOrder', ttOrder], ['ttTime', ttTime]]) {
    console.log(`[final] ${label} remaining=${mysql(`SELECT remaining FROM campuspass.ticket_type WHERE id=${tt}`)} redis=${redis(`--raw get campuspass:stock:tt:${tt}`)}`)
  }
  console.log(`[result] ${failed === 0 ? 'ALL PASS' : failed + ' FAILED'}`)
  process.exit(failed === 0 ? 0 : 1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
