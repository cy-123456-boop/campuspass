// Day 6 抢票并发 / 重复报名实测脚本
// 用法：
//   node scripts/day6_grab.js flood <ticketTypeId> [userCount=30]
//   node scripts/day6_grab.js dup   <ticketTypeId>
// 前置：后端 127.0.0.1:8081 已启动；scripts/day6_fixture.sql 已导入（stu01..stu30，密码 123456）

const BASE = process.env.BASE || 'http://127.0.0.1:8081'

async function login(username, password = '123456') {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(`login ${username} failed: ${res.status} ${JSON.stringify(body)}`)
  }
  return body.token
}

async function grab(token, ticketTypeId) {
  const res = await fetch(`${BASE}/api/student/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ ticketTypeId: Number(ticketTypeId) }),
  })
  const body = await res.json().catch(() => ({}))
  return { status: res.status, message: body.message || '' }
}

async function findTicketType(adminToken, ticketTypeId) {
  const res = await fetch(`${BASE}/api/admin/activities?status=APPROVED`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  })
  const list = await res.json()
  for (const a of list) {
    const t = (a.ticketTypes || []).find((x) => x.id === Number(ticketTypeId))
    if (t) return { activityId: a.id, title: a.title, ...t }
  }
  throw new Error(`ticketType ${ticketTypeId} not found in APPROVED activities`)
}

async function currentTicketType(ticketTypeId) {
  return findTicketType(await login('admin'), ticketTypeId)
}

function summarize(results) {
  const map = new Map()
  for (const r of results) {
    const key = `${r.status} ${r.message || 'OK'}`
    map.set(key, (map.get(key) || 0) + 1)
  }
  return [...map.entries()].map(([k, v]) => `${k} × ${v}`).join('; ')
}

async function flood(ticketTypeId, userCount) {
  const before = await currentTicketType(ticketTypeId)
  console.log(`[before] ticketType=${before.id} stock=${before.stock} remaining=${before.remaining}`)

  const tokens = await Promise.all(
    Array.from({ length: userCount }, (_, i) => login(`stu${String(i + 1).padStart(2, '0')}`)),
  )
  const t0 = Date.now()
  const results = await Promise.all(tokens.map((tk) => grab(tk, ticketTypeId)))
  const cost = Date.now() - t0
  const success = results.filter((r) => r.status === 201).length

  const after = await currentTicketType(ticketTypeId)
  console.log(`[flood]  users=${userCount} success(201)=${success} 耗时=${cost}ms`)
  console.log(`[result] ${summarize(results)}`)
  console.log(`[after]  remaining=${after.remaining} (stock=${after.stock})`)
  const oversold = success - before.remaining
  console.log(`[verdict] 可售 ${before.remaining}，成功 ${success}，超卖 ${Math.max(oversold, 0)}`)
}

async function dup(ticketTypeId) {
  const before = await currentTicketType(ticketTypeId)
  const token = await login('stu01')
  const first = await grab(token, ticketTypeId)
  const mid = await currentTicketType(ticketTypeId)
  const second = await grab(token, ticketTypeId)
  const after = await currentTicketType(ticketTypeId)
  console.log(`[before] remaining=${before.remaining}`)
  console.log(`[1st]    stu01 -> ${first.status} ${first.message || 'OK'}; remaining=${mid.remaining}`)
  console.log(`[2nd]    stu01 -> ${second.status} ${second.message || 'OK'}; remaining=${after.remaining}`)
}

async function main() {
  const [, , mode, ticketTypeIdArg, userCountArg] = process.argv
  const ticketTypeId = Number(ticketTypeIdArg)
  if (!['flood', 'dup'].includes(mode) || !ticketTypeId) {
    console.error('usage: node scripts/day6_grab.js flood <ticketTypeId> [userCount] | dup <ticketTypeId>')
    process.exit(1)
  }
  if (mode === 'flood') {
    await flood(ticketTypeId, Number(userCountArg || 30))
  } else {
    await dup(ticketTypeId)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
