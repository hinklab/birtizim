import 'server-only'
import { serviceClient } from '@/lib/storage/access'

// CRM → Analitika (savdo paneli, 2026-12-12). Faqat CRM lidlaridan: bitim — "Buyurtma berdi" bosqichiga o'tgan
// yoki buyurtmaga bog'langan lid; fakt — o'sha buyurtma summasi (bekor qilingan buyurtma sanalmaydi),
// buyurtmasi yo'q bo'lsa — lidda yozilgan summa. Bitim oyi — buyurtma ochilgan (yoki "Buyurtma berdi" bosilgan) kun.
// Lid va taklif — shu oyda KELGAN lidlar; taklif = lid kamida bir marta "O'ylayapti" yoki undan keyingi bosqichga o'tgan.
// Reja — admin kiritadi: crm_settings 'sales_plan'. Hech narsa yozmaydi (rejadan tashqari).

export type PlanMonth = { total?: number | null; managers?: Record<string, number> }
export type SalesPlan = { months: Record<string, PlanMonth> }

export interface ManagerStat {
  id: string | null
  name: string
  plan: number
  fact: number
  leads: number
  offers: number
  deals: number
}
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
  return { months }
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
}

export async function salesAnalytics(month: string): Promise<SalesAnalyticsData> {
  const db = serviceClient()
  const first = shiftMonth(month, -5)
  const to = monthStart(shiftMonth(month, 1)).toISOString()

  // Bitimlar: oyidan qat'i nazar hamma yutilgan / buyurtmaga bog'langan lidlar (keyin bitim oyi bo'yicha saralanadi)
  const [dealRes, monthRes, empRes, plan] = await Promise.all([
    db.from('leads').select('id, created_at, updated_at, stage, result, assigned_to, order_id, request')
      .neq('line', 'uv').or('result.eq.won,stage.eq.won,order_id.not.is.null').limit(5000),
    db.from('leads').select('id, created_at, updated_at, stage, result, assigned_to, order_id, request')
      .neq('line', 'uv').gte('created_at', monthStart(month).toISOString()).lt('created_at', to).limit(5000),
    db.from('employees').select('id, full_name, role, is_active'),
    loadSalesPlan(),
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
    const { data } = await db.from('lead_events').select('lead_id').in('lead_id', rest.slice(i, i + 200))
      .eq('type', 'stage').in('to_stage', Array.from(OFFER_STAGES))
    for (const e of (data || []) as any[]) offered.add(e.lead_id)
  }

  const monthDeals = deals.filter((d) => d.month === month)
  const p = plan.months[month]
  const { plan: planSum, isTotal } = planOf(p)

  // Menejerlar: faol menejerlar + shu oyda lidi, bitimi yoki rejasi borlar
  const emps = (empRes.data || []) as { id: string; full_name: string; role: string; is_active: boolean | null }[]
  const ids = new Set<string>()
  for (const e of emps) if (e.is_active !== false && ['manager', 'callcenter'].includes(String(e.role).toLowerCase())) ids.add(e.id)
  for (const l of monthLeads) if (l.assigned_to) ids.add(l.assigned_to)
  for (const d of monthDeals) if (d.lead.assigned_to) ids.add(d.lead.assigned_to)
  for (const id of Object.keys(p?.managers || {})) ids.add(id)
  const nameOf = new Map(emps.map((e) => [e.id, e.full_name]))
  const rows: ManagerStat[] = Array.from(ids).filter((id) => nameOf.has(id)).map((id) => {
    const own = monthDeals.filter((d) => d.lead.assigned_to === id)
    const leads = monthLeads.filter((l) => l.assigned_to === id)
    return {
      id, name: nameOf.get(id)!, plan: p?.managers?.[id] || 0,
      fact: own.reduce((s, d) => s + d.amount, 0),
      leads: leads.length, offers: leads.filter((l) => offered.has(l.id)).length, deals: own.length,
    }
  })
  // Biriktirilmagan lidlar ham ko'rinsin (aks holda jami bilan qatorlar yig'indisi mos kelmaydi)
  const unLeads = monthLeads.filter((l) => !l.assigned_to)
  const unDeals = monthDeals.filter((d) => !d.lead.assigned_to)
  if (unLeads.length || unDeals.length) {
    rows.push({
      id: null, name: 'Biriktirilmagan', plan: 0, fact: unDeals.reduce((s, d) => s + d.amount, 0),
      leads: unLeads.length, offers: unLeads.filter((l) => offered.has(l.id)).length, deals: unDeals.length,
    })
  }
  rows.sort((a, b) => (a.id === null ? 1 : b.id === null ? -1 : b.fact - a.fact || b.leads - a.leads || a.name.localeCompare(b.name)))

  const history = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5)).map((m) => ({
    month: m,
    plan: planOf(plan.months[m]).plan,
    fact: deals.filter((d) => d.month === m).reduce((s, d) => s + d.amount, 0),
  }))

  return {
    month,
    plan: planSum,
    planIsTotal: isTotal,
    fact: monthDeals.reduce((s, d) => s + d.amount, 0),
    deals: monthDeals.length,
    leads: monthLeads.length,
    offers: offered.size,
    history,
    managers: rows,
  }
}
