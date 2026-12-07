// lib/orders/leadStats.ts ni haqiqiy ma'lumotda tekshirish (FAQAT O'QIYDI). Node 24+ (.ts ni o'zi o'qiydi).
//   node scripts/leadtime/check-leadstats.mjs [from=YYYY-MM-DD] [to=YYYY-MM-DD] [19]
// Raqamlar m0-quality.mjs dagi "TUZATILGAN vaqt" qatori bilan bir xil chiqishi kerak.
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { leadStats, parseDbTime, tashkentDay } from '../../lib/orders/leadStats.ts'
const require = createRequire('D:/EduSystem/printflow/package.json')
const { createClient } = require('@supabase/supabase-js')
const env = Object.fromEntries(fs.readFileSync('D:/EduSystem/printflow/.env.local', 'utf8').split(/\r?\n/).filter((l) => /^[A-Z0-9_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]))
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY)
const arg = (k) => process.argv.find((a) => a.startsWith(k + '='))?.slice(k.length + 1)
const from = arg('from'), to = arg('to'), endHour = process.argv.includes('19') ? 19 : 18

async function all(table, cols, order) {
  const out = []
  for (let i = 0; ; i += 1000) { const { data, error } = await db.from(table).select(cols).order(order).range(i, i + 999); if (error) throw new Error(error.message); out.push(...data); if (data.length < 1000) break }
  return out
}
let orders = await all('orders', 'id, order_number, order_name, created_at, deadline, deadline_time, stage, status', 'created_at')
orders = orders.filter((o) => { const d = tashkentDay(parseDbTime(o.created_at)); return (!from || d >= from) && (!to || d <= to) })
const history = await all('order_stage_history', 'order_id, stage, changed_at', 'changed_at')
const trackEvents = (await all('activity_log', 'order_id, action, track, created_at', 'created_at')).filter((a) => a.track === 'pechat')
const r = leadStats(orders, history, { calendar: { startHour: 9, endHour, restDays: [0] }, trackEvents })
const d = (x) => `n=${x.n} ${x.p50} / ${x.p75} / ${x.p90} (max ${x.max})`
console.log(`Oraliq: ${from || '…'} — ${to || '…'} | ish soati 9–${endHour}`)
console.log('Sonlar:', JSON.stringify(r.counts))
console.log('Tayyorgacha:', d(r.toReady), '| vaqtida', `${r.onTime.onTime}/${r.onTime.due} = ${r.onTime.pct}%`, '| kechikish', d(r.late))
console.log('Orqaga qaytmaganlar:', d(r.noRework.toReady), `${r.noRework.onTime.onTime}/${r.noRework.onTime.due} = ${r.noRework.onTime.pct}%`, '| qaytganlar:', d(r.reworkOnly.toReady), `${r.reworkOnly.onTime.onTime}/${r.reworkOnly.onTime.due} = ${r.reworkOnly.onTime.pct}%`)
for (const s of r.segments) console.log('  ', s.key.padEnd(11), d(s))
console.log('Bosmaga kirgan soat:', r.printCutoff.map((c) => `${c.key} ${c.sameDay}/${c.total}`).join(' | '))
console.log('Kunlar:', r.days.map((p) => `${p.key.slice(5)} yaratilgan ${p.created}, tayyor ${p.ready}, vaqtida ${p.onTime}/${p.due} (${p.pct}%), median ${p.p50}`).join('\n        '))
console.log('Haftalar:', r.weeks.map((p) => `${p.key} ${p.created}/${p.ready} ${p.pct}% median ${p.p50} kech.median ${p.lateP50}`).join(' | '))
console.log('Eng kechikkanlar:'); for (const l of r.topLate) console.log('  ', l.orderNumber, l.client.slice(0, 16).padEnd(16), (l.name || '').slice(0, 30).padEnd(30), 'kech', l.lateHours, '| ketgan', l.tookHours ?? 'ochiq', l.rework ? '| orqaga qaytgan' : '')
