// ⚠ XATOLI (2026-11-28, HOLAT.md 6.2 "M0 natijasi"): orders.created_at vaqt zonasiz (UTC), bu yerda Date.parse uni mahalliy
// vaqt deb o'qiydi — Toshkentda "yaratilishdan" sanalgan barcha raqamlar 5 soat ortiqcha. lead2.mjs / lead3.mjs ham shunga tayanadi.
// O'rniga: m0-quality.mjs va check-leadstats.mjs (lib/orders/leadStats.ts).
// Faqat o'qiydi: buyurtma yaratilishidan Tayyor/Arxivgacha vaqt, bosqichlar bo'yicha, muddat bilan solishtirish.
// Ish vaqti: Toshkent, Du–Sha 09:00–18:00 (9 soat). Yakshanba dam.
import fs from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire('D:/EduSystem/printflow/package.json')
const { createClient } = require('@supabase/supabase-js')
const env = Object.fromEntries(fs.readFileSync('D:/EduSystem/printflow/.env.local', 'utf8').split(/\r?\n/).filter((l) => /^[A-Z0-9_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]))
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY)

const TZ = 5 * 3600e3
const WS = 9, WE = 18 // ish soatlari
// Ikki vaqt orasidagi ISH soatlari (Du–Sha 9–18, Toshkent)
function workHours(a, b) {
  if (!(b > a)) return 0
  let t = a, h = 0
  while (t < b) {
    const d = new Date(t + TZ)
    const day = d.getUTCDay()
    const dayStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - TZ
    const s = dayStart + WS * 3600e3, e = dayStart + WE * 3600e3
    if (day !== 0) { const from = Math.max(t, s), to = Math.min(b, e); if (to > from) h += (to - from) / 3600e3 }
    t = dayStart + 24 * 3600e3
  }
  return h
}
const q = (arr, p) => { if (!arr.length) return null; const s = [...arr].sort((x, y) => x - y); const i = (s.length - 1) * p; const lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo) }
const r1 = (n) => (n == null ? '—' : Math.round(n * 10) / 10)
const stats = (arr) => `n=${arr.length} median ${r1(q(arr, 0.5))} | p75 ${r1(q(arr, 0.75))} | p90 ${r1(q(arr, 0.9))} | max ${r1(q(arr, 1))}`

const { data: orders } = await db.from('orders').select('id, order_number, created_at, deadline, deadline_time, stage, status, quantity, intake_type, postpress_expected, order_items(quantity, spec)').neq('status', 'cancelled').neq('stage', 'cancelled')
const ids = orders.map((o) => o.id)
const hist = []
for (let i = 0; i < ids.length; i += 100) {
  const { data } = await db.from('order_stage_history').select('order_id, stage, changed_at').in('order_id', ids.slice(i, i + 100)).order('changed_at')
  hist.push(...data)
}
const byOrder = {}
for (const h of hist) (byOrder[h.order_id] ||= []).push(h)

const rows = []
for (const o of orders) {
  const hs = byOrder[o.id] || []
  const first = (st) => { const x = hs.find((h) => h.stage === st); return x ? Date.parse(x.changed_at) : null }
  const last = (st) => { const x = [...hs].reverse().find((h) => h.stage === st); return x ? Date.parse(x.changed_at) : null }
  const c = Date.parse(o.created_at)
  const spec = o.order_items?.[0]?.spec || {}
  const pages = Number(spec.pages) || null
  const qty = Number(o.quantity) || Number(o.order_items?.[0]?.quantity) || 1
  // Muddat: sana + vaqt (yo'q bo'lsa 18:00) Toshkent
  let due = null
  if (o.deadline) { const d = String(o.deadline).slice(0, 10); const tm = o.deadline_time || '18:00'; due = Date.parse(`${d}T${tm.slice(0, 5)}:00+05:00`) }
  const tDesign = first('design_ready'), tPrint = first('print'), tCut = first('cutting'), tReady = first('ready'), tDel = last('delivered')
  rows.push({
    no: o.order_number, stage: o.stage, c, due, tDesign, tPrint, tCut, tReady, tDel, pages, qty,
    binding: spec.binding, cover: spec.coverSource, hard: spec.coverType === 'hard', printer: spec.printer, ready: o.intake_type,
    givenH: due ? workHours(c, due) : null, givenDays: due ? (due - c) / 864e5 : null,
  })
}

console.log('Buyurtmalar (bekor qilinmagan):', rows.length, '| bosqichlar:', Object.entries(rows.reduce((m, r) => (m[r.stage] = (m[r.stage] || 0) + 1, m), {})).map(([k, v]) => `${k} ${v}`).join(', '))
const done = rows.filter((r) => r.tReady)
console.log('Tayyorga yetgan:', done.length, '| arxivga (topshirilgan):', rows.filter((r) => r.tDel).length)
console.log('\n== Yaratilishdan TAYYORgacha')
console.log(' ish soati :', stats(done.map((r) => workHours(r.c, r.tReady))))
console.log(' kalendar kun:', stats(done.map((r) => (r.tReady - r.c) / 864e5)))
console.log('== Tayyordan ARXIVgacha (mijoz olib ketguncha), kalendar kun:', stats(rows.filter((r) => r.tReady && r.tDel).map((r) => (r.tDel - r.tReady) / 864e5)))
console.log('\n== Bosqichlar (ish soati)')
const seg = (name, a, b) => console.log(' ', name.padEnd(28), stats(rows.filter((r) => r[a] && r[b] && r[b] >= r[a]).map((r) => workHours(r[a], r[b]))))
seg('Qabul → Dizayn TY (dizayn)', 'c', 'tDesign')
seg('Dizayn TY → Bosma (kutish)', 'tDesign', 'tPrint')
seg('Bosma → Bosmadan keyingi', 'tPrint', 'tCut')
seg('Bosmadan keyingi → Tayyor', 'tCut', 'tReady')
seg('Qabul → Bosma (jami)', 'c', 'tPrint')

console.log('\n== Muddat bilan solishtirish (tayyorga yetganlar)')
const withDue = done.filter((r) => r.due)
const lateH = withDue.map((r) => workHours(r.due, r.tReady) - workHours(r.tReady, r.due)) // musbat — kech
const late = withDue.filter((r) => r.tReady > r.due)
console.log(' muddatli:', withDue.length, '| kech qolgan:', late.length, `(${Math.round(late.length / Math.max(1, withDue.length) * 100)}%)`)
console.log(' kechikish (ish soati, faqat kechlar):', stats(late.map((r) => workHours(r.due, r.tReady))))
console.log(' zaxira (ish soati, vaqtida bo\'lganlar):', stats(withDue.filter((r) => r.tReady <= r.due).map((r) => workHours(r.tReady, r.due))))
console.log(' menejer bergan muddat (yaratilishdan, ish soati):', stats(rows.filter((r) => r.givenH != null).map((r) => r.givenH)))
console.log(' menejer bergan muddat (kalendar kun):', stats(rows.filter((r) => r.givenDays != null).map((r) => r.givenDays)))

console.log('\n== Guruhlar: yaratilishdan tayyorgacha (ish soati, median / n)')
const grp = (label, f) => { const g = {}; for (const r of done) { const k = f(r); (g[k] ||= []).push(workHours(r.c, r.tReady)) } console.log(' ', label.padEnd(14), Object.entries(g).map(([k, v]) => `${k}: ${r1(q(v, 0.5))}h (n=${v.length})`).join(' | ')) }
grp('Muqova fayli', (r) => r.cover || '?')
grp('Muqova turi', (r) => (r.hard ? 'qattiq' : 'yumshoq'))
grp('Yig\'ish', (r) => r.binding || '?')
grp('Printer', (r) => r.printer || '?')
grp('Fayl tayyor', (r) => r.ready || '?')
grp('Nusxa', (r) => (r.qty <= 5 ? '1-5' : r.qty <= 30 ? '6-30' : r.qty <= 100 ? '31-100' : '100+'))
grp('Bet', (r) => (!r.pages ? '?' : r.pages <= 100 ? '≤100' : r.pages <= 250 ? '101-250' : '250+'))

// Hozirgi algoritm (capacity.ts) taxmini bilan solishtirish
const capPath = 'file:///D:/EduSystem/printflow/lib/utils/capacity.ts'
console.log('\n== Kech qolganlar ro\'yxati (eng ko\'pi 15)')
for (const r of late.sort((a, b) => workHours(b.due, b.tReady) - workHours(a.due, a.tReady)).slice(0, 15)) console.log('  ', r.no, `${r.qty} nusxa × ${r.pages || '?'} bet`, r.binding || '', r.cover || '', '| berilgan', r1(r.givenH), 'ish soati | ketgan', r1(workHours(r.c, r.tReady)), '| kech', r1(workHours(r.due, r.tReady)))
// Ochiq (hali tayyor emas) buyurtmalar: hozircha qancha o'tgan
const open = rows.filter((r) => !r.tReady)
console.log('\n== Hali tayyor emas:', open.length, '| yaratilganidan beri (ish soati):', stats(open.map((r) => workHours(r.c, Date.now()))), '| muddati o\'tganlar:', open.filter((r) => r.due && r.due < Date.now()).length)
fs.writeFileSync(new URL('./leadtime_rows.json', import.meta.url), JSON.stringify(rows.map((r) => ({ ...r, hoursToReady: r.tReady ? workHours(r.c, r.tReady) : null })), null, 1))
