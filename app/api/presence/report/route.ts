import { NextResponse, type NextRequest } from 'next/server'
import { selectAll } from '@/lib/supabase/fetchAll'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { getCrmWork } from '@/lib/crm/workConfig'
import { supervisorAccess } from '@/lib/crm/team'

export const dynamic = 'force-dynamic'

// Onlayn vaqt hisoboti: admin va call center rahbari (faqat operatorlari) — egasi, 14.12.
// GET ?date=YYYY-MM-DD            — kun: har xodim uchun vaqt chizig'i (faol / harakatsiz / boshqa oynada) va jamlar
// GET ?date=YYYY-MM-DD&days=7     — hafta (date — birinchi kun): har kun bo'yicha jamlar
// Bir nechta varaq — birlashtiriladi (bir paytda eng yaxshi holat olinadi, vaqt ikki marta sanalmaydi).
// Call center: Moi zvonki qo'ng'iroqlari vaqti faol hisoblanadi (gaplashayotganda kompyuterga tegmasligi mumkin).

const TZ = 5 * 3600_000 // Toshkent, yozgi vaqt yo'q
const DAY = 86_400_000
const RANK = { away: 1, idle: 2, active: 3 } as const
type State = keyof typeof RANK
type Seg = { s: State; a: number; b: number }

const dayStart = (ymd: string) => Date.parse(`${ymd}T00:00:00Z`) - TZ
const ymdOf = (ms: number) => new Date(ms + TZ).toISOString().slice(0, 10)

/** Oraliqlarni birlashtiradi: har lahzada eng yuqori holat; [from, to) ga kesiladi */
function merge(list: Seg[], from: number, to: number): Seg[] {
  const pts = new Set<number>([from, to])
  for (const x of list) { if (x.b > from && x.a < to) { pts.add(Math.max(from, x.a)); pts.add(Math.min(to, x.b)) } }
  const P = Array.from(pts).sort((a, b) => a - b)
  const out: Seg[] = []
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1]
    if (b <= a) continue
    let best: State | null = null
    for (const x of list) if (x.a <= a && x.b >= b && (!best || RANK[x.s] > RANK[best])) best = x.s
    if (!best) continue
    const last = out[out.length - 1]
    if (last && last.s === best && last.b === a) last.b = b
    else out.push({ s: best, a, b })
  }
  return out
}

const sumIn = (segs: Seg[], s: State, from: number, to: number) =>
  segs.reduce((n, x) => n + (x.s === s ? Math.max(0, Math.min(to, x.b) - Math.max(from, x.a)) : 0), 0)

export async function GET(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  // Admin — hamma xodim; call center rahbari — faqat operatorlar (menejer va call center, Rahbar paneli bilan bir xil), o'zisiz
  const access = await supervisorAccess(actor)
  if (!access) return NextResponse.json({ error: 'Faqat admin va call center rahbari uçun' }, { status: 403 })

  const sp = req.nextUrl.searchParams
  const today = ymdOf(Date.now())
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.get('date') || '') ? sp.get('date')! : today
  const days = sp.get('days') === '7' ? 7 : 1
  const from = dayStart(date)
  const to = from + days * DAY
  const db = serviceClient()

  const [work, emps, spans, calls] = await Promise.all([
    getCrmWork(),
    db.from('employees').select('id, full_name, role, position:employee_positions(name)').eq('is_active', true),
    selectAll<any>((a, b) => db.from('presence_spans').select('employee_id, state, started_at, ended_at').lt('started_at', new Date(to).toISOString()).gt('ended_at', new Date(from).toISOString()).order('id').range(a, b)),
    selectAll<any>((a, b) => db.from('calls').select('employee_id, started_at, ended_at, duration').not('employee_id', 'is', null).gte('started_at', new Date(from - DAY).toISOString()).lt('started_at', new Date(to).toISOString()).order('id').range(a, b)),
  ])
  if (spans.error) {
    const missing = /presence_spans|schema cache/.test(spans.error.message)
    return NextResponse.json({ error: missing ? 'Baza hali yangilanmagan (onlayn vaqt jadvali yöq)' : spans.error.message }, { status: missing ? 409 : 500 })
  }

  const byEmp = new Map<string, Seg[]>()
  const push = (id: string, s: Seg) => { const l = byEmp.get(id) || []; l.push(s); byEmp.set(id, l) }
  for (const x of (spans.data || []) as any[]) push(x.employee_id, { s: x.state, a: Date.parse(x.started_at), b: Date.parse(x.ended_at) })
  const callMs = new Map<string, number>()
  for (const c of (calls.error ? [] : calls.data || []) as any[]) {
    const a = Date.parse(c.started_at)
    const b = c.ended_at ? Date.parse(c.ended_at) : a + (Number(c.duration) || 0) * 1000
    if (b - a < 1000) continue
    push(c.employee_id, { s: 'active', a, b })
    callMs.set(c.employee_id, (callMs.get(c.employee_id) || 0) + Math.max(0, Math.min(to, b) - Math.max(from, a)))
  }

  // Ish vaqti oynasi har kun uchun (dam olish kuni — null)
  const windows = Array.from({ length: days }, (_, i) => {
    const d0 = from + i * DAY
    const wd = new Date(d0 + TZ).getUTCDay()
    return { date: ymdOf(d0), d0, work: work.days.includes(wd) ? { a: d0 + work.startHour * 3600_000, b: d0 + work.endHour * 3600_000 } : null }
  })

  const now = Date.now()
  const people = ((emps.data || []) as any[])
    .filter((e) => e.role !== 'admin' && (access.admin || (['manager', 'callcenter'].includes(e.role) && e.id !== actor.employeeId)))
    .map((e) => {
      const segs = merge(byEmp.get(e.id) || [], from, Math.min(to, Math.max(from, now)))
      const perDay = windows.map((w) => {
        const daySegs = segs.filter((x) => x.b > w.d0 && x.a < w.d0 + DAY)
        const first = daySegs.find((x) => x.s === 'active')?.a ?? null
        const last = daySegs.length ? daySegs[daySegs.length - 1].b : null
        const wa = w.work?.a ?? 0, wb = Math.min(w.work?.b ?? 0, Math.max(wa, now))
        const workMs = w.work ? Math.max(0, wb - wa) : 0
        const active = w.work ? sumIn(daySegs, 'active', wa, wb) : 0
        return {
          date: w.date,
          workMs,
          active, idle: w.work ? sumIn(daySegs, 'idle', wa, wb) : 0, away: w.work ? sumIn(daySegs, 'away', wa, wb) : 0,
          // Ish vaqtidan tashqari faol vaqt alohida
          activeAll: sumIn(daySegs, 'active', w.d0, w.d0 + DAY),
          first, last,
          lateMin: w.work && first != null && first > w.work.a ? Math.round((Math.min(first, w.work.b) - w.work.a) / 60_000) : null,
        }
      })
      const lastSeg = segs[segs.length - 1]
      return {
        id: e.id, name: e.full_name, role: e.role, position: e.position?.name || null,
        segments: days === 1 ? segs : undefined,
        days: perDay,
        callMs: callMs.get(e.id) || 0,
        lastSeen: lastSeg ? lastSeg.b : null,
        lastState: lastSeg ? lastSeg.s : null,
      }
    })
    // Hech yozuvi yo'q xodimlar oxirida (seh xodimlari saytga kirmasligi mumkin)
    .sort((a, b) => (b.days.reduce((n, d) => n + d.activeAll, 0) > 0 ? 1 : 0) - (a.days.reduce((n, d) => n + d.activeAll, 0) > 0 ? 1 : 0) || a.name.localeCompare(b.name))

  return NextResponse.json({ date, days, from, to, now, work, windows: windows.map((w) => ({ date: w.date, work: w.work })), people })
}
