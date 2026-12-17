import { NextResponse, type NextRequest } from 'next/server'
import { selectAll } from '@/lib/supabase/fetchAll'
import { getFileActor, serviceClient, UUID_RE } from '@/lib/storage/access'
import { seesAllLeads, leadEvent } from '@/lib/crm/leads'
import { insertStaffNotifications } from '@/lib/crm/staffTelegram'
import { syncCompanyFeatures } from '@/lib/company/configServer'
import { computeKpi, lostReasonsByMonth, type KpiPeriod } from '@/lib/crm/kpi'
import { currentMonth, salesAnalytics } from '@/lib/crm/salesAnalytics'
import { employeesOffOn, loadControlLeads } from '@/lib/crm/control'
import { leadObligations, obligationState } from '@/lib/crm/obligations'
import {
  dayNotes, dayStartIso, isWorkDay, loadCrmTeam, normalizeCrmTeam, supervisorAccess, talkMinutes, todayTashkent,
} from '@/lib/crm/team'

export const dynamic = 'force-dynamic'

// Call center rahbari paneli (/leads/rahbar, docs/REJA-cc-rahbar-paneli.md, 1-bosqich). Admin va rahbar (crm_settings 'crm_team').
//   GET  → hozirgi holat (kutayotgan yangi lidlar, kechikkanlar), bugungi natija, operatorlar, oy voronkasi
//   POST { action: 'reassign', from, to }            — operatorning ochiq lidlarini boshqasiga o'tkazish
//   POST { action: 'day_off', employeeId, off }      — operator bugun yo'q / ishda (taqsimot va muddatlar shunga qaraydi)
//   POST { action: 'save_team', supervisors, talk_min } — faqat admin: rahbar(lar) va kunlik gaplashish maqsadi

const OPEN = ['new', 'no_answer', 'thinking', 'in_progress']
const WAIT_LIMIT_MIN = 15

export async function GET(req: NextRequest) {
  const actor = await getFileActor()
  const access = await supervisorAccess(actor)
  if (!actor || !access) return NextResponse.json({ error: 'Ruxsat yöq' }, { status: 403 })
  // ?kpi=today|week|month — operator KPI'lari, bekor sabablari, oylik reja (og'irroq; panel 5 daqiqada bir so'raydi)
  const kpi = req.nextUrl.searchParams.get('kpi')
  if (kpi) {
    if (!['today', 'week', 'month'].includes(kpi)) return NextResponse.json({ error: 'Davr notöğri' }, { status: 400 })
    try {
      await syncCompanyFeatures()
      const team = await loadCrmTeam()
      const [res, reasons, sales] = await Promise.all([computeKpi(kpi as KpiPeriod, team.kpi), lostReasonsByMonth(), salesAnalytics(currentMonth())])
      // Oylik reja: hozirgi sur'at bilan oy oxiriga prognoz (ish kunlari bo'yicha)
      const today = todayTashkent()
      const passed = sales.workDays.filter((d) => d <= today).length
      const plan = {
        plan: sales.plan, fact: sales.fact, workDays: sales.workDays.length, passed,
        forecast: passed ? Math.round((sales.fact / passed) * sales.workDays.length) : 0,
        rows: sales.managers.filter((m) => m.kind !== 'none').map((m) => ({ id: m.id, name: m.name, members: m.members, plan: m.plan, fact: m.fact, test: m.kind === 'test' })),
      }
      return NextResponse.json({ ...res, targets: team.kpi, reasons, plan })
    } catch (e: any) {
      console.error('supervisor kpi:', e?.message || e)
      return NextResponse.json({ error: e?.message || String(e) }, { status: 500 })
    }
  }
  const db = serviceClient()
  const now = Date.now()
  const today = todayTashkent()
  const dayStart = dayStartIso(today)
  const monthStart = dayStartIso(`${today.slice(0, 7)}-01`)
  try {
    const [leads, team, off, { data: staff }, { data: monthLeads }, { data: events }, talk, notes] = await Promise.all([
      loadControlLeads(),
      loadCrmTeam(),
      employeesOffOn(today),
      db.from('employees').select('id, full_name, role, is_active').in('role', ['manager', 'callcenter']).eq('is_active', true).order('full_name'),
      selectAll<any>((a, b) => db.from('leads').select('id, stage, assigned_to, created_at, first_contact_at, archived_at').neq('line', 'uv').gte('created_at', monthStart).order('id').range(a, b)),
      selectAll<any>((a, b) => db.from('lead_events').select('lead_id, type, to_stage, actor_id, created_at').in('type', ['stage', 'won']).gte('created_at', dayStart).order('id').range(a, b)),
      talkMinutes(null, today, today),
      dayNotes(null, today, today),
    ])

    type Op = {
      id: string; name: string; off: boolean; supervisor: boolean; open: number; overdue: number
      today: { leads: number; contacted: number; progress: number; lost: number; won: number }
      replyMin: number | null; talkMin: number; talkNote: { reason: string; note: string | null } | null
    }
    const ops = new Map<string, Op>()
    const op = (id: string, name?: string | null) => {
      let x = ops.get(id)
      if (!x) {
        x = { id, name: name || '—', off: off.has(id), supervisor: team.supervisors.includes(id), open: 0, overdue: 0,
          today: { leads: 0, contacted: 0, progress: 0, lost: 0, won: 0 }, replyMin: null, talkMin: talk.get(id)?.get(today) || 0, talkNote: null }
        ops.set(id, x)
      }
      return x
    }
    for (const s of (staff || []) as { id: string; full_name: string }[]) op(s.id, s.full_name)

    // Hozirgi holat
    const waiting: { id: string; title: string; assignee: string | null; min: number; source: string | null }[] = []
    let overdue = 0
    let unassigned = 0
    for (const l of leads) {
      if (!OPEN.includes(l.stage)) continue
      if (!l.assigned_to) unassigned++
      const x = l.assigned_to ? op(l.assigned_to, l.assignee?.full_name) : null
      if (x) x.open++
      for (const o of leadObligations(l as any, now)) {
        if (obligationState(o, now) !== 'overdue') continue
        overdue++
        if (x) x.overdue++
      }
      if (l.stage === 'new') {
        waiting.push({
          id: l.id, title: l.phone || l.instagram || l.telegram || l.contact_raw || 'Lid', assignee: l.assignee?.full_name ?? null,
          min: Math.max(0, Math.round((now - new Date(l.created_at).getTime()) / 60_000)), source: null,
        })
      }
    }
    waiting.sort((a, b) => b.min - a.min)

    // Bugun
    const todayTotals = { leads: 0, contacted: 0, progress: 0, lost: 0, won: 0 }
    const replies = new Map<string, number[]>()
    const ml = (monthLeads || []) as { id: string; stage: string; assigned_to: string | null; created_at: string; first_contact_at: string | null }[]
    const ownerOf = new Map(ml.map((l) => [l.id, l.assigned_to]))
    for (const l of leads) if (!ownerOf.has(l.id)) ownerOf.set(l.id, l.assigned_to)
    for (const l of ml) {
      if (l.created_at >= dayStart) { todayTotals.leads++; if (l.assigned_to) op(l.assigned_to).today.leads++ }
      if (l.first_contact_at && l.first_contact_at >= dayStart) {
        todayTotals.contacted++
        if (l.assigned_to) {
          op(l.assigned_to).today.contacted++
          const m = Math.max(0, Math.round((new Date(l.first_contact_at).getTime() - new Date(l.created_at).getTime()) / 60_000))
          replies.set(l.assigned_to, [...(replies.get(l.assigned_to) || []), m])
        }
      }
    }
    const seen = new Set<string>()
    for (const e of (events || []) as { lead_id: string; type: string; to_stage: string | null; actor_id: string | null }[]) {
      const k = e.type === 'won' || e.to_stage === 'won' ? 'won' : e.to_stage === 'in_progress' ? 'progress' : e.to_stage === 'lost' ? 'lost' : null
      if (!k || seen.has(`${e.lead_id}:${k}`)) continue
      seen.add(`${e.lead_id}:${k}`)
      todayTotals[k]++
      const who = ownerOf.get(e.lead_id) ?? e.actor_id
      if (who && ops.has(who)) op(who).today[k]++
    }
    replies.forEach((xs, id) => { const s = xs.slice().sort((a, b) => a - b); op(id).replyMin = s[Math.floor((s.length - 1) / 2)] })
    for (const n of notes || []) if (ops.has(n.employee_id)) op(n.employee_id).talkNote = { reason: n.reason, note: n.note }

    // Oy voronkasi (shu oyda kelgan lidlar, hozirgi holati bo'yicha)
    const funnel = {
      leads: ml.length,
      contacted: ml.filter((l) => l.first_contact_at).length,
      thinking: ml.filter((l) => ['thinking', 'in_progress', 'won'].includes(l.stage)).length,
      progress: ml.filter((l) => ['in_progress', 'won'].includes(l.stage)).length,
      won: ml.filter((l) => l.stage === 'won').length,
      lost: ml.filter((l) => l.stage === 'lost').length,
    }

    return NextResponse.json({
      access, today, workDay: isWorkDay(today), talkTarget: team.talk_min, talkReady: notes !== null, team,
      live: { waiting: waiting.slice(0, 50), waitingCount: waiting.length, late: waiting.filter((w) => w.min > WAIT_LIMIT_MIN).length, limit: WAIT_LIMIT_MIN, overdue, unassigned },
      totals: todayTotals,
      // Rahbar lid olmaydi — ochiq lidi bo'lmasa operatorlar jadvalida ko'rinmaydi
      operators: Array.from(ops.values()).filter((o) => !(o.supervisor && o.open === 0))
        .sort((a, b) => Number(a.off) - Number(b.off) || b.open - a.open || a.name.localeCompare(b.name)),
      // Sozlamadagi «Call center rahbari» tanlovi uchun: barcha faol menejerlar
      staff: ((staff || []) as { id: string; full_name: string }[]).map((s) => ({ id: s.id, name: s.full_name })),
      funnel,
    })
  } catch (e: any) {
    console.error('supervisor:', e?.message || e)
    return NextResponse.json({ error: e?.message || String(e) }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  const access = await supervisorAccess(actor)
  if (!actor || !access) return NextResponse.json({ error: 'Ruxsat yöq' }, { status: 403 })
  const body = await req.json().catch(() => null)
  const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
  const db = serviceClient()
  const nowIso = new Date().toISOString()

  if (body?.action === 'save_team') {
    if (!seesAllLeads(actor)) return bad('Faqat admin', 403)
    const cur = await loadCrmTeam()
    const value = normalizeCrmTeam({ supervisors: body.supervisors, talk_min: body.talk_min, kpi: body.kpi, proposal: cur.proposal })
    const { error } = await db.from('crm_settings').upsert({ key: 'crm_team', value, updated_at: nowIso, updated_by: actor.employeeId })
    if (error) return bad(error.message, 500)
    return NextResponse.json({ ok: true, team: value })
  }

  // ── Maqsad taklifi: rahbar yozadi (kuchga kirmaydi), admin tasdiqlaydi yoki rad etadi
  if (body?.action === 'propose') {
    if (!access.supervisor) return bad('Taklifni call center rahbari yozadi', 403)
    const cur = await loadCrmTeam()
    const { data: emp } = await db.from('employees').select('full_name').eq('id', actor.employeeId).maybeSingle()
    const value = normalizeCrmTeam({
      ...cur,
      proposal: { kpi: body.kpi, talk_min: body.talk_min, note: String(body.note ?? '').trim() || null, by: actor.employeeId, by_name: (emp as any)?.full_name ?? null, at: nowIso },
    })
    const p = value.proposal
    if (!p) return bad('Taklif notöğri')
    if (p.talk_min === cur.talk_min && (Object.keys(cur.kpi) as (keyof typeof cur.kpi)[]).every((k) => p.kpi[k] === cur.kpi[k])) return bad('Taklif hozirgi maqsadlar bilan bir xil')
    const { error } = await db.from('crm_settings').upsert({ key: 'crm_team', value, updated_at: nowIso, updated_by: actor.employeeId })
    if (error) return bad(error.message, 500)
    const { data: admins } = await db.from('employees').select('id').eq('role', 'admin').eq('is_active', true)
    await insertStaffNotifications(((admins || []) as { id: string }[]).map((a) => ({
      recipient_id: a.id, order_id: null, kind: 'lead', track: 'lead', urgency: 'normal',
      title: 'Rahbar maqsad taklif qildi', body: `${p.by_name || 'Call center rahbari'}: KPI maqsadlarini özgartiriş taklifi${p.note ? `\n${p.note}` : ''}\nCRM → Rahbar paneli → Sozlama`,
    })))
    return NextResponse.json({ ok: true })
  }
  if (body?.action === 'proposal_accept' || body?.action === 'proposal_reject') {
    if (!seesAllLeads(actor)) return bad('Faqat admin', 403)
    const cur = await loadCrmTeam()
    const p = cur.proposal
    if (!p) return bad('Taklif yöq')
    const ok = body.action === 'proposal_accept'
    const value = normalizeCrmTeam({ supervisors: cur.supervisors, talk_min: ok ? p.talk_min : cur.talk_min, kpi: ok ? p.kpi : cur.kpi, proposal: null })
    const { error } = await db.from('crm_settings').upsert({ key: 'crm_team', value, updated_at: nowIso, updated_by: actor.employeeId })
    if (error) return bad(error.message, 500)
    await insertStaffNotifications([{
      recipient_id: p.by, order_id: null, kind: 'lead', track: 'lead', urgency: 'normal',
      title: ok ? 'Maqsad taklifingiz tasdiqlandi' : 'Maqsad taklifingiz rad etildi', body: ok ? 'Yangi maqsadlar kuçga kirdi.' : 'Maqsadlar özgarmadi.',
    }])
    return NextResponse.json({ ok: true, team: value })
  }

  if (body?.action === 'reassign') {
    const from = String(body.from || ''), to = String(body.to || '')
    if (!UUID_RE.test(from) || !UUID_RE.test(to) || from === to) return bad('Operatorlarni tanlang')
    const { data: target } = await db.from('employees').select('id, is_active').eq('id', to).maybeSingle()
    if (!target || (target as any).is_active === false) return bad('Qabul qiluvçi operator topilmadi')
    const { data: rows, error } = await db.from('leads').select('id').eq('assigned_to', from).in('stage', OPEN).is('archived_at', null).neq('line', 'uv').limit(1000)
    if (error) return bad(error.message, 500)
    const ids = ((rows || []) as { id: string }[]).map((r) => r.id)
    if (!ids.length) return NextResponse.json({ ok: true, moved: 0 })
    const { error: ue } = await db.from('leads').update({ assigned_to: to, updated_at: nowIso }).in('id', ids)
    if (ue) return bad(ue.message, 500)
    await Promise.all(ids.map((id) => leadEvent({ leadId: id, actorId: actor.employeeId, type: 'assign', details: { from, to, bulk: true } })))
    return NextResponse.json({ ok: true, moved: ids.length })
  }

  if (body?.action === 'day_off') {
    const employeeId = String(body.employeeId || '')
    if (!UUID_RE.test(employeeId)) return bad('Operator notöğri')
    const today = todayTashkent()
    if (body.off) {
      const { error } = await db.from('employee_days_off').insert({ employee_id: employeeId, from_date: today, to_date: today, note: 'Rahbar paneli: bugun yöq', created_by: actor.employeeId })
      if (error) return bad(error.message, 500)
    } else {
      // Faqat bugungi bir kunlik belgi olinadi; uzoq ta'til — Sozlamalar → CRM da
      const { error } = await db.from('employee_days_off').delete().eq('employee_id', employeeId).eq('from_date', today).eq('to_date', today)
      if (error) return bad(error.message, 500)
    }
    return NextResponse.json({ ok: true })
  }
  return bad('Notöğri amal')
}
