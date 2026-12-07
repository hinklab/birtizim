// M0 — ma'lumot sifati (HOLAT.md 6.2). FAQAT O'QIYDI: bazaga hech narsa yozmaydi.
// Ishga tushirish:  node scripts/leadtime/m0-quality.mjs [--asof=2026-11-27T20:45:00+05:00]
//   --asof — shu vaqtgacha bo'lgan holat (27.11 tahlili raqamlarini qayta chiqarish uchun).
// Tekshiradi: (a) tahlildan chiqariladigan buyurtmalar, (b) "Bosilmoqda" (track_start) ishlatilishi,
// (c) order_stage_history ↔ orders.stage ↔ activity_log mosligi, (d) chiqarishlar asosiy raqamlarni qanchaga o'zgartiradi.
import fs from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire('D:/EduSystem/printflow/package.json')
const { createClient } = require('@supabase/supabase-js')
const env = Object.fromEntries(fs.readFileSync('D:/EduSystem/printflow/.env.local', 'utf8').split(/\r?\n/).filter((l) => /^[A-Z0-9_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]))
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY)

const asofArg = process.argv.find((a) => a.startsWith('--asof='))
const ASOF = asofArg ? Date.parse(asofArg.slice(7)) : Date.now()
const TZ = 5 * 3600e3 // Toshkent
/** Vaqt zonasiz qiymat (orders.created_at — `timestamp`, UTC) — UTC deb o'qiladi. `Date.parse` uni MAHALLIY vaqt deb o'qiydi. */
const ts = (s) => (s == null ? null : Date.parse(/([zZ]|[+-]\d\d:?\d\d)$/.test(s) ? s : s + 'Z'))
const tash = (t) => new Date(t + TZ).toISOString().slice(0, 16).replace('T', ' ')
const tashDay = (t) => new Date(t + TZ).toISOString().slice(0, 10)
/** Ikki vaqt orasidagi ISH soatlari (Du–Sha, 9 dan `we` gacha, Toshkent; yakshanba dam) */
function workHours(a, b, we = 18) {
  if (!(b > a)) return 0
  let t = a, h = 0
  while (t < b) {
    const d = new Date(t + TZ)
    const dayStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - TZ
    const s = dayStart + 9 * 3600e3, e = dayStart + we * 3600e3
    if (d.getUTCDay() !== 0) { const from = Math.max(t, s), to = Math.min(b, e); if (to > from) h += (to - from) / 3600e3 }
    t = dayStart + 24 * 3600e3
  }
  return h
}
const q = (arr, p) => { if (!arr.length) return null; const s = [...arr].sort((x, y) => x - y); const i = (s.length - 1) * p; const lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo) }
const r1 = (n) => (n == null ? '—' : Math.round(n * 10) / 10)
const stats = (arr) => `n=${arr.length} median ${r1(q(arr, 0.5))} | p75 ${r1(q(arr, 0.75))} | p90 ${r1(q(arr, 0.9))} | max ${r1(q(arr, 1))}`
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—')
const H = (t) => console.log(`\n${'═'.repeat(4)} ${t} ${'═'.repeat(Math.max(4, 70 - t.length))}`)

async function all(table, cols, order) {
  const out = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(table).select(cols).order(order).range(from, from + 999)
    if (error) throw new Error(`${table}: ${error.message}`)
    out.push(...data)
    if (data.length < 1000) break
  }
  return out
}

const [ordersAll, histAll, actsAll, logsAll] = await Promise.all([
  all('orders', 'id, order_number, order_name, hashtags, created_at, deadline, deadline_time, stage, status, quantity, total_amount, intake_type, is_urgent, tracks_started, client:clients(client_code, company_name, first_name), order_items(name, quantity, spec)', 'created_at'),
  all('order_stage_history', 'order_id, stage, changed_at, changed_by', 'changed_at'),
  all('activity_log', 'created_at, actor_name, actor_role, action, order_id, order_number, track, from_stage, to_stage, details', 'created_at'),
  all('work_logs', 'order_id, track, employee_id, created_at, voided_at', 'created_at'),
])
const orders = ordersAll.filter((o) => ts(o.created_at) <= ASOF)
const hist = histAll.filter((h) => ts(h.changed_at) <= ASOF)
const acts = actsAll.filter((a) => ts(a.created_at) <= ASOF)
const logs = logsAll.filter((l) => ts(l.created_at) <= ASOF)
console.log(`Holat: ${tash(ASOF)} (Toshkent)${asofArg ? ' — --asof' : ''} | orders ${orders.length} | stage_history ${hist.length} | activity_log ${acts.length} | work_logs ${logs.length}`)

const IDX = { reception: 0, design: 1, design_ready: 2, print: 3, cutting: 4, ready: 5, delivered: 6, cancelled: 9 }
const SHORT = { reception: 'Q', design: 'D', design_ready: 'TY', print: 'B', cutting: 'K', ready: 'T', delivered: 'A', cancelled: 'X' }
const byOrder = {}
for (const h of hist) (byOrder[h.order_id] ||= []).push({ stage: h.stage, t: ts(h.changed_at), by: h.changed_by })
const TEST_RE = /(^|[^\p{L}])(test|sinov|proba|demo|tekshiruv|тест|проба)([^\p{L}]|$)/iu

const rows = orders.map((o) => {
  const hs = byOrder[o.id] || []
  const c = ts(o.created_at)
  const cLocal = Date.parse(o.created_at) // 27.11 skriptidagi o'qish (vaqt zonasi xatosi bilan) — solishtirish uchun
  const spec = o.order_items?.[0]?.spec || {}
  const first = (st) => hs.find((h) => h.stage === st)?.t ?? null
  const last = (st) => [...hs].reverse().find((h) => h.stage === st)?.t ?? null
  let due = null
  if (o.deadline) due = Date.parse(`${String(o.deadline).slice(0, 10)}T${(o.deadline_time || '18:00').slice(0, 5)}:00+05:00`)
  // Bosqich ketma-ketligi: orqaga qaytish yoki takror
  let back = false
  for (let i = 1; i < hs.length; i++) if (IDX[hs[i].stage] <= IDX[hs[i - 1].stage]) back = true
  const names = [o.order_name, ...(o.hashtags || []), o.client?.client_code, o.client?.company_name, o.client?.first_name, ...(o.order_items || []).map((i) => i.name)].filter(Boolean).join(' | ')
  // "Oxirgi marta Tayyorga kirgan" — orqaga qaytarilgan buyurtmalarda birinchi Tayyor xato bosilgan bo'lishi mumkin
  const readyFinal = (() => { let t = null; for (let i = 0; i < hs.length; i++) { if (hs[i].stage === 'ready' && (i === 0 || hs[i - 1].stage !== 'ready')) t = hs[i].t } return t })()
  const stillReadyOrLater = ['ready', 'delivered'].includes(hs.at(-1)?.stage)
  const flags = {
    test: TEST_RE.test(names),
    day23: tashDay(c) === '2026-11-23',
    cancelled: o.stage === 'cancelled' || o.status === 'cancelled',
    everCancelled: hs.some((h) => h.stage === 'cancelled'),
    rework: back,
    directPrint: hs[0]?.stage === 'print',
    noHistory: hs.length === 0,
    histMismatch: hs.length > 0 && hs.at(-1).stage !== o.stage,
    firstRowLate: hs.length > 0 && Math.abs(hs[0].t - c) > 60e3,
    oddAuthor: hs.some((h) => !/@|^web:|^local:/.test(String(h.by))),
    noDeadline: !o.deadline,
    noDeadlineTime: Boolean(o.deadline) && !o.deadline_time,
    freeSample: spec.freeSample === true,
    zeroPrice: !(Number(o.total_amount) > 0),
    urgent: o.is_urgent === true,
  }
  return {
    id: o.id, no: o.order_number, name: (o.order_name || '').slice(0, 38), client: o.client?.client_code || o.client?.company_name || '—',
    stage: o.stage, c, cLocal, due, hs, flags, names,
    seq: hs.map((h) => SHORT[h.stage] || h.stage).join('→'),
    tDesign: first('design_ready'), tPrint: first('print'), tCut: first('cutting'), tReady: first('ready'), tDel: last('delivered'),
    tReadyFinal: stillReadyOrLater ? readyFinal : null,
    qty: Number(o.quantity) || 1, pages: Number(spec.pages) || null, cover: spec.coverSource || '?', hard: spec.coverType === 'hard',
  }
})
const byId = Object.fromEntries(rows.map((r) => [r.id, r]))

// ───────────────────────────────────────── vaqt zonasi tekshiruvi
H('0. Vaqt zonasi: orders.created_at')
{
  const d = rows.filter((r) => r.hs.length && !r.flags.firstRowLate).map((r) => (r.hs[0].t - r.c) / 1000)
  const dl = rows.filter((r) => r.hs.length).map((r) => (r.hs[0].t - r.cLocal) / 3600e3)
  console.log(' namuna: created_at =', orders[0]?.created_at, '| tarixning 1-qatori =', histAll.find((h) => h.order_id === orders[0]?.id)?.changed_at)
  console.log(` created_at UTC deb o'qilsa — tarixning 1-qatoridan farq (soniya): median ${r1(q(d, 0.5))}, max ${r1(q(d, 1))} (n=${d.length})`)
  console.log(` Date.parse(created_at) (shu kompyuterda mahalliy vaqt, UTC${-new Date().getTimezoneOffset() / 60 >= 0 ? '+' : ''}${-new Date().getTimezoneOffset() / 60}) — farq (soat): median ${r1(q(dl, 0.5))}`)
  console.log(' → 27.11 skriptlari (leadtime.mjs) yaratilish vaqtini shuncha soat ERTA o\'qigan: "Qabul → Dizayn TY" va jami vaqt ortiqcha chiqqan.')
}

// ───────────────────────────────────────── (a) chiqariladiganlar
H('a. Tahlildan chiqariladiganlar (nomzodlar)')
const LABEL = {
  test: 'sinov nomzodi (nomida test/sinov/proba/demo)', day23: '23.11 da yaratilgan (ishga tushirish kuni)', cancelled: 'bekor qilingan',
  everCancelled: 'tarixida bekor qilingan', rework: 'orqaga qaytgan / bosqichi takrorlangan', directPrint: "to'g'ridan-to'g'ri bosmada yaratilgan",
  noHistory: 'tarix yozuvi yo\'q', histMismatch: 'tarixning oxirgi bosqichi ≠ joriy bosqich', firstRowLate: 'tarixning 1-qatori yaratilishdan >1 daq farq qiladi',
  oddAuthor: 'tarixda qo\'lda/skript yozuvi (changed_by)', noDeadline: 'muddat yo\'q', noDeadlineTime: 'muddat soati yo\'q (18:00 deb olinadi)',
  freeSample: 'bepul namuna', zeroPrice: 'narxi 0', urgent: 'shoshilinch belgisi',
}
for (const [k, label] of Object.entries(LABEL)) {
  const list = rows.filter((r) => r.flags[k])
  console.log(`\n • ${label}: ${list.length} ta${list.length ? ` (Tayyorga yetgani ${list.filter((r) => r.tReady).length})` : ''}`)
  if (['day23', 'noDeadlineTime', 'zeroPrice', 'freeSample'].includes(k)) { console.log('   ', list.map((r) => r.no.replace('ORD-', '')).join(' ')); continue }
  for (const r of list.slice(0, 40)) console.log(`    ${r.no} ${r.stage.padEnd(9)} ${r.client.slice(0, 18).padEnd(18)} ${r.name.padEnd(38)} ${r.seq}${k === 'oddAuthor' ? '  [' + [...new Set(r.hs.map((h) => h.by).filter((b) => !/@|^web:|^local:/.test(String(b))))].join(', ') + ']' : ''}`)
}
console.log('\n Bosqich ketma-ketliklari (Q qabul, D dizayn TB, TY dizayn tayyor, B bosma, K bosmadan keyingi, T tayyor, A arxiv, X bekor):')
{ const m = {}; for (const r of rows) m[r.seq] = (m[r.seq] || 0) + 1; for (const [s, n] of Object.entries(m).sort((a, b) => b[1] - a[1])) console.log(`    ${String(n).padStart(3)} × ${s || '(tarix yo\'q)'}`) }

// ───────────────────────────────────────── (b) "Bosilmoqda"
H('b. "Bosilmoqda" (track_start) ishlatilishi — activity_log')
{
  const starts = acts.filter((a) => a.action === 'track_start'), dones = acts.filter((a) => a.action === 'track_done')
  const cur = orders.flatMap((o) => Object.keys(o.tracks_started || {}).map((t) => `${o.order_number}/${t}`))
  console.log(` track_start ${starts.length} | track_done ${dones.length} | hozir orders.tracks_started da turgan belgilar: ${cur.length}${cur.length ? ' (' + cur.join(', ') + ')' : ''}`)
  console.log(' (belgi ish "Bajarildi" bo\'lganda o\'chiriladi — shuning uchun orders.tracks_started bo\'yicha o\'lchash noto\'g\'ri; to\'g\'risi — activity_log)')
  const tr = {}
  for (const a of starts) (tr[a.track] ||= { s: 0, d: 0 }).s++
  for (const a of dones) (tr[a.track] ||= { s: 0, d: 0 }).d++
  console.log(' Trek bo\'yicha (boshlandi / bajarildi):', Object.entries(tr).map(([t, v]) => `${t} ${v.s}/${v.d}`).join(' | '))
  // Juftlash: har "Bajarildi" oldidan shu buyurtma+trekdagi oxirgi "boshlandi"
  const sBy = {}
  for (const a of starts) (sBy[a.order_id + '|' + a.track] ||= []).push(ts(a.created_at))
  const pair = {}, cov = {}
  for (const a of dones) {
    const c = (cov[a.track] ||= { with: 0, all: 0 }); c.all++
    const t = ts(a.created_at)
    const s = (sBy[a.order_id + '|' + a.track] || []).filter((x) => x <= t).at(-1)
    if (s == null) continue
    c.with++
    ;(pair[a.track] ||= []).push({ min: (t - s) / 60000, wh: workHours(s, t, 19), order: a.order_id, s, t })
  }
  console.log(' "Bajarildi" oldidan "boshlandi" bor ulushi:', Object.entries(cov).filter(([, v]) => v.with).map(([t, v]) => `${t} ${v.with}/${v.all} (${pct(v.with, v.all)})`).join(' | ') || 'yo\'q')
  for (const [t, v] of Object.entries(pair)) {
    console.log(`  ${t.padEnd(8)} boshlandi → bajarildi, daqiqa (kalendar): ${stats(v.map((x) => x.min))}`)
    console.log(`  ${''.padEnd(8)} shu, ish soati (9–19): ${stats(v.map((x) => x.wh))}`)
  }
  // Navbat kutishi: Bosmaga kirish → birinchi "boshlandi" (pechat)
  const wait = [], work = []
  for (const r of rows) {
    if (!r.tPrint) continue
    const s = (sBy[r.id + '|pechat'] || []).find((x) => x >= r.tPrint)
    if (s == null) continue
    wait.push(workHours(r.tPrint, s, 19))
    const d = dones.find((a) => a.order_id === r.id && a.track === 'pechat' && ts(a.created_at) >= s)
    if (d) work.push(workHours(s, ts(d.created_at), 19))
  }
  console.log(` Bosma PDF: bosmaga kirdi → fayl olindi (navbat), ish soati 9–19: ${stats(wait)}`)
  console.log(`            fayl olindi → Bajarildi (ish), ish soati 9–19:        ${stats(work)}`)
  const by = {}; for (const a of starts) by[a.actor_name || '?'] = (by[a.actor_name || '?'] || 0) + 1
  console.log(' Kim bosgan:', Object.entries(by).sort((a, b) => b[1] - a[1]).map(([n, c]) => `${n} ${c}`).join(' | '))
  const dy = {}
  for (const a of starts) (dy[tashDay(ts(a.created_at))] ||= { s: 0, d: 0 }).s++
  for (const a of dones) if (a.track === 'pechat' || a.track === 'muqova') (dy[tashDay(ts(a.created_at))] ||= { s: 0, d: 0 }).d++
  console.log(' Kun bo\'yicha (boshlandi / bosma treklari bajarildi):', Object.entries(dy).sort().map(([d, v]) => `${d.slice(5)} ${v.s}/${v.d}`).join(' | '))
}

// ───────────────────────────────────────── (c) tarix mosligi
H('c. order_stage_history ↔ orders.stage ↔ activity_log')
{
  console.log(` Tarixsiz buyurtmalar: ${rows.filter((r) => r.flags.noHistory).length} | oxirgi bosqich ≠ orders.stage: ${rows.filter((r) => r.flags.histMismatch).length} | ketma-ket bir xil bosqich: ${rows.filter((r) => r.hs.some((h, i) => i && h.stage === r.hs[i - 1].stage)).length}`)
  // activity_log: bosqich o'zgargan yozuvlar (to_stage bor) ↔ tarix qatori (shu buyurtma, shu bosqich, ±3 daqiqa)
  const moves = acts.filter((a) => a.to_stage && a.order_id && byId[a.order_id] && a.action !== 'order_create')
  const used = new Set()
  const noHist = []
  for (const a of moves) {
    const t = ts(a.created_at)
    const hs = byId[a.order_id].hs
    // "Bajarildi" bitta so'rovda print→cutting→… emas, bitta o'tish; issue → design_ready
    const i = hs.findIndex((h, j) => !used.has(a.order_id + ':' + j) && h.stage === a.to_stage && Math.abs(h.t - t) < 180e3)
    if (i < 0) noHist.push(a); else used.add(a.order_id + ':' + i)
  }
  let noAct = []
  for (const r of rows) r.hs.forEach((h, j) => { if (j > 0 && !used.has(r.id + ':' + j)) noAct.push({ r, h }) })
  // Tarix (activity_log) 23.11 da yoqilgan; undan oldingi o'tishlar bo'lmasligi mumkin
  const actStart = ts(acts[0]?.created_at)
  noAct = noAct.filter((x) => x.h.t >= actStart)
  console.log(` activity_log dagi bosqich o'zgarishlari: ${moves.length} | tarixda mos qatori YO'Q: ${noHist.length}`)
  for (const a of noHist.slice(0, 25)) console.log(`    ${tash(ts(a.created_at))} ${a.order_number} ${a.action} ${a.from_stage || '?'}→${a.to_stage} (${a.actor_name || '?'})  tarix: ${byId[a.order_id].seq}`)
  console.log(` Tarix qatorlari (yaratishdan tashqari): ${rows.reduce((n, r) => n + Math.max(0, r.hs.length - 1), 0)} | activity_log da mos yozuvi YO'Q: ${noAct.length}`)
  for (const x of noAct.slice(0, 25)) console.log(`    ${tash(x.h.t)} ${x.r.no} →${x.h.stage} (${x.h.by})  tarix: ${x.r.seq}`)
  // Bekor qilingan/o'chirilgan: activity_log da buyurtma id si yo'q yozuvlar
  const orphan = acts.filter((a) => a.to_stage && !a.order_id)
  const del = acts.filter((a) => a.action === 'order_delete')
  console.log(` Buyurtmasi o'chirilgan bosqich yozuvlari (order_id bo'sh): ${orphan.length} | order_delete: ${del.length}${del.length ? ' (' + del.map((a) => a.order_number).join(', ') + ')' : ''}`)
  // work_logs ↔ bosqich: Tayyorga yetgan, lekin bosma ishi (pechat) "Bajarildi" yozuvi yo'q buyurtmalar
  const doneBy = {}; for (const a of acts) if (a.action === 'track_done' && a.order_id) (doneBy[a.order_id] ||= new Set()).add(a.track)
  const skipped = rows.filter((r) => r.tReady && !(doneBy[r.id]?.has('pechat')))
  console.log(` Tayyorga yetgan, lekin "Bosma PDF bajarildi" yozuvi yo'q (qo'lda surilgan): ${skipped.length}${skipped.length ? ' — ' + skipped.map((r) => r.no.replace('ORD-', '')).join(' ') : ''}`)
  const noPrintRow = rows.filter((r) => r.tReady && !r.tPrint)
  console.log(` Tayyorga yetgan, lekin tarixida "print" yo'q: ${noPrintRow.length}${noPrintRow.length ? ' — ' + noPrintRow.map((r) => r.no).join(' ') : ''}`)
}

// ───────────────────────────────────────── (d) raqamlar
H('d. Asosiy raqamlar: chiqarishlar bilan va ularsiz')
function report(label, list, { we = 18, start = 'c', end = 'tReady' } = {}) {
  const done = list.filter((r) => r[end])
  const hrs = done.map((r) => workHours(r[start], r[end], we))
  const withDue = done.filter((r) => r.due)
  const onTime = withDue.filter((r) => r[end] <= r.due)
  const late = withDue.filter((r) => r[end] > r.due).map((r) => workHours(r.due, r[end], we))
  console.log(` ${label.padEnd(46)} n=${String(done.length).padStart(2)} | median ${String(r1(q(hrs, 0.5))).padStart(4)} p75 ${String(r1(q(hrs, 0.75))).padStart(4)} p90 ${String(r1(q(hrs, 0.9))).padStart(4)} | vaqtida ${onTime.length}/${withDue.length} = ${pct(onTime.length, withDue.length)} | kechikish median ${r1(q(late, 0.5))} p90 ${r1(q(late, 0.9))}`)
}
const base = rows.filter((r) => !r.flags.cancelled)
console.log(' Ish soati yaratilishdan birinchi Tayyorgacha; vaqtida = Tayyor ≤ muddat (soati yo\'q bo\'lsa 18:00)')
report('27.11 usuli (vaqt zonasi xatosi bilan), 9–18', base, { start: 'cLocal' })
report('TUZATILGAN vaqt, 9–18', base)
report('TUZATILGAN vaqt, 9–19', base, { we: 19 })
console.log(' — quyidagilar: tuzatilgan vaqt, 9–18 —')
report('− 23.11 da yaratilganlar', base.filter((r) => !r.flags.day23))
report('− orqaga qaytganlar', base.filter((r) => !r.flags.rework))
report('− tarixida bekor qilinganlar', base.filter((r) => !r.flags.everCancelled))
report('− to\'g\'ridan-to\'g\'ri bosma', base.filter((r) => !r.flags.directPrint))
report('− bepul namuna / narxi 0', base.filter((r) => !r.flags.freeSample && !r.flags.zeroPrice))
report('− sinov nomzodlari', base.filter((r) => !r.flags.test))
const clean = base.filter((r) => !r.flags.day23 && !r.flags.rework && !r.flags.everCancelled && !r.flags.test && !r.flags.histMismatch && !r.flags.noHistory)
report('TOZA (23.11, orqaga, bekor, sinov chiqarilgan)', clean)
report('TOZA, 9–19', clean, { we: 19 })
report('Orqaga qaytganlar: oxirgi Tayyorgacha', base.filter((r) => r.flags.rework), { end: 'tReadyFinal' })
report('Hammasi: oxirgi Tayyorgacha', base, { end: 'tReadyFinal' })

console.log('\n Bosqichlar (ish soati 9–18, birinchi kirish bo\'yicha): 27.11 usuli → tuzatilgan → toza')
const seg = (name, a, b, a0 = a) => {
  const f = (list, x) => list.filter((r) => r[x] && r[b] && r[b] >= r[x]).map((r) => workHours(r[x], r[b]))
  const s = (v) => `${r1(q(v, 0.5))} / ${r1(q(v, 0.75))} / ${r1(q(v, 0.9))} (n=${v.length})`
  console.log(`  ${name.padEnd(26)} ${s(f(base, a0)).padEnd(26)} → ${s(f(base, a)).padEnd(26)} → ${s(f(clean, a))}`)
}
seg('Qabul → Dizayn TY', 'c', 'tDesign', 'cLocal')
seg('Dizayn TY → Bosma', 'tDesign', 'tPrint')
seg('Bosma → keyingi', 'tPrint', 'tCut')
seg('keyingi → Tayyor', 'tCut', 'tReady')
seg('Qabul → Bosma', 'c', 'tPrint', 'cLocal')

console.log('\n Guruhlar, toza ro\'yxat (median ish soati 9–18 / n):')
const grp = (label, f) => { const g = {}; for (const r of clean.filter((x) => x.tReady)) (g[f(r)] ||= []).push(workHours(r.c, r.tReady)); console.log(`  ${label.padEnd(13)} ${Object.entries(g).map(([k, v]) => `${k}: ${r1(q(v, 0.5))} (n=${v.length})`).join(' | ')}`) }
grp('Muqova fayli', (r) => r.cover)
grp('Muqova turi', (r) => (r.hard ? 'qattiq' : 'yumshoq'))
grp('Nusxa', (r) => (r.qty <= 5 ? '1-5' : r.qty <= 30 ? '6-30' : r.qty <= 100 ? '31-100' : '100+'))
grp('Yaratilgan', (r) => { const h = new Date(r.c + TZ).getUTCHours(); return h < 12 ? '12 gacha' : h < 15 ? '12-15' : '15 dan keyin' })
{
  // Bosmaga kirgan soat → shu kuni bosmadan chiqdimi (vaqt zonasiga bog'liq emas — tarix timestamptz)
  const g = {}
  for (const r of clean) { if (!r.tPrint || !r.tCut) continue; const h = new Date(r.tPrint + TZ).getUTCHours(); const k = h < 12 ? '12 gacha' : h < 15 ? '12–15' : '15 dan keyin'; (g[k] ||= [0, 0])[tashDay(r.tPrint) === tashDay(r.tCut) ? 0 : 1]++ }
  console.log('  Bosmaga kirgan soat → [shu kuni chiqdi, keyin]:', Object.entries(g).map(([k, v]) => `${k}: ${v[0]}/${v[0] + v[1]}`).join(' | '))
  const cr = {}; for (const r of base) { const h = new Date(r.c + TZ).getUTCHours(); cr[h] = (cr[h] || 0) + 1 }
  console.log('  Yaratilgan soat (Toshkent):', Object.entries(cr).map(([h, n]) => `${h}:${n}`).join(' '))
}
