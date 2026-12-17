import { serviceClient } from '@/lib/storage/access'
import { selectAll } from '@/lib/supabase/fetchAll'
import { type LeadStage } from '@/lib/crm/stages'
import { getStageConfig } from '@/lib/crm/stageConfig'
import { hasFeature } from '@/lib/company/features'
import { syncCompanyFeatures } from '@/lib/company/configServer'

// Voronka hisoboti: tanlangan davrda KELGAN lidlar bo'yicha — qancha lid keldi, qanchasi bilan bog'lanildi,
// qanchasi jarayonga o'tdi va qanchasi buyurtma berdi (sotuv yopildi); manba, menejer va bekor sabablari kesimida.
// Hech narsa yozmaydi.

export interface FunnelStep { key: string; label: string; count: number; share: number }
export interface FunnelRow { name: string; leads: number; open: number; won: number; lost: number; wonSum: number; conversion: number }
export interface ManagerRow extends FunnelRow { firstContactMin: number | null }
/** Bosqichda turish (lead_events tarixidan): nechta lid shu bosqichga kirdi, qancha turdi, qayerga ketdi */
export interface StageFlow { key: string; label: string; entered: number; medianDays: number | null; movedOn: number; lost: number; still: number }
/** Lidga bog'langan buyurtmalar puli (Sotuv 2) */
export interface FunnelMoney { orders: number; ordered: number; paid: number; debt: number; cancelled: number }
export interface FunnelReportData {
  days: number
  from: string
  total: number
  wonCount: number
  wonShare: number
  wonSum: number
  openSum: number
  steps: FunnelStep[]
  flow: StageFlow[]
  money: FunnelMoney | null
  stages: { key: LeadStage; label: string; count: number; sum: number }[]
  sources: FunnelRow[]
  managers: ManagerRow[]
  lostReasons: LostReason[]
  /** Oyma-oy: kelgan lidlar va ulardan bekor qilinganlari (Sotuv 3) */
  lostMonths: { month: string; leads: number; lost: number; share: number }[]
}
/** Bekor sababi: qaysi bosqichdan, qaysi manba va menejerda ko'p (Sotuv 3) */
export interface LostReason {
  label: string; count: number; share: number
  fromStages: { label: string; count: number }[]
  sources: { label: string; count: number }[]
  managers: { label: string; count: number }[]
}

interface LeadRow {
  id: string; created_at: string; source: string | null; stage: LeadStage; result: string | null
  assigned_to: string | null; first_contact_at: string | null; order_id: string | null; reason_id: string | null
  request: { amount?: number | string } | null
}

interface OrderRow { id: string; status: string | null; total_amount: number | null; prepayment_amount: number | null; remaining_amount: number | null; remaining_paid: boolean | null }
interface EventRow { lead_id: string; created_at: string; type: string; to_stage: string | null }

const amountOf = (l: LeadRow) => Number(l.request?.amount) || 0
const isWon = (l: LeadRow) => l.result === 'won' || l.stage === 'won'
const isLost = (l: LeadRow) => !isWon(l) && l.stage === 'lost'
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0)
const median = (xs: number[]) => {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return Math.round(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2)
}

function group<T extends FunnelRow>(leads: LeadRow[], keyOf: (l: LeadRow) => string, make: (name: string, items: LeadRow[], base: FunnelRow) => T): T[] {
  const map = new Map<string, LeadRow[]>()
  for (const l of leads) {
    const k = keyOf(l)
    map.set(k, [...(map.get(k) || []), l])
  }
  return Array.from(map.entries())
    .map(([name, items]) => {
      const won = items.filter(isWon)
      const lost = items.filter(isLost)
      const base: FunnelRow = {
        name, leads: items.length, won: won.length, lost: lost.length, open: items.length - won.length - lost.length,
        wonSum: won.reduce((s, l) => s + amountOf(l), 0), conversion: pct(won.length, items.length),
      }
      return make(name, items, base)
    })
    .sort((a, b) => b.leads - a.leads)
}

export async function funnelReport(days: number, line: 'main' | 'uv' = 'main'): Promise<FunnelReportData> {
  const db = serviceClient()
  // Qöşimçalar (buyurtma qadami) — joriy kompaniya sozlamasidan
  await syncCompanyFeatures()
  const from = new Date(Date.now() - days * 86400_000).toISOString()
  const [leadsRes, empRes, reasonRes, stageCfg] = await Promise.all([
    selectAll<any>((a, b) => db.from('leads')
      .select('id, created_at, source, stage, result, assigned_to, first_contact_at, order_id, reason_id, request')
      .filter('line', line === 'uv' ? 'eq' : 'neq', 'uv').gte('created_at', from).order('created_at', { ascending: false }).order('id').range(a, b)),
    db.from('employees').select('id, full_name'),
    db.from('lead_reasons').select('id, label'),
    getStageConfig(),
  ])
  if (leadsRes.error) throw new Error(leadsRes.error.message)
  const leads = (leadsRes.data || []) as LeadRow[]
  const empName = new Map((empRes.data || []).map((e: any) => [e.id as string, e.full_name as string]))
  const reasonLabel = new Map((reasonRes.data || []).map((r: any) => [r.id as string, r.label as string]))
  const withOrders = hasFeature('crm_orders')

  // Lidga bog'langan buyurtmalar va bosqich tarixi — bo'laklab (so'rov manzili juda uzun bo'lmasin)
  const chunk = <T,>(xs: T[], n = 150) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n))
  const orderIds = Array.from(new Set(leads.map((l) => l.order_id).filter(Boolean))) as string[]
  const [orderParts, eventParts] = await Promise.all([
    withOrders
      ? Promise.all(chunk(orderIds).map((ids) => db.from('orders').select('id, status, total_amount, prepayment_amount, remaining_amount, remaining_paid').in('id', ids)))
      : Promise.resolve([]),
    Promise.all(chunk(leads.map((l) => l.id)).map((ids) => selectAll<any>((a, b) => db.from('lead_events').select('lead_id, created_at, type, to_stage')
      .in('lead_id', ids).in('type', ['created', 'repeat', 'stage', 'order_link', 'won']).order('created_at', { ascending: true }).order('id').range(a, b)))),
  ])
  const orders = new Map<string, OrderRow>()
  for (const r of orderParts) for (const o of ((r as any).data || []) as OrderRow[]) orders.set(o.id, o)
  const events = new Map<string, EventRow[]>()
  for (const r of eventParts) for (const e of ((r as any).data || []) as EventRow[]) events.set(e.lead_id, [...(events.get(e.lead_id) || []), e])
  const orderOf = (l: LeadRow) => (l.order_id ? orders.get(l.order_id) : undefined)
  const live = (o: OrderRow | undefined) => !!o && o.status !== 'cancelled'
  const paidOf = (o: OrderRow | undefined) => (live(o) ? Number(o!.prepayment_amount) || 0 : 0)

  const total = leads.length
  const contacted = leads.filter((l) => l.first_contact_at || isWon(l) || l.stage !== 'new').length
  const progressed = leads.filter((l) => isWon(l) || l.stage === 'in_progress' || l.order_id).length
  const won = leads.filter(isWon)
  const open = leads.filter((l) => !isWon(l) && !isLost(l))

  // Buyurtma qöşimçasi yoqilgan kompaniyada voronka pulgaça davom etadi: buyurtma → to'lov → töliq to'langan (Sotuv 2).
  // Yoqilmagan kompaniyada — avvalgidek "Buyurtma berdi" bilan tugaydi.
  const steps: FunnelStep[] = [
    { key: 'total', label: 'Kelgan lidlar', count: total },
    { key: 'contacted', label: 'Boğlanilgan', count: contacted },
    { key: 'progress', label: 'Jarayonga ötgan', count: progressed },
    ...(withOrders
      ? [
          { key: 'ordered', label: 'Buyurtma yozilgan', count: leads.filter((l) => isWon(l) || l.order_id).length },
          { key: 'paid', label: "Tölov qilgan", count: leads.filter((l) => paidOf(orderOf(l)) > 0).length },
          { key: 'paid_full', label: "Töliq tölangan", count: leads.filter((l) => live(orderOf(l)) && orderOf(l)!.remaining_paid).length },
        ]
      : [{ key: 'won', label: stageCfg.labels.won, count: won.length }]),
  ].map((s) => ({ ...s, share: pct(s.count, total) }))

  // Pul: lidlardan chiqqan buyurtmalar (bekor qilinganlari alohida)
  let money: FunnelMoney | null = null
  if (withOrders) {
    const linked = leads.map(orderOf).filter(Boolean) as OrderRow[]
    const alive = linked.filter((o) => live(o))
    money = {
      orders: alive.length,
      ordered: alive.reduce((s, o) => s + (Number(o.total_amount) || 0), 0),
      paid: alive.reduce((s, o) => s + (Number(o.prepayment_amount) || 0), 0),
      debt: alive.reduce((s, o) => s + (o.remaining_paid ? 0 : Math.max(0, Number(o.remaining_amount) || 0)), 0),
      cancelled: linked.length - alive.length,
    }
  }

  // Bosqichda turish: har lidning bosqich tarixi (kelgan → … → hozirgi). Tarixi yo'q lid — "Yangi"dan boshlangan deb olinadi
  const now = Date.now()
  const agg = new Map<string, { entered: number; days: number[]; movedOn: number; lost: number; still: number }>()
  const lostFrom = new Map<string, string>() // lid → bekor qilinishidan oldingi bosqich
  for (const l of leads) {
    const path: { stage: string; at: number }[] = [{ stage: 'new', at: new Date(l.created_at).getTime() }]
    for (const e of events.get(l.id) || []) {
      const to = e.type === 'won' ? 'won' : e.to_stage
      if (!to) continue
      const at = new Date(e.created_at).getTime()
      if (e.type === 'created') { path[0] = { stage: to, at }; continue }
      if (to !== path[path.length - 1].stage) path.push({ stage: to, at })
    }
    const li = path.map((p) => p.stage).lastIndexOf('lost')
    if (isLost(l)) lostFrom.set(l.id, li > 0 ? path[li - 1].stage : '')
    // Lid bir bosqichga qayta kirsa (masalan, qayta murojaat → "Yangi"), u bir marta sanaladi: vaqt qo'shiladi,
    // natija esa shu bosqichdan oxirgi chiqishi bo'yicha olinadi
    const per = new Map<string, { days: number; outcome: 'moved' | 'lost' | 'still' | null }>()
    path.forEach((seg, i) => {
      if (seg.stage === 'won' || seg.stage === 'lost') return
      const cur = per.get(seg.stage) || { days: 0, outcome: null }
      const next = path[i + 1]
      if (next) {
        cur.days += (next.at - seg.at) / 86400_000
        cur.outcome = next.stage === 'lost' ? 'lost' : 'moved'
      } else {
        cur.days += (now - seg.at) / 86400_000
        cur.outcome = isLost(l) || isWon(l) ? null : 'still'
      }
      per.set(seg.stage, cur)
    })
    per.forEach((v, stage) => {
      const a = agg.get(stage) || { entered: 0, days: [], movedOn: 0, lost: 0, still: 0 }
      a.entered++
      a.days.push(v.days)
      if (v.outcome === 'moved') a.movedOn++
      else if (v.outcome === 'lost') a.lost++
      else if (v.outcome === 'still') a.still++
      agg.set(stage, a)
    })
  }
  const flowOrder = [...stageCfg.order.filter((k) => k !== 'won' && k !== 'lost'), ...Array.from(agg.keys()).filter((k) => !stageCfg.order.includes(k as LeadStage))]
  const flow: StageFlow[] = flowOrder.filter((k) => agg.has(k)).map((key) => {
    const a = agg.get(key)!
    const md = a.days.length ? [...a.days].sort((x, y) => x - y)[Math.floor(a.days.length / 2)] : null
    return { key, label: stageCfg.labels[key as LeadStage] || key, entered: a.entered, medianDays: md == null ? null : Math.round(md * 10) / 10, movedOn: a.movedOn, lost: a.lost, still: a.still }
  })

  const stages = stageCfg.order.map((key) => {
    const items = open.filter((l) => l.stage === key)
    return { key, label: stageCfg.labels[key], count: items.length, sum: items.reduce((s, l) => s + amountOf(l), 0) }
  }).filter((s) => s.key !== 'lost' && s.key !== 'won')

  // Yo'qotish tahlili: sabab → qaysi bosqichdan, qaysi manba va menejerda
  const lostLeads = leads.filter(isLost)
  const top = (xs: string[], n = 3) => {
    const m = new Map<string, number>()
    for (const x of xs) m.set(x, (m.get(x) || 0) + 1)
    return Array.from(m.entries()).map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count).slice(0, n)
  }
  const stageName = (k: string) => (k ? stageCfg.labels[k as LeadStage] || k : 'Nomaʼlum')
  const byReason = new Map<string, LeadRow[]>()
  for (const l of lostLeads) {
    const label = (l.reason_id && reasonLabel.get(l.reason_id)) || 'Sabab körsatilmagan'
    byReason.set(label, [...(byReason.get(label) || []), l])
  }
  const lostReasons: LostReason[] = Array.from(byReason.entries()).map(([label, items]) => ({
    label, count: items.length, share: pct(items.length, lostLeads.length),
    fromStages: top(items.map((l) => stageName(lostFrom.get(l.id) || ''))),
    sources: top(items.map((l) => l.source || 'Körsatilmagan'), 2),
    managers: top(items.map((l) => (l.assigned_to && empName.get(l.assigned_to)) || 'Biriktirilmagan'), 2),
  })).sort((a, b) => b.count - a.count)

  // Oyma-oy (lid kelgan oy bo'yicha, Toshkent vaqti)
  const monthOf = (iso: string) => new Date(new Date(iso).getTime() + 5 * 3600_000).toISOString().slice(0, 7)
  const months = new Map<string, { leads: number; lost: number }>()
  for (const l of leads) {
    const m = months.get(monthOf(l.created_at)) || { leads: 0, lost: 0 }
    m.leads++
    if (isLost(l)) m.lost++
    months.set(monthOf(l.created_at), m)
  }
  const lostMonths = Array.from(months.entries()).sort(([a], [b]) => a.localeCompare(b))
    .map(([month, m]) => ({ month, leads: m.leads, lost: m.lost, share: pct(m.lost, m.leads) }))

  return {
    days,
    from: from.slice(0, 10),
    total,
    wonCount: won.length,
    wonShare: pct(won.length, total),
    wonSum: won.reduce((s, l) => s + amountOf(l), 0),
    openSum: open.reduce((s, l) => s + amountOf(l), 0),
    steps,
    flow,
    money,
    stages,
    sources: group(leads, (l) => l.source || 'Körsatilmagan', (_n, _i, base) => base),
    managers: group<ManagerRow>(leads, (l) => (l.assigned_to && empName.get(l.assigned_to)) || 'Biriktirilmagan', (_n, items, base) => ({
      ...base,
      // Birinchi aloqagacha o'tgan vaqt (daqiqa, mediana)
      firstContactMin: median(items.filter((l) => l.first_contact_at).map((l) => Math.max(0, (new Date(l.first_contact_at!).getTime() - new Date(l.created_at).getTime()) / 60_000))),
    })),
    lostReasons,
    lostMonths,
  }
}
