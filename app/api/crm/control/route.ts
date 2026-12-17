import { supervisorAccess } from '@/lib/crm/team'
import { selectAll } from '@/lib/supabase/fetchAll'
import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { canUseLeads, leadEvent, seesAllLeads } from '@/lib/crm/leads'
import { leadObligations, obligationState } from '@/lib/crm/obligations'
import { loadControlLeads, loadPenaltySettings } from '@/lib/crm/control'
import { insertStaffNotifications } from '@/lib/crm/staffTelegram'

export const dynamic = 'force-dynamic'

/**
 * CRM nazorati, 4-bosqiç (docs/REJA-CRM-nazorat.md): oy hisoboti va jarimalar.
 *   GET ?month=YYYY-MM → { rows (menejer bo'yiça), penalties, me }. Admin — hamma, menejer — faqat özi.
 *   POST { action: 'cancel', id, reason } — admin jarimani sabab bilan bekor qiladi;
 *        { action: 'restore', id } — admin bekor qilinganini qaytaradi;
 *        { action: 'appeal', id, text } — menejer öz jarimasiga e'tiroz yozadi (adminlarga bildirişnoma).
 */

const MONTH_RE = /^\d{4}-\d{2}$/
const tashkentMonth = () => new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 7)
function monthRange(m: string) {
  const [y, mo] = m.split('-').map(Number)
  const next = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`
  // Toshkent oyi chegaralari (UTC+5)
  return { fromDay: `${m}-01`, toDay: `${next}-01`, fromIso: new Date(`${m}-01T00:00:00+05:00`).toISOString(), toIso: new Date(`${next}-01T00:00:00+05:00`).toISOString() }
}
const median = (xs: number[]) => {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  const i = Math.floor(s.length / 2)
  return s.length % 2 ? s[i] : Math.round((s[i - 1] + s[i]) / 2)
}

export async function GET(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor || !canUseLeads(actor)) return NextResponse.json({ error: "Ruxsat yöq" }, { status: 403 })
  // Call center rahbari hamma menejerlarni ko'radi (Analitika, 2026-12-12); jarimani bekor qilish — faqat admin (POST)
  const all = seesAllLeads(actor) || Boolean((await supervisorAccess(actor))?.supervisor)
  const me = actor.employeeId
  const month = req.nextUrl.searchParams.get('month') || tashkentMonth()
  if (!MONTH_RE.test(month)) return NextResponse.json({ error: 'Oy notöğri' }, { status: 400 })
  const r = monthRange(month)
  const db = serviceClient()

  let pq = db.from('crm_penalties').select('id, lead_id, employee_id, kind, label, lead_title, due, day, day_no, amount, test, status, cancel_reason, cancelled_at, appeal, created_at, employee:employees!employee_id(full_name), canceller:employees!cancelled_by(full_name)')
    .gte('day', r.fromDay).lt('day', r.toDay).order('day', { ascending: false }).order('created_at', { ascending: false }).limit(1000)
  const rq = selectAll<any>((a, b) => {
    const q = db.from('crm_reminders').select('recipient_id, level').gte('created_at', r.fromIso).lt('created_at', r.toIso)
    return (all ? q : q.eq('recipient_id', me!)).order('id').range(a, b)
  })
  // Nazorat — asosiy CRM menejerlari; UV lidlari (2026-12-07) bu hisobotga kirmaydi
  const lq = selectAll<any>((a, b) => {
    const q = db.from('leads').select('assigned_to, created_at, first_contact_at').neq('line', 'uv').gte('created_at', r.fromIso).lt('created_at', r.toIso)
    return (all ? q : q.eq('assigned_to', me!)).order('id').range(a, b)
  })
  if (!all) pq = pq.eq('employee_id', me!)
  const [{ data: pens, error: pe }, { data: rems }, { data: monthLeads }, { data: staff }, leads, penSettings] = await Promise.all([
    pq, rq, lq,
    db.from('employees').select('id, full_name, role').eq('role', 'manager').eq('is_active', true).order('full_name'),
    loadControlLeads(),
    loadPenaltySettings(),
  ])
  if (pe) return NextResponse.json({ error: pe.message }, { status: 500 })

  type Row = { employee_id: string; name: string; open: number; overdue: number; reminders: number; escalations: number; violations: number; amount: number; test_amount: number; cancelled: number; leads: number; reply_median_min: number | null }
  const rows = new Map<string, Row>()
  const row = (id: string, name?: string) => {
    let x = rows.get(id)
    if (!x) { x = { employee_id: id, name: name || '—', open: 0, overdue: 0, reminders: 0, escalations: 0, violations: 0, amount: 0, test_amount: 0, cancelled: 0, leads: 0, reply_median_min: null }; rows.set(id, x) }
    if (name && x.name === '—') x.name = name
    return x
  }
  for (const s of (staff || []) as { id: string; full_name: string }[]) if (all || s.id === me) row(s.id, s.full_name)

  // Hozir oçiq majburiyatlar (faqat joriy oy körilganda ma'noli — baribir körsatiladi, "hozir" deb)
  const now = Date.now()
  for (const l of leads) {
    if (!l.assigned_to || (!all && l.assigned_to !== me)) continue
    const x = row(l.assigned_to, l.assignee?.full_name)
    for (const o of leadObligations(l as any, now)) {
      x.open++
      if (obligationState(o, now) === 'overdue') x.overdue++
    }
  }
  for (const rm of (rems || []) as { recipient_id: string | null; level: number }[]) {
    if (!rm.recipient_id) continue
    const x = row(rm.recipient_id)
    if (rm.level === 2) x.escalations++; else x.reminders++
  }
  for (const p of (pens || []) as any[]) {
    const x = row(p.employee_id, p.employee?.full_name)
    if (p.status === 'cancelled') { x.cancelled++; continue }
    x.violations++
    if (p.test) x.test_amount += Number(p.amount) || 0; else x.amount += Number(p.amount) || 0
  }
  // Javob tezligi: lid tuşgandan birinçi natijagaça (daqiqa, mediana) — şu oyda tuşgan lidlar
  const waits = new Map<string, number[]>()
  for (const l of (monthLeads || []) as { assigned_to: string | null; created_at: string; first_contact_at: string | null }[]) {
    if (!l.assigned_to) continue
    row(l.assigned_to).leads++
    if (!l.first_contact_at) continue
    const m = Math.max(0, Math.round((new Date(l.first_contact_at).getTime() - new Date(l.created_at).getTime()) / 60_000))
    waits.set(l.assigned_to, [...(waits.get(l.assigned_to) || []), m])
  }
  waits.forEach((xs, id) => { row(id).reply_median_min = median(xs) })

  return NextResponse.json({
    month, me: { id: me, all }, penaltiesOn: penSettings.enabled,
    rows: Array.from(rows.values()).sort((a, b) => b.overdue - a.overdue || b.violations - a.violations || a.name.localeCompare(b.name)),
    penalties: pens || [],
  })
}

export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor || !canUseLeads(actor)) return NextResponse.json({ error: 'Ruxsat yöq' }, { status: 403 })
  const body = await req.json().catch(() => null)
  const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
  const id = Number(body?.id)
  if (!Number.isInteger(id) || id <= 0) return bad('id notöğri')
  const db = serviceClient()
  const { data: p } = await db.from('crm_penalties').select('id, lead_id, employee_id, label, lead_title, day, amount, test, status').eq('id', id).maybeSingle()
  if (!p) return bad('Jarima topilmadi', 404)
  const now = new Date().toISOString()
  const fmtDay = (d: string) => d.split('-').reverse().join('.')

  if (body.action === 'cancel' || body.action === 'restore') {
    if (!seesAllLeads(actor)) return bad('Faqat admin', 403)
    if (body.action === 'cancel') {
      const reason = String(body.reason ?? '').trim().slice(0, 500)
      if (!reason) return bad('Sababni yozing')
      if (p.status === 'cancelled') return bad('Allaqaçon bekor qilingan', 409)
      const { error } = await db.from('crm_penalties').update({ status: 'cancelled', cancel_reason: reason, cancelled_by: actor.employeeId, cancelled_at: now }).eq('id', id)
      if (error) return bad(error.message, 500)
      if (p.lead_id) await leadEvent({ leadId: p.lead_id, actorId: actor.employeeId, type: 'penalty_cancel', note: `${p.label} (${fmtDay(p.day)}) — ${reason}`, details: { penalty: id } })
      await insertStaffNotifications([{
        recipient_id: p.employee_id, order_id: null, kind: 'lead', track: p.lead_id ? `lead:${p.lead_id}` : 'lead', urgency: 'success',
        title: `Jarima bekor qilindi: ${p.label}`, body: `${p.lead_title || ''} · ${fmtDay(p.day)}\n${reason}`,
      }])
    } else {
      if (p.status !== 'cancelled') return bad('Jarima faol', 409)
      const { error } = await db.from('crm_penalties').update({ status: 'active', cancel_reason: null, cancelled_by: null, cancelled_at: null }).eq('id', id)
      if (error) return bad(error.message, 500)
    }
    return NextResponse.json({ ok: true })
  }

  if (body.action === 'appeal') {
    if (p.employee_id !== actor.employeeId) return bad("Faqat öz jarimangizga e'tiroz yoza olasiz", 403)
    const text = String(body.text ?? '').trim().slice(0, 1000)
    if (!text) return bad("E'tiroz matnini yozing")
    const { error } = await db.from('crm_penalties').update({ appeal: text }).eq('id', id)
    if (error) return bad(error.message, 500)
    const { data: admins } = await db.from('employees').select('id').eq('role', 'admin').eq('is_active', true)
    const { data: emp } = await db.from('employees').select('full_name').eq('id', actor.employeeId!).maybeSingle()
    if (admins?.length) {
      await insertStaffNotifications((admins as { id: string }[]).map((a) => ({
        recipient_id: a.id, order_id: null, kind: 'lead', track: p.lead_id ? `lead:${p.lead_id}` : 'lead', urgency: 'urgent',
        title: `E'tiroz — ${(emp as { full_name?: string } | null)?.full_name || 'menejer'}: ${p.label}`,
        body: `${p.lead_title || ''} · ${fmtDay(p.day)}\n${text}`,
      })))
    }
    return NextResponse.json({ ok: true })
  }
  return bad('Notöğri amal')
}
