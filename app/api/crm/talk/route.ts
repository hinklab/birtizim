import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, serviceClient, UUID_RE } from '@/lib/storage/access'
import { syncCompanyFeatures } from '@/lib/company/configServer'
import { employeesOffOn } from '@/lib/crm/control'
import {
  addDays, callsActive, dayNotes, isWorkDay, loadCrmTeam, supervisorAccess, talkMinutes, TALK_OTHER, TALK_REASONS, todayTashkent,
} from '@/lib/crm/team'

export const dynamic = 'force-dynamic'

// Kunlik gaplashish (lib/crm/team.ts):
//   GET                         → o'zim: bugun necha daqiqa, maqsad, yozilmagan sabablar (oxirgi 7 kun)
//   GET ?month=YYYY-MM&ids=a,b  → admin/rahbar: xodimlar kunlari va sabablari
//   POST { day, reason, note }  → o'zim: «bugun bajara olmadim» sababi (bugun yoki oxirgi 7 kun)

const MONTH_RE = /^\d{4}-\d{2}$/
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

export async function GET(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor?.employeeId) return NextResponse.json({ error: 'Kiring' }, { status: 401 })
  await syncCompanyFeatures()
  const team = await loadCrmTeam()
  const month = req.nextUrl.searchParams.get('month')
  try {
    if (month) {
      if (!MONTH_RE.test(month)) return NextResponse.json({ error: 'Oy notöğri' }, { status: 400 })
      if (!(await supervisorAccess(actor))) return NextResponse.json({ error: 'Ruxsat yöq' }, { status: 403 })
      const ids = (req.nextUrl.searchParams.get('ids') || '').split(',').filter((x) => UUID_RE.test(x)).slice(0, 30)
      const from = `${month}-01`
      const to = addDays(`${nextMonth(month)}-01`, -1)
      const [mins, notes] = await Promise.all([talkMinutes(ids, from, to), dayNotes(ids, from, to)])
      const days: Record<string, Record<string, number>> = {}
      mins.forEach((m, emp) => { days[emp] = Object.fromEntries(m) })
      return NextResponse.json({ target: team.talk_min, days, notes: notes || [], ready: notes !== null })
    }

    const me = actor.employeeId
    const today = todayTashkent()
    const from = addDays(today, -7)
    const [active, mins, notes] = await Promise.all([callsActive(), talkMinutes([me], from, today), dayNotes([me], from, today)])
    const mine = mins.get(me) || new Map<string, number>()
    const noted = new Map((notes || []).map((n) => [n.day, n]))
    // Yozilmagan sabablar: ish kuni, maqsaddan kam, ishda bo'lgan kun. Moi zvonki ishlamasa — hech narsa so'ralmaydi
    const pending: { day: string; min: number }[] = []
    if (active && notes !== null && team.talk_min > 0) {
      for (let i = 1; i <= 7; i++) {
        const d = addDays(today, -i)
        if (!isWorkDay(d) || noted.has(d) || (mine.get(d) || 0) >= team.talk_min) continue
        if ((await employeesOffOn(d)).has(me)) continue
        pending.push({ day: d, min: mine.get(d) || 0 })
      }
    }
    return NextResponse.json({
      active, ready: notes !== null, target: team.talk_min, reasons: TALK_REASONS, other: TALK_OTHER,
      today: { day: today, work: isWorkDay(today), min: mine.get(today) || 0, note: noted.get(today) || null },
      pending,
    })
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || String(e) }, { status: 500 })
  }
}

function nextMonth(m: string) {
  const [y, mo] = m.split('-').map(Number)
  return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`
}

export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor?.employeeId) return NextResponse.json({ error: 'Kiring' }, { status: 401 })
  const body = await req.json().catch(() => null)
  const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
  const day = String(body?.day || '')
  const today = todayTashkent()
  if (!DAY_RE.test(day) || day > today || day < addDays(today, -7)) return bad('Kun notöğri')
  const reason = String(body?.reason || '').trim().slice(0, 120)
  const note = String(body?.note ?? '').trim().slice(0, 1000) || null
  if (!reason) return bad('Sababni tanlang')
  if (reason === TALK_OTHER && !note) return bad('Sababni yozing')
  await syncCompanyFeatures()
  const team = await loadCrmTeam()
  const mins = await talkMinutes([actor.employeeId], day, day)
  const { error } = await serviceClient().from('crm_day_notes').upsert({
    employee_id: actor.employeeId, day, kind: 'talk', reason, note,
    talk_min: mins.get(actor.employeeId)?.get(day) || 0, target_min: team.talk_min, updated_at: new Date().toISOString(),
  }, { onConflict: 'company_id,employee_id,day,kind' })
  if (error) return bad(error.code === '42P01' || /does not exist|schema cache/i.test(error.message) ? 'Sabablar jadvali hali qöyilmagan' : error.message, 500)
  return NextResponse.json({ ok: true })
}
