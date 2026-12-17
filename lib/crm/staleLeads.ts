import { serviceClient } from '@/lib/storage/access'
import { selectAll } from '@/lib/supabase/fetchAll'
import { getStageConfig } from '@/lib/crm/stageConfig'
import { todayTashkent } from '@/lib/crm/team'
import type { LeadStage } from '@/lib/crm/stages'

// Sotuv 4 (2026-12-16): unutilgan lidlar — ochiq, lekin ular bilan hech kim ishlamayapti.
//  - "Qayta bog'lanish o'tib ketgan": belgilangan qayta aloqa sanasi bugundan oldin qolgan;
//  - "Harakatsiz": 7 kundan beri lidda hech narsa bo'lmagan (qo'ng'iroq, izoh, bosqich, mijoz yozgani).
// Buyurtmasi bor lid olinmaydi — u buyurtma bilan yuradi. Hech narsa yozmaydi.

export const IDLE_DAYS = 7
const OPEN_STAGES: LeadStage[] = ['new', 'no_answer', 'thinking', 'in_progress']
// Tizim o'zi yozadigan yozuvlar lidda ish qilinganini bildirmaydi
const SYSTEM_EVENTS = new Set(['reminder', 'violation', 'penalty_cancel'])

export interface StaleLead {
  id: string
  title: string
  stage: string
  stageLabel: string
  manager: string
  overdueDays: number | null
  idleDays: number
}
export interface StaleLeadsData { idleDays: number; total: number; overdue: number; idle: number; leads: StaleLead[] }

const fmtPhone = (p: string) => {
  const d = p.replace(/\D/g, '')
  return d.length === 12 && d.startsWith('998') ? `+998 ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8, 10)} ${d.slice(10)}` : p
}

export async function staleLeads(line: 'main' | 'uv' = 'main'): Promise<StaleLeadsData> {
  const db = serviceClient()
  const [leadsRes, empRes, stageCfg] = await Promise.all([
    selectAll<any>((a, b) => db.from('leads')
      .select('id, stage, phone, telegram, instagram, contact_raw, assigned_to, next_contact_at, updated_at, last_attempt_at, last_inbound_at, created_at')
      .is('archived_at', null).is('order_id', null).in('stage', OPEN_STAGES)
      .filter('line', line === 'uv' ? 'eq' : 'neq', 'uv').order('id').range(a, b)),
    db.from('employees').select('id, full_name'),
    getStageConfig(),
  ])
  if (leadsRes.error) throw new Error(leadsRes.error.message)
  const leads = (leadsRes.data || []) as any[]
  const empName = new Map((empRes.data || []).map((e: any) => [e.id as string, e.full_name as string]))

  // Lid tarixidagi oxirgi ish (tizim eslatmalarisiz)
  const lastEvent = new Map<string, number>()
  const ids = leads.map((l) => l.id as string)
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await selectAll<any>((a, b) => db.from('lead_events').select('lead_id, created_at, type').in('lead_id', ids.slice(i, i + 150))
      .order('created_at', { ascending: false }).order('id').range(a, b))
    if (error) throw new Error(error.message) // tarixsiz hamma lid «unutilgan» bo'lib ko'rinardi
    for (const e of (data || []) as { lead_id: string; created_at: string; type: string }[]) {
      if (SYSTEM_EVENTS.has(e.type) || lastEvent.has(e.lead_id)) continue
      lastEvent.set(e.lead_id, new Date(e.created_at).getTime())
    }
  }

  const now = Date.now()
  const today = todayTashkent()
  const dayMs = 86400_000
  const out: StaleLead[] = []
  for (const l of leads) {
    const last = Math.max(
      lastEvent.get(l.id) || 0,
      ...[l.last_attempt_at, l.last_inbound_at, l.created_at].filter(Boolean).map((x: string) => new Date(x).getTime()),
    )
    const idleDays = Math.floor((now - last) / dayMs)
    const next = l.next_contact_at ? String(l.next_contact_at).slice(0, 10) : null
    const overdueDays = next && next < today ? Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${next}T12:00:00Z`)) / dayMs) : null
    if (overdueDays == null && idleDays < IDLE_DAYS) continue
    out.push({
      id: l.id,
      title: l.phone ? fmtPhone(l.phone) : l.instagram ? `@${l.instagram}` : l.telegram ? `@${l.telegram}` : l.contact_raw || '—',
      stage: l.stage,
      stageLabel: stageCfg.labels[l.stage as LeadStage] || l.stage,
      manager: (l.assigned_to && empName.get(l.assigned_to)) || 'Biriktirilmagan',
      overdueDays,
      idleDays,
    })
  }
  // Menejer bo'yicha, ichida eng uzoq kutayotgani yuqorida
  out.sort((a, b) => a.manager.localeCompare(b.manager) || (b.overdueDays ?? -1) - (a.overdueDays ?? -1) || b.idleDays - a.idleDays)
  return {
    idleDays: IDLE_DAYS,
    total: out.length,
    overdue: out.filter((s) => s.overdueDays != null).length,
    idle: out.filter((s) => s.idleDays >= IDLE_DAYS).length,
    leads: out,
  }
}
