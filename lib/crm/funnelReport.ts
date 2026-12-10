import { serviceClient } from '@/lib/storage/access'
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
export interface FunnelReportData {
  days: number
  from: string
  total: number
  wonSum: number
  openSum: number
  steps: FunnelStep[]
  stages: { key: LeadStage; label: string; count: number; sum: number }[]
  sources: FunnelRow[]
  managers: ManagerRow[]
  lostReasons: { label: string; count: number }[]
}

interface LeadRow {
  id: string; created_at: string; source: string | null; stage: LeadStage; result: string | null
  assigned_to: string | null; first_contact_at: string | null; order_id: string | null; reason_id: string | null
  request: { amount?: number | string } | null
}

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
    db.from('leads')
      .select('id, created_at, source, stage, result, assigned_to, first_contact_at, order_id, reason_id, request')
      .filter('line', line === 'uv' ? 'eq' : 'neq', 'uv').gte('created_at', from).order('created_at', { ascending: false }).limit(5000),
    db.from('employees').select('id, full_name'),
    db.from('lead_reasons').select('id, label'),
    getStageConfig(),
  ])
  if (leadsRes.error) throw new Error(leadsRes.error.message)
  const leads = (leadsRes.data || []) as LeadRow[]
  const empName = new Map((empRes.data || []).map((e: any) => [e.id as string, e.full_name as string]))
  const reasonLabel = new Map((reasonRes.data || []).map((r: any) => [r.id as string, r.label as string]))

  const total = leads.length
  const contacted = leads.filter((l) => l.first_contact_at || isWon(l) || l.stage !== 'new').length
  const progressed = leads.filter((l) => isWon(l) || l.stage === 'in_progress' || l.order_id).length
  const won = leads.filter(isWon)
  const open = leads.filter((l) => !isWon(l) && !isLost(l))

  const steps: FunnelStep[] = [
    { key: 'total', label: 'Kelgan lidlar', count: total },
    { key: 'contacted', label: 'Boğlanilgan', count: contacted },
    { key: 'progress', label: 'Jarayonga ötgan', count: progressed },
    // Buyurtma qöşimçasi yoqilgan kompaniyada — oraliq qadam: lidga buyurtma yozilgan
    ...(hasFeature('crm_orders') ? [{ key: 'ordered', label: 'Buyurtma yozilgan', count: leads.filter((l) => isWon(l) || l.order_id).length }] : []),
    { key: 'won', label: stageCfg.labels.won, count: won.length },
  ].map((s) => ({ ...s, share: pct(s.count, total) }))

  const stages = stageCfg.order.map((key) => {
    const items = open.filter((l) => l.stage === key)
    return { key, label: stageCfg.labels[key], count: items.length, sum: items.reduce((s, l) => s + amountOf(l), 0) }
  }).filter((s) => s.key !== 'lost' && s.key !== 'won')

  const lostMap = new Map<string, number>()
  for (const l of leads.filter(isLost)) {
    const label = (l.reason_id && reasonLabel.get(l.reason_id)) || 'Sabab körsatilmagan'
    lostMap.set(label, (lostMap.get(label) || 0) + 1)
  }

  return {
    days,
    from: from.slice(0, 10),
    total,
    wonSum: won.reduce((s, l) => s + amountOf(l), 0),
    openSum: open.reduce((s, l) => s + amountOf(l), 0),
    steps,
    stages,
    sources: group(leads, (l) => l.source || 'Körsatilmagan', (_n, _i, base) => base),
    managers: group<ManagerRow>(leads, (l) => (l.assigned_to && empName.get(l.assigned_to)) || 'Biriktirilmagan', (_n, items, base) => ({
      ...base,
      // Birinchi aloqagacha o'tgan vaqt (daqiqa, mediana)
      firstContactMin: median(items.filter((l) => l.first_contact_at).map((l) => Math.max(0, (new Date(l.first_contact_at!).getTime() - new Date(l.created_at).getTime()) / 60_000))),
    })),
    lostReasons: Array.from(lostMap.entries()).map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count),
  }
}
