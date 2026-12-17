// Call center KPI'lari (rahbar paneli, 2-bosqich, 2026-12-12; docs/REJA-cc-rahbar-paneli.md 3-bo'lim).
//
// Davr: bugun / hafta (dushanbadan) / oy — Toshkent vaqti. Operator ko'rsatkichlari KOHORTA bo'yicha: shu davrda
// kelgan va operatorga biriktirilgan lidlar.
//   O1 birinchi javob — lid kelishidan birinchi natijagacha, ISH VAQTIDA, mediana (daqiqa)
//   O2 SLA           — maqsad vaqtida (15 daq) bog'lanilganlar ulushi; hali muddati o'tmagan javobsiz lid sanalmaydi
//   O3 bog'lanish    — gaplashilgan lidlar ulushi: bosqich o'zgarishida «gaplashdim» belgisi, yoki lid «O'ylab ko'raman»/
//                      «Jarayon»/buyurtmaga yetgan, yoki Moi zvonki'da javob berilgan qo'ng'iroq
//   O4 Lid → Jarayon, O5 O'ylab → Jarayon — bosqichga bir marta bo'lsa ham yetgani (lid tarixidan)
//   O6 muddati o'tgan majburiyatlar — hozirgi holat (davrga bog'liq emas)
//   O7 kunlik faollik — urinish + izoh (lid tarixi) + qo'ng'iroq (Moi zvonki), ish kuniga o'rtacha
//   O8 sotuv         — operator yozgan buyurtmalar summasi (bekor qilinganlarsiz), buyurtmadagi menejer bo'yicha

import { serviceClient } from '@/lib/storage/access'
import { selectAll } from '@/lib/supabase/fetchAll'
import { alignToWork, crmWork, tashkentDateOf } from '@/lib/crm/obligations'
import { addDays, dayStartIso, isWorkDay, teamMembers, todayTashkent, type KpiTargets } from '@/lib/crm/team'

export type KpiPeriod = 'today' | 'week' | 'month'
export type OpKpi = {
  id: string
  leads: number
  o1: number | null; o2: number | null; o3: number | null; o4: number | null; o5: number | null
  o7: number | null; o8: number
  contacted: number; progress: number; won: number; lost: number; activity: number
}
export type KpiResult = {
  period: KpiPeriod; from: string; to: string; workDays: number
  ops: OpKpi[]; total: OpKpi
  /** Rahbar KPI'si: T1 jami konversiya (%), T2 24 soatdan ortiq bog'lanilmagan ochiq lidlar, T5 CRM lidlaridan sotuv */
  lead: { t1: number | null; t2: number; t5: number }
}

const HOUR = 3600_000
const TZ = 5 * HOUR

export function periodRange(period: KpiPeriod, today = todayTashkent()) {
  if (period === 'month') return { from: `${today.slice(0, 7)}-01`, to: today }
  if (period === 'week') {
    const dow = new Date(`${today}T12:00:00Z`).getUTCDay() // 0 — yakshanba
    return { from: addDays(today, -((dow + 6) % 7)), to: today }
  }
  return { from: today, to: today }
}

/** Ikki vaqt orasidagi ISH daqiqalari (tun va dam olish kunlari sanalmaydi) */
export function workMinutesBetween(fromMs: number, toMs: number): number {
  const w = crmWork()
  let t = alignToWork(fromMs)
  let sum = 0
  for (let i = 0; i < 400 && t < toMs; i++) {
    const d = new Date(t + TZ)
    const dayEnd = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - TZ + w.endHour * HOUR
    sum += Math.max(0, Math.min(toMs, dayEnd) - t)
    if (toMs <= dayEnd) break
    t = alignToWork(dayEnd)
  }
  return Math.round(sum / 60_000)
}

const median = (xs: number[]) => {
  if (!xs.length) return null
  const s = xs.slice().sort((a, b) => a - b)
  return s[Math.floor((s.length - 1) / 2)]
}
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null)

type LeadRow = { id: string; stage: string; result: string | null; assigned_to: string | null; created_at: string; first_contact_at: string | null; order_id: string | null }

export async function computeKpi(period: KpiPeriod, targets: KpiTargets): Promise<KpiResult> {
  const db = serviceClient()
  const now = Date.now()
  const { from, to } = periodRange(period)
  const fromIso = dayStartIso(from)
  const [{ data: leadRows, error }, { data: evRows }, { data: callRows }, { data: orderRows }, { data: stale }] = await Promise.all([
    selectAll<any>((a, b) => db.from('leads').select('id, stage, result, assigned_to, created_at, first_contact_at, order_id').neq('line', 'uv').gte('created_at', fromIso).order('id').range(a, b)),
    selectAll<any>((a, b) => db.from('lead_events').select('lead_id, type, to_stage, actor_id, details').in('type', ['stage', 'won', 'call', 'note']).gte('created_at', fromIso).order('id').range(a, b)),
    selectAll<any>((a, b) => db.from('calls').select('employee_id, lead_id, answered, team:raw->>team').gte('started_at', fromIso).order('id').range(a, b)),
    selectAll<any>((a, b) => db.from('orders').select('id, manager_id, total_amount, status').gte('created_at', fromIso).order('id').range(a, b)),
    // T2: 24 soatdan beri bog'lanilmagan ochiq lidlar (hozirgi holat)
    selectAll<any>((a, b) => db.from('leads').select('id').neq('line', 'uv').is('archived_at', null).is('first_contact_at', null).in('stage', ['new', 'no_answer'])
      .lt('created_at', new Date(now - 24 * HOUR).toISOString()).order('id').range(a, b)),
  ])
  if (error) throw new Error(error.message)
  const leads = (leadRows || []) as LeadRow[]
  const cohort = new Map(leads.map((l) => [l.id, l]))

  // Lid tarixidan: gaplashilgan, «O'ylab ko'raman»ga va «Jarayon»ga yetgan lidlar; faollik (urinish + izoh)
  const talked = new Set<string>(), thought = new Set<string>(), progressed = new Set<string>()
  const acts = new Map<string, number>()
  for (const e of (evRows || []) as { lead_id: string; type: string; to_stage: string | null; actor_id: string | null; details: any }[]) {
    if (e.type === 'call' || e.type === 'note') { if (e.actor_id) acts.set(e.actor_id, (acts.get(e.actor_id) || 0) + 1); continue }
    if (e.details?.contacted === true) talked.add(e.lead_id)
    if (e.to_stage === 'thinking') { thought.add(e.lead_id); talked.add(e.lead_id) }
    if (e.to_stage === 'in_progress' || e.to_stage === 'won' || e.type === 'won') { progressed.add(e.lead_id); talked.add(e.lead_id) }
  }
  const teams = await teamMembers()
  for (const c of ((callRows || []) as unknown) as { employee_id: string | null; lead_id: string | null; answered: boolean; team: string | null }[]) {
    // Umumiy raqamdagi qo'ng'iroq — jamoaning har a'zosining faolligiga
    for (const id of c.team ? teams.get(c.team) || [] : c.employee_id ? [c.employee_id] : []) acts.set(id, (acts.get(id) || 0) + 1)
    if (c.answered && c.lead_id) talked.add(c.lead_id)
  }
  for (const l of leads) {
    if (l.stage === 'thinking') { thought.add(l.id); talked.add(l.id) }
    if (l.stage === 'in_progress' || l.stage === 'won' || l.result === 'won' || l.order_id) { progressed.add(l.id); talked.add(l.id) }
  }

  const sales = new Map<string, number>()
  const linked = new Set(leads.map((l) => l.order_id).filter(Boolean) as string[])
  let crmSales = 0
  for (const o of (orderRows || []) as { id: string; manager_id: string | null; total_amount: number | null; status: string }[]) {
    if (o.status === 'cancelled') continue
    const sum = Number(o.total_amount) || 0
    if (o.manager_id) sales.set(o.manager_id, (sales.get(o.manager_id) || 0) + sum)
    if (linked.has(o.id)) crmSales += sum
  }

  let workDays = 0
  for (let d = from; d <= to; d = addDays(d, 1)) if (isWorkDay(d)) workDays++
  const sla = targets.o1

  const calc = (id: string, own: LeadRow[], activity: number, sale: number): OpKpi => {
    const waits: number[] = []
    let inSla = 0, slaBase = 0
    for (const l of own) {
      const created = Date.parse(l.created_at)
      if (l.first_contact_at) {
        const m = workMinutesBetween(created, Date.parse(l.first_contact_at))
        waits.push(m); slaBase++
        if (m <= sla) inSla++
      } else if (workMinutesBetween(created, now) > sla) slaBase++ // javobsiz va muddati o'tgan
    }
    const reached = own.filter((l) => progressed.has(l.id)).length
    const th = own.filter((l) => thought.has(l.id) || progressed.has(l.id))
    return {
      id, leads: own.length,
      o1: median(waits), o2: pct(inSla, slaBase),
      o3: pct(own.filter((l) => talked.has(l.id)).length, own.length),
      o4: pct(reached, own.length),
      o5: pct(th.filter((l) => progressed.has(l.id)).length, th.length),
      o7: workDays ? Math.round(activity / workDays) : null, o8: sale,
      contacted: own.filter((l) => talked.has(l.id)).length, progress: reached,
      won: own.filter((l) => l.stage === 'won' || l.result === 'won').length,
      lost: own.filter((l) => l.stage === 'lost' && l.result !== 'won').length, activity,
    }
  }

  const ids = new Set<string>()
  for (const l of leads) if (l.assigned_to) ids.add(l.assigned_to)
  acts.forEach((_, id) => ids.add(id))
  sales.forEach((_, id) => ids.add(id))
  const ops = Array.from(ids).map((id) => calc(id, leads.filter((l) => l.assigned_to === id), acts.get(id) || 0, sales.get(id) || 0))
  let allActs = 0
  acts.forEach((n) => { allActs += n })
  let allSales = 0
  sales.forEach((n) => { allSales += n })
  const total = calc('total', leads, allActs, allSales)
  void cohort
  return {
    period, from, to, workDays, ops, total,
    lead: { t1: pct(total.won, total.leads), t2: (stale || []).length, t5: crmSales },
  }
}

/** Bekor sabablari: shu oy va o'tgan oy (kelgan oyi bo'yicha), ulushi bilan */
export async function lostReasonsByMonth() {
  const db = serviceClient()
  const today = todayTashkent()
  const cur = today.slice(0, 7)
  const prevDay = addDays(`${cur}-01`, -1)
  const prev = prevDay.slice(0, 7)
  const [{ data: rows }, { data: reasons }] = await Promise.all([
    selectAll<any>((a, b) => db.from('leads').select('created_at, reason_id, stage, result').neq('line', 'uv').eq('stage', 'lost').gte('created_at', dayStartIso(`${prev}-01`)).order('id').range(a, b)),
    db.from('lead_reasons').select('id, label'),
  ])
  const label = new Map(((reasons || []) as { id: string; label: string }[]).map((r) => [r.id, r.label]))
  const count = { [cur]: new Map<string, number>(), [prev]: new Map<string, number>() }
  for (const l of (rows || []) as { created_at: string; reason_id: string | null; result: string | null }[]) {
    if (l.result === 'won') continue
    const m = tashkentDateOf(Date.parse(l.created_at)).slice(0, 7)
    const map = count[m]
    if (!map) continue
    const k = (l.reason_id && label.get(l.reason_id)) || 'Sabab körsatilmagan'
    map.set(k, (map.get(k) || 0) + 1)
  }
  const sum = (m: Map<string, number>) => Array.from(m.values()).reduce((s, n) => s + n, 0)
  const names = Array.from(new Set([...Array.from(count[cur].keys()), ...Array.from(count[prev].keys())]))
  return {
    month: cur, prevMonth: prev, total: sum(count[cur]), prevTotal: sum(count[prev]),
    rows: names.map((name) => ({ name, now: count[cur].get(name) || 0, prev: count[prev].get(name) || 0 }))
      .sort((a, b) => b.now - a.now || b.prev - a.prev),
  }
}
