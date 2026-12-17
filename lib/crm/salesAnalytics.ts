import 'server-only'
import { serviceClient } from '@/lib/storage/access'
import { selectAll } from '@/lib/supabase/fetchAll'
import { getStageConfig } from '@/lib/crm/stageConfig'
import { syncCompanyFeatures } from '@/lib/company/configServer'
import { crmWork } from '@/lib/crm/obligations'

// CRM → Analitika (savdo paneli, 2026-12-12). Jamoa qatorlari (masalan eski mijozlar bilan ishlovchi «Alisher/Hafizullo»)
// lidsiz buyurtmalarni ham oladi — buyurtmadagi menejer bo'yicha. Qolgani faqat CRM lidlaridan: bitim — "Buyurtma berdi" bosqichiga o'tgan
// yoki buyurtmaga bog'langan lid; fakt — o'sha buyurtma summasi (bekor qilingan buyurtma sanalmaydi),
// buyurtmasi yo'q bo'lsa — lidda yozilgan summa. Bitim oyi — buyurtma ochilgan (yoki "Buyurtma berdi" bosilgan) kun.
// Lid va taklif — shu oyda KELGAN lidlar; taklif = lid kamida bir marta "O'ylayapti" yoki undan keyingi bosqichga o'tgan.
// Reja — admin kiritadi: crm_settings 'sales_plan'. Hech narsa yozmaydi (rejadan tashqari).

export type PlanMonth = { total?: number | null; managers?: Record<string, number> }
/**
 * Reytingdagi jamoa qatori (2026-12-12): bir necha xodim bitta qator bo'lib ko'rinadi (masalan «Alisher/Hafizullo» — eski
 * mijozlar), yoki hali tizimda yo'q xodim uchun sinov qatori (members bo'sh, test). Rejasi months[m].managers[id] da.
 */
export type TeamRow = { id: string; name: string; note?: string; members: string[]; test?: boolean }
export type SalesPlan = { months: Record<string, PlanMonth>; rows: TeamRow[] }
export const ROW_ID_RE = /^[a-z][a-z0-9-]{1,30}$/

export interface ManagerStat {
  /** Xodim id'si, jamoa qatori id'si yoki null (biriktirilmagan) */
  id: string | null
  kind: 'employee' | 'group' | 'test' | 'none'
  /** Qatorga kiruvchi xodimlar (qo'ng'iroqlar, jarimalar shular bo'yicha) */
  members: string[]
  note?: string
  /** Kun bo'yicha fakt (YYYY-MM-DD → so'm) — kunlik reja jadvali uchun */
  byDay: Record<string, number>
  name: string
  plan: number
  fact: number
  leads: number
  offers: number
  deals: number
  /** Birinchi natijagacha vaqt, daqiqa (mediana) — shu oyda kelgan lidlar */
  replyMin: number | null
  /** Shu oydagi qo'ng'iroqlar (Moi zvonki) */
  calls: number
  /** Lidsiz buyurtmalar soni (faqat jamoa qatori — eski mijozlar) */
  orders: number
}
export interface SourceStat { name: string; leads: number; offers: number; deals: number; fact: number }
export interface SalesAnalyticsData {
  month: string
  plan: number
  /** Kompaniya rejasi alohida yozilganmi (aks holda — menejerlar rejalari yig'indisi) */
  planIsTotal: boolean
  fact: number
  deals: number
  leads: number
  offers: number
  history: { month: string; plan: number; fact: number }[]
  managers: ManagerStat[]
  /** Manbalar (Hisobotdan ko'chdi, 2026-12-12): shu oyda kelgan lidlar manba bo'yicha */
  sources: SourceStat[]
  /** Bekor bo'lish sabablari — shu oyda kelib "Bekor" bo'lgan lidlar */
  lostReasons: { label: string; count: number }[]
  /** Hozir ochiq lidlar (oyga qaramay): bosqich bo'yicha soni va lidda yozilgan summa */
  openStages: { key: string; label: string; count: number; sum: number }[]
  openSum: number
  /** Shundan jamoa qatorlarining lidsiz buyurtmalari (eski mijozlar) */
  directFact: number
  directDeals: number
  /** Oyning ish kunlari (kunlik reja shularga bo'linadi) */
  workDays: string[]
}

const TZ = 5 * 3600_000 // Toshkent
export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/
const OFFER_STAGES = new Set(['thinking', 'in_progress', 'won'])

export function currentMonth(now = Date.now()) {
  return new Date(now + TZ).toISOString().slice(0, 7)
}
/** Oy boshi (UTC vaqtda, Toshkent yarim tuni) */
function monthStart(m: string) {
  const [y, mo] = m.split('-').map(Number)
  return new Date(Date.UTC(y, mo - 1, 1) - TZ)
}
export function shiftMonth(m: string, delta: number) {
  const [y, mo] = m.split('-').map(Number)
  const d = new Date(Date.UTC(y, mo - 1 + delta, 1))
  return d.toISOString().slice(0, 7)
}
function monthDays(m: string) {
  const [y, mo] = m.split('-').map(Number)
  const n = new Date(Date.UTC(y, mo, 0)).getUTCDate()
  return Array.from({ length: n }, (_, i) => `${m}-${String(i + 1).padStart(2, '0')}`)
}
const monthOf = (iso: string) => new Date(new Date(iso).getTime() + TZ).toISOString().slice(0, 7)

export function normalizePlan(v: unknown): SalesPlan {
  const months: Record<string, PlanMonth> = {}
  const src = (v && typeof v === 'object' ? (v as any).months : null) || {}
  for (const [m, raw] of Object.entries(src as Record<string, any>)) {
    if (!MONTH_RE.test(m) || !raw || typeof raw !== 'object') continue
    const total = Number(raw.total)
    const managers: Record<string, number> = {}
    for (const [id, n] of Object.entries((raw.managers || {}) as Record<string, unknown>)) {
      const x = Math.round(Number(n))
      if (Number.isFinite(x) && x > 0) managers[id] = x
    }
    months[m] = { total: Number.isFinite(total) && total > 0 ? Math.round(total) : null, managers }
  }
  const rows: TeamRow[] = []
  for (const r of (Array.isArray((v as any)?.rows) ? (v as any).rows : []) as any[]) {
    const id = String(r?.id || '')
    const name = String(r?.name || '').trim().slice(0, 60)
    if (!ROW_ID_RE.test(id) || !name || rows.some((x) => x.id === id)) continue
    const members = (Array.isArray(r.members) ? r.members : []).map(String).filter((x: string) => /^[0-9a-f-]{36}$/i.test(x))
    rows.push({ id, name, note: r.note ? String(r.note).slice(0, 80) : undefined, members, test: Boolean(r.test) || undefined })
  }
  return { months, rows }
}

export async function loadSalesPlan(): Promise<SalesPlan> {
  const { data } = await serviceClient().from('crm_settings').select('value').eq('key', 'sales_plan').maybeSingle()
  return normalizePlan(data?.value)
}

const planOf = (p: PlanMonth | undefined) => {
  const sum = Object.values(p?.managers || {}).reduce((s, n) => s + n, 0)
  return p?.total ? { plan: p.total, isTotal: true } : { plan: sum, isTotal: false }
}

interface LeadRow {
  id: string; created_at: string; updated_at: string | null; stage: string; result: string | null
  assigned_to: string | null; order_id: string | null; request: { amount?: number | string } | null
  source?: string | null; reason_id?: string | null; first_contact_at?: string | null
}
const median = (xs: number[]) => {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  const i = Math.floor(s.length / 2)
  return s.length % 2 ? s[i] : Math.round((s[i - 1] + s[i]) / 2)
}

export async function salesAnalytics(month: string): Promise<SalesAnalyticsData> {
  const db = serviceClient()
  const first = shiftMonth(month, -5)
  const to = monthStart(shiftMonth(month, 1)).toISOString()

  // Bitimlar: oyidan qat'i nazar hamma yutilgan / buyurtmaga bog'langan lidlar (keyin bitim oyi bo'yicha saralanadi)
  const from = monthStart(month).toISOString()
  const [dealRes, monthRes, empRes, plan, openRes, reasonRes, callRes, stageCfg] = await Promise.all([
    selectAll<any>((a, b) => db.from('leads').select('id, created_at, updated_at, stage, result, assigned_to, order_id, request')
      .neq('line', 'uv').or('result.eq.won,stage.eq.won,order_id.not.is.null').order('id').range(a, b)),
    selectAll<any>((a, b) => db.from('leads').select('id, created_at, updated_at, stage, result, assigned_to, order_id, request, source, reason_id, first_contact_at')
      .neq('line', 'uv').gte('created_at', from).lt('created_at', to).order('id').range(a, b)),
    db.from('employees').select('id, full_name, role, is_active'),
    loadSalesPlan(),
    // Hozir ochiq lidlar: natijasiz, arxivda emas, "Bekor"/"Buyurtma berdi" emas
    selectAll<any>((a, b) => db.from('leads').select('stage, request').neq('line', 'uv').is('result', null).is('archived_at', null).not('stage', 'in', '(won,lost)').order('id').range(a, b)),
    db.from('lead_reasons').select('id, label'),
    selectAll<any>((a, b) => db.from('calls').select('employee_id, team:raw->>team').gte('started_at', from).lt('started_at', to).order('id').range(a, b)),
    getStageConfig(),
    syncCompanyFeatures(),
  ])
  if (dealRes.error) throw new Error(dealRes.error.message)
  if (monthRes.error) throw new Error(monthRes.error.message)
  const dealLeads = (dealRes.data || []) as LeadRow[]
  const monthLeads = (monthRes.data || []) as LeadRow[]

  // Bog'langan buyurtmalar
  const orderIds = Array.from(new Set(dealLeads.map((l) => l.order_id).filter(Boolean))) as string[]
  const orders = new Map<string, { total_amount: number | null; status: string | null; created_at: string }>()
  for (let i = 0; i < orderIds.length; i += 200) {
    const { data } = await db.from('orders').select('id, total_amount, status, created_at').in('id', orderIds.slice(i, i + 200))
    for (const o of (data || []) as any[]) orders.set(o.id, o)
  }
  // "Buyurtma berdi" bosilgan vaqt (buyurtmasi yo'q bitimlar uchun)
  const wonAt = new Map<string, string>()
  const noOrder = dealLeads.filter((l) => !l.order_id).map((l) => l.id)
  for (let i = 0; i < noOrder.length; i += 200) {
    const { data } = await db.from('lead_events').select('lead_id, created_at').in('lead_id', noOrder.slice(i, i + 200))
      .eq('type', 'stage').eq('to_stage', 'won').order('created_at', { ascending: false })
    for (const e of (data || []) as any[]) if (!wonAt.has(e.lead_id)) wonAt.set(e.lead_id, e.created_at)
  }

  type Deal = { lead: LeadRow; month: string; amount: number }
  const deals: Deal[] = []
  for (const l of dealLeads) {
    const o = l.order_id ? orders.get(l.order_id) : null
    const won = l.result === 'won' || l.stage === 'won'
    if (o && o.status === 'cancelled' && !won) continue
    const at = o ? o.created_at : wonAt.get(l.id) || l.updated_at || l.created_at
    const amount = o && o.status !== 'cancelled' ? Number(o.total_amount) || 0 : Number(l.request?.amount) || 0
    const m = monthOf(at)
    if (m < first || m > month) continue
    deals.push({ lead: l, month: m, amount })
  }

  // Taklif: oy lidlaridan "O'ylayapti" va keyingi bosqichga o'tganlari (hozir Bekor bo'lsa ham — tarixdan)
  const offered = new Set<string>()
  for (const l of monthLeads) if (OFFER_STAGES.has(l.stage) || l.result === 'won' || l.order_id) offered.add(l.id)
  const rest = monthLeads.filter((l) => !offered.has(l.id)).map((l) => l.id)
  for (let i = 0; i < rest.length; i += 200) {
    const { data } = await selectAll<any>((a, b) => db.from('lead_events').select('lead_id').in('lead_id', rest.slice(i, i + 200))
      .eq('type', 'stage').in('to_stage', Array.from(OFFER_STAGES)).order('id').range(a, b))
    for (const e of (data || []) as any[]) offered.add(e.lead_id)
  }

  // Jamoa qatorlari uchun lidsiz buyurtmalar (eski mijozlar, 2026-12-12): buyurtmadagi menejer qator a'zosi bo'lsa —
  // shu qator faktiga qo'shiladi. Lidga bog'langan buyurtma bu yerda olinmaydi (u yuqorida bitim sifatida sanalgan)
  type Direct = { manager: string; month: string; day: string; amount: number }
  const direct: Direct[] = []
  const groupMembers = Array.from(new Set(plan.rows.filter((r) => !r.test).flatMap((r) => r.members)))
  if (groupMembers.length) {
    const linked = new Set(dealLeads.map((l) => l.order_id).filter(Boolean) as string[])
    const { data, error } = await selectAll<any>((a, b) => db.from('orders').select('id, manager_id, total_amount, status, created_at')
      .in('manager_id', groupMembers).gte('created_at', monthStart(first).toISOString()).lt('created_at', to).order('id').range(a, b))
    if (error) throw new Error(error.message)
    for (const o of (data || []) as any[]) {
      if (o.status === 'cancelled' || linked.has(o.id)) continue
      const local = new Date(new Date(o.created_at).getTime() + TZ).toISOString()
      direct.push({ manager: o.manager_id, month: local.slice(0, 7), day: local.slice(0, 10), amount: Number(o.total_amount) || 0 })
    }
  }
  const monthDirect = direct.filter((d) => d.month === month)

  const monthDeals = deals.filter((d) => d.month === month)
  const p = plan.months[month]
  const { plan: planSum, isTotal } = planOf(p)

  // Menejerlar: faol menejerlar + shu oyda lidi, bitimi yoki rejasi borlar
  const emps = (empRes.data || []) as { id: string; full_name: string; role: string; is_active: boolean | null }[]
  const ids = new Set<string>()
  // Call center rahbari sotmaydi — reytingga faqat lidi, bitimi yoki rejasi bo'lsa kiradi (2026-12-12)
  const { data: teamRow } = await db.from('crm_settings').select('value').eq('key', 'crm_team').maybeSingle()
  const sups = new Set<string>(Array.isArray((teamRow as any)?.value?.supervisors) ? (teamRow as any).value.supervisors.map(String) : [])
  for (const e of emps) if (e.is_active !== false && !sups.has(e.id) && ['manager', 'callcenter'].includes(String(e.role).toLowerCase())) ids.add(e.id)
  for (const l of monthLeads) if (l.assigned_to) ids.add(l.assigned_to)
  for (const d of monthDeals) if (d.lead.assigned_to) ids.add(d.lead.assigned_to)
  for (const id of Object.keys(p?.managers || {})) ids.add(id)
  const nameOf = new Map(emps.map((e) => [e.id, e.full_name]))
  const replyOf = (ls: LeadRow[]) => median(ls.filter((l) => l.first_contact_at)
    .map((l) => Math.max(0, Math.round((new Date(l.first_contact_at!).getTime() - new Date(l.created_at).getTime()) / 60_000))))
  const callsBy = new Map<string | null, number>()
  // Umumiy raqamdagi qo'ng'iroq (raw.team) xodimga emas, jamoa qatoriga yoziladi (lib/telephony/lines.ts)
  const teamCalls = new Map<string, number>()
  for (const c of ((callRes.data || []) as unknown) as { employee_id: string | null; team: string | null }[]) {
    if (c.team) teamCalls.set(c.team, (teamCalls.get(c.team) || 0) + 1)
    else callsBy.set(c.employee_id, (callsBy.get(c.employee_id) || 0) + 1)
  }
  const dayOf = (iso: string) => new Date(new Date(iso).getTime() + TZ).toISOString().slice(0, 10)
  const stat = (base: Pick<ManagerStat, 'id' | 'kind' | 'members' | 'name' | 'note'>, has: (empId: string | null) => boolean, planKey: string | null): ManagerStat => {
    const own = monthDeals.filter((d) => has(d.lead.assigned_to))
    const leads = monthLeads.filter((l) => has(l.assigned_to))
    const byDay: Record<string, number> = {}
    for (const d of own) {
      const o = d.lead.order_id ? orders.get(d.lead.order_id) : null
      const k = dayOf(o ? o.created_at : wonAt.get(d.lead.id) || d.lead.updated_at || d.lead.created_at)
      byDay[k] = (byDay[k] || 0) + d.amount
    }
    let calls = 0
    callsBy.forEach((n, emp) => { if (has(emp)) calls += n })
    if (base.kind === 'group' && base.id) calls += teamCalls.get(base.id) || 0
    const dir = base.kind === 'group' ? monthDirect.filter((d) => has(d.manager)) : []
    for (const d of dir) byDay[d.day] = (byDay[d.day] || 0) + d.amount
    return {
      ...base, byDay, plan: planKey ? p?.managers?.[planKey] || 0 : 0,
      fact: own.reduce((sum, d) => sum + d.amount, 0) + dir.reduce((sum, d) => sum + d.amount, 0),
      leads: leads.length, offers: leads.filter((l) => offered.has(l.id)).length, deals: own.length, orders: dir.length,
      replyMin: replyOf(leads), calls,
    }
  }
  // Jamoa qatorlari (sozlamadan) — a'zolari alohida qator bo'lib chiqmaydi
  const grouped = new Set(plan.rows.flatMap((r) => r.members))
  const rows: ManagerStat[] = [
    ...plan.rows.map((r) => stat(
      { id: r.id, kind: r.test ? 'test' : 'group', members: r.members, name: r.name, note: r.note },
      (e) => e !== null && r.members.includes(e), r.id)),
    ...Array.from(ids).filter((id) => nameOf.has(id) && !grouped.has(id)).map((id) => stat(
      { id, kind: 'employee', members: [id], name: nameOf.get(id)! }, (e) => e === id, id)),
  ]
  // Biriktirilmagan lidlar ham ko'rinsin (aks holda jami bilan qatorlar yig'indisi mos kelmaydi)
  if (monthLeads.some((l) => !l.assigned_to) || monthDeals.some((d) => !d.lead.assigned_to)) {
    rows.push(stat({ id: null, kind: 'none', members: [], name: 'Biriktirilmagan' }, (e) => e === null, null))
  }
  const rank = (r: ManagerStat) => (r.kind === 'group' ? 0 : r.kind === 'employee' ? 1 : r.kind === 'test' ? 2 : 3)
  rows.sort((a, b) => rank(a) - rank(b) || b.fact - a.fact || b.leads - a.leads || a.name.localeCompare(b.name))

  const history = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5)).map((m) => ({
    month: m,
    plan: planOf(plan.months[m]).plan,
    fact: deals.filter((d) => d.month === m).reduce((s, d) => s + d.amount, 0) + direct.filter((d) => d.month === m).reduce((s, d) => s + d.amount, 0),
  }))

  // Manbalar: lid va taklif — shu oyda kelganlar; bitim va fakt — shu oy bitimlari, lid manbasi bo'yicha
  const srcName = (l: LeadRow) => (l.source || '').trim() || "Ko'rsatilmagan"
  const srcMap = new Map<string, SourceStat>()
  const src = (n: string) => { let x = srcMap.get(n); if (!x) { x = { name: n, leads: 0, offers: 0, deals: 0, fact: 0 }; srcMap.set(n, x) } return x }
  for (const l of monthLeads) { const x = src(srcName(l)); x.leads++; if (offered.has(l.id)) x.offers++ }
  if (monthDeals.length) {
    const ids = monthDeals.map((d) => d.lead.id)
    const srcOf = new Map<string, string | null>()
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await db.from('leads').select('id, source').in('id', ids.slice(i, i + 200))
      for (const r of (data || []) as { id: string; source: string | null }[]) srcOf.set(r.id, r.source)
    }
    for (const d of monthDeals) { const x = src(srcName({ ...d.lead, source: srcOf.get(d.lead.id) ?? null })); x.deals++; x.fact += d.amount }
  }
  const sources = Array.from(srcMap.values()).sort((a, b) => b.leads - a.leads || b.fact - a.fact)

  const reasonLabel = new Map(((reasonRes.data || []) as { id: string; label: string }[]).map((r) => [r.id, r.label]))
  const lostMap = new Map<string, number>()
  for (const l of monthLeads) {
    if (l.stage !== 'lost' || l.result === 'won') continue
    const label = (l.reason_id && reasonLabel.get(l.reason_id)) || "Sabab ko'rsatilmagan"
    lostMap.set(label, (lostMap.get(label) || 0) + 1)
  }
  const lostReasons = Array.from(lostMap.entries()).map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count)

  const openRows = (openRes.data || []) as { stage: string; request: { amount?: number | string } | null }[]
  const openStages = stageCfg.order.filter((k) => k !== 'won' && k !== 'lost').map((key) => {
    const items = openRows.filter((l) => l.stage === key)
    return { key, label: stageCfg.labels[key], count: items.length, sum: items.reduce((s, l) => s + (Number(l.request?.amount) || 0), 0) }
  })

  return {
    month,
    sources, lostReasons, openStages,
    openSum: openStages.reduce((s, x) => s + x.sum, 0),
    workDays: monthDays(month).filter((d) => crmWork().days.includes(new Date(`${d}T12:00:00Z`).getUTCDay())),
    plan: planSum,
    planIsTotal: isTotal,
    fact: monthDeals.reduce((s, d) => s + d.amount, 0) + monthDirect.reduce((s, d) => s + d.amount, 0),
    deals: monthDeals.length,
    directFact: monthDirect.reduce((s, d) => s + d.amount, 0),
    directDeals: monthDirect.length,
    leads: monthLeads.length,
    offers: offered.size,
    history,
    managers: rows,
  }
}
