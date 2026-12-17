// Call center jamoasi (2026-12-12): rahbar(lar) va kunlik gaplashish maqsadi.
//
// Rahbar — alohida rol emas, crm_settings 'crm_team' dagi ro'yxat: xodim o'z rolida (odatda menejer) qoladi,
// ustiga «Rahbar paneli» (/leads/rahbar) ochiladi. Shu sabab bazada rol cheklovi o'zgarmaydi.
//
// Gaplashish: Moi zvonki qo'ng'iroqlari (calls, javob berilgan, duration soniya) — xodim + Toshkent kuni bo'yicha.
// Maqsaddan kam kun uchun menejer sabab yozadi (crm_day_notes, 10_crm_day_notes.sql).

import { getFileActor, serviceClient, type FileActor } from '@/lib/storage/access'
import { selectAll } from '@/lib/supabase/fetchAll'
import { seesAllLeads } from '@/lib/crm/leads'
import { crmWork, tashkentDateOf } from '@/lib/crm/obligations'

/**
 * KPI maqsadlari (SPEC 2-bo'lim): o1 — birinchi javob, daqiqa (kam bo'lgani yaxshi); o2 — SLA, %; o3 — bog'lanish, %;
 * o4 — Lid → Jarayon, %; o5 — O'ylab → Jarayon, %; o6 — muddati o'tgan (0); o7 — kunlik faollik, ta
 */
export type KpiTargets = { o1: number; o2: number; o3: number; o4: number; o5: number; o6: number; o7: number }
export const DEFAULT_KPI: KpiTargets = { o1: 15, o2: 90, o3: 70, o4: 15, o5: 30, o6: 0, o7: 40 }
/** Rahbarning maqsad taklifi — admin tasdiqlagach kuchga kiradi */
export type TargetProposal = { kpi: KpiTargets; talk_min: number; note: string | null; by: string; by_name: string | null; at: string }
export type CrmTeam = { supervisors: string[]; talk_min: number; kpi: KpiTargets; proposal: TargetProposal | null }
export const DEFAULT_TALK_MIN = 90
const UUID = /^[0-9a-f-]{36}$/i

export function normalizeCrmTeam(v: any): CrmTeam {
  const sup = Array.isArray(v?.supervisors) ? v.supervisors.map(String).filter((x: string) => UUID.test(x)) : []
  const talk = (x: unknown, def: number) => { const n = Math.floor(Number(x)); return x !== '' && x != null && Number.isFinite(n) && n >= 0 && n <= 600 ? n : def }
  const talk_min = talk(v?.talk_min, DEFAULT_TALK_MIN)
  const kpi = normalizeKpi(v?.kpi, DEFAULT_KPI)
  const p = v?.proposal
  const proposal: TargetProposal | null = p && UUID.test(String(p.by || '')) ? {
    kpi: normalizeKpi(p.kpi, kpi), talk_min: talk(p.talk_min, talk_min), note: p.note ? String(p.note).slice(0, 500) : null,
    by: String(p.by), by_name: p.by_name ? String(p.by_name).slice(0, 80) : null, at: String(p.at || new Date().toISOString()),
  } : null
  return { supervisors: Array.from(new Set(sup)).slice(0, 10) as string[], talk_min, kpi, proposal }
}

export function normalizeKpi(v: any, base: KpiTargets): KpiTargets {
  const kpi = { ...base }
  for (const k of Object.keys(DEFAULT_KPI) as (keyof KpiTargets)[]) {
    const n = Math.floor(Number(v?.[k]))
    if (Number.isFinite(n) && n >= 0 && n <= 1000 && v?.[k] !== '' && v?.[k] != null) kpi[k] = n
  }
  return kpi
}

export async function loadCrmTeam(): Promise<CrmTeam> {
  const { data } = await serviceClient().from('crm_settings').select('value').eq('key', 'crm_team').maybeSingle()
  return normalizeCrmTeam((data as { value?: unknown } | null)?.value)
}

/** Rahbar paneli: admin yoki ro'yxatdagi rahbar */
export async function supervisorAccess(a: FileActor | null): Promise<{ admin: boolean; supervisor: boolean } | null> {
  if (!a) return null
  if (seesAllLeads(a)) return { admin: true, supervisor: false }
  if (!a.employeeId) return null
  const team = await loadCrmTeam()
  return team.supervisors.includes(a.employeeId) ? { admin: false, supervisor: true } : null
}

const TZ = 5 * 3600_000
/** Toshkent kuni boshi (UTC ISO) */
export const dayStartIso = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - TZ).toISOString()
export const todayTashkent = () => tashkentDateOf(Date.now())
export const isWorkDay = (day: string) => crmWork().days.includes(new Date(`${day}T12:00:00Z`).getUTCDay())
export function addDays(day: string, n: number) {
  return new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
}

/** Jamoa qatorlari a'zolari (Analitikadagi jamoa qatori, crm_settings 'sales_plan' → rows): qator id → xodimlar */
export async function teamMembers(): Promise<Map<string, string[]>> {
  const { data } = await serviceClient().from('crm_settings').select('value').eq('key', 'sales_plan').maybeSingle()
  const rows = Array.isArray((data as any)?.value?.rows) ? (data as any).value.rows : []
  return new Map(rows.filter((r: any) => r && !r.test && r.id).map((r: any) => [String(r.id), (Array.isArray(r.members) ? r.members : []).map(String)]))
}

/** Gaplashish daqiqalari: xodim → kun → daqiqa (javob berilgan qo'ng'iroqlar) */
export async function talkMinutes(employeeIds: string[] | null, from: string, to: string) {
  const out = new Map<string, Map<string, number>>()
  const q = selectAll<any>((a, b) => {
    let r = serviceClient().from('calls').select('employee_id, started_at, duration, team:raw->>team')
      .eq('answered', true).gte('started_at', dayStartIso(from)).lt('started_at', dayStartIso(addDays(to, 1)))
    // Umumiy raqamdagi qo'ng'iroqlar (raw.team) ham olinadi — ular jamoaning HAR a'zosiga sanaladi (egasi qarori, 2026-12-12)
    if (employeeIds) r = r.or(`employee_id.in.(${(employeeIds.length ? employeeIds : ['00000000-0000-0000-0000-000000000000']).join(',')}),raw->>team.not.is.null`)
    return r.order('id').range(a, b)
  })
  const [{ data, error }, teams] = await Promise.all([q, teamMembers()])
  if (error) throw new Error(`calls: ${error.message}`)
  const only = employeeIds ? new Set(employeeIds) : null
  const sec = new Map<string, Map<string, number>>()
  for (const c of ((data || []) as unknown) as { employee_id: string | null; started_at: string; duration: number; team: string | null }[]) {
    const who = c.team ? teams.get(c.team) || [] : c.employee_id ? [c.employee_id] : []
    if (!who.length) continue
    const d = tashkentDateOf(Date.parse(c.started_at))
    for (const id of who) {
      if (only && !only.has(id)) continue
      const m = sec.get(id) || new Map<string, number>()
      m.set(d, (m.get(d) || 0) + (c.duration || 0))
      sec.set(id, m)
    }
  }
  sec.forEach((m, emp) => out.set(emp, new Map(Array.from(m, ([d, s]) => [d, Math.round(s / 60)]))))
  return out
}

/** Kompaniyada Moi zvonki ishlayaptimi: so'nggi 30 kunda kamida bitta qo'ng'iroq */
export async function callsActive(): Promise<boolean> {
  const { data } = await serviceClient().from('calls').select('id').gte('started_at', dayStartIso(addDays(todayTashkent(), -30))).limit(1)
  return Boolean(data?.length)
}

export type DayNote = { employee_id: string; day: string; talk_min: number; target_min: number; reason: string; note: string | null; created_at: string }

/** Sabablar. Jadval hali qo'yilmagan bo'lsa (10_crm_day_notes.sql) — null */
export async function dayNotes(employeeIds: string[] | null, from: string, to: string): Promise<DayNote[] | null> {
  let q = serviceClient().from('crm_day_notes').select('employee_id, day, talk_min, target_min, reason, note, created_at')
    .eq('kind', 'talk').gte('day', from).lte('day', to).order('day', { ascending: false }).limit(5000)
  if (employeeIds) q = q.in('employee_id', employeeIds.length ? employeeIds : ['00000000-0000-0000-0000-000000000000'])
  const { data, error } = await q
  if (error) return null
  return (data || []) as DayNote[]
}

/** Tayyor sabablar (menejer bittasini tanlaydi, xohlasa izoh qo'shadi) */
export const TALK_OTHER = 'Boşqa sabab'
export const TALK_REASONS = [
  'Lid kam keldi',
  'Mijozlar javob bermadi / telefonni kötarmadi',
  'Boşqa iş bilan band edim',
  'Texnik muammo (telefon, internet, Moi zvonki)',
  'Işda emas edim / keç keldim',
  TALK_OTHER,
] as const

/** Rahbar profilining interfeysdagi roli: menyu va yo'naltirishlar shunga qaraydi (bazadagi rol — 'manager' qoladi) */
export const SUPERVISOR_ROLE = 'cc_supervisor'

/**
 * Call center operatori (2026-12-15): lavozimi «Call center», bazada 'manager' (lidlar navbati, KPI, qo'ng'iroqlar shunga qaraydi),
 * menyusi esa faqat CRM: Lidlar, Mijozlar, Vazifalar, Nazorat; yana Darsliklar va Reyting. Moliya va Xodimlar unga yopiq
 */
export const OPERATOR_ROLE = 'cc_operator'
export const isOperatorPosition = (name: string | null | undefined) => String(name || '').trim().toLowerCase() === 'call center'

/** Xodim call center operatorimi (lavozimi «Call center») */
export async function isOperatorId(employeeId: string | null | undefined): Promise<boolean> {
  if (!employeeId) return false
  const { data } = await serviceClient().from('employees').select('position:employee_positions(name)').eq('id', employeeId).maybeSingle()
  return isOperatorPosition((data as any)?.position?.name)
}

/** Xodim call center rahbarimi (crm_settings 'crm_team') */
export async function isSupervisorId(employeeId: string | null | undefined): Promise<boolean> {
  if (!employeeId) return false
  return (await loadCrmTeam()).supervisors.includes(employeeId)
}

/**
 * Moliya API'lari uchun: call center rahbari bazada 'manager', lekin moliyaga kirmaydi — unga rol 'cc_supervisor'
 * bo'lib qaytadi va moliya yo'llaridagi rol ro'yxatlari uni rad etadi
 */
export async function getFinanceActor(): Promise<FileActor | null> {
  const a = await getFileActor()
  if (!a || String(a.role || '').toLowerCase() !== 'manager') return a
  if (await isSupervisorId(a.employeeId)) return { ...a, role: SUPERVISOR_ROLE }
  return (await isOperatorId(a.employeeId)) ? { ...a, role: OPERATOR_ROLE } : a
}
