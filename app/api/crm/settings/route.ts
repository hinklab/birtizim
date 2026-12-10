import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, serviceClient, UUID_RE } from '@/lib/storage/access'
import { seesAllLeads } from '@/lib/crm/leads'
import { loadPenaltySettings, normalizePenaltySettings } from '@/lib/crm/control'
import { getCrmWork } from '@/lib/crm/workConfig'
import { normalizeCrmWork } from '@/lib/crm/obligations'

export const dynamic = 'force-dynamic'

// Sozlamalar → CRM nazorati (faqat admin): ish vaqti, jarima sozlamalari (sinov rejimi, summalar, çegaralar) va xodim ishda emas kunlari.
//   GET  → { work, penalties, daysOff, managers }
//   POST { action: 'save_work', value: { days, startHour, endHour } } | { action: 'save_penalties', value } | { action: 'add_day_off', employeeId, from, to, note } | { action: 'delete_day_off', id }

async function admin() {
  const actor = await getFileActor()
  return actor && seesAllLeads(actor) ? actor : null
}
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export async function GET() {
  if (!(await admin())) return NextResponse.json({ error: 'Faqat admin' }, { status: 403 })
  const db = serviceClient()
  const since = new Date(Date.now() + 5 * 3600_000 - 30 * 86_400_000).toISOString().slice(0, 10)
  const [work, penalties, { data: daysOff, error }, { data: managers }] = await Promise.all([
    getCrmWork(),
    loadPenaltySettings(),
    db.from('employee_days_off').select('id, employee_id, from_date, to_date, note, employee:employees!employee_id(full_name)')
      .gte('to_date', since).order('from_date', { ascending: false }).limit(100),
    db.from('employees').select('id, full_name, role').in('role', ['manager', 'admin']).eq('is_active', true).order('full_name'),
  ])
  return NextResponse.json({ work, penalties, daysOff: daysOff || [], daysOffError: error?.message ?? null, managers: managers || [] })
}

export async function POST(req: NextRequest) {
  const actor = await admin()
  if (!actor) return NextResponse.json({ error: 'Faqat admin' }, { status: 403 })
  const body = await req.json().catch(() => null)
  const db = serviceClient()
  const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })

  if (body?.action === 'save_work') {
    const v = (body.value && typeof body.value === 'object' ? body.value : {}) as Record<string, unknown>
    const days = Array.isArray(v.days) ? v.days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : []
    const start = Number(v.startHour), end = Number(v.endHour)
    if (!days.length) return bad('Kamida bitta ish kunini tanlang')
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 24 || end - start < 1) return bad('Ish boşlaniş va tugaş soatini tekşiring')
    const value = normalizeCrmWork({ days, startHour: start, endHour: end })
    const { error } = await db.from('crm_settings').upsert({ key: 'crm_work', value, updated_at: new Date().toISOString(), updated_by: actor.employeeId })
    if (error) return bad(error.message, 500)
    return NextResponse.json({ ok: true, work: value })
  }
  if (body?.action === 'save_penalties') {
    const value = normalizePenaltySettings(body.value)
    const { error } = await db.from('crm_settings').upsert({ key: 'penalties', value, updated_at: new Date().toISOString(), updated_by: actor.employeeId })
    if (error) return bad(error.message, 500)
    return NextResponse.json({ ok: true, penalties: value })
  }
  if (body?.action === 'add_day_off') {
    const employeeId = String(body.employeeId || '')
    const from = String(body.from || ''), to = String(body.to || body.from || '')
    if (!UUID_RE.test(employeeId)) return bad('Xodimni tanlang')
    if (!DATE_RE.test(from) || !DATE_RE.test(to)) return bad('Sanalarni tanlang')
    if (to < from) return bad('Tugaş sanasi boşlanişidan oldin')
    const { error } = await db.from('employee_days_off').insert({
      employee_id: employeeId, from_date: from, to_date: to, note: String(body.note ?? '').trim().slice(0, 200) || null, created_by: actor.employeeId,
    })
    if (error) return bad(error.message, 500)
    return NextResponse.json({ ok: true })
  }
  if (body?.action === 'delete_day_off') {
    const id = Number(body.id)
    if (!Number.isInteger(id) || id <= 0) return bad('id notöğri')
    const { error } = await db.from('employee_days_off').delete().eq('id', id)
    if (error) return bad(error.message, 500)
    return NextResponse.json({ ok: true })
  }
  return bad('Notöğri amal')
}
