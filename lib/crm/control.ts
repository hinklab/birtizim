import 'server-only'
import { serviceClient } from '@/lib/storage/access'
import { selectAll } from '@/lib/supabase/fetchAll'
import { leadEvent, withStageSince, withTaskInfo } from '@/lib/crm/leads'
import {
  isWorkDate, leadObligations, reminderTimes, tashkentDateOf, violationAt, workDayEnd, type ObligationKind,
} from '@/lib/crm/obligations'
import { formatDayTime } from '@/lib/utils/format'
import { insertStaffNotifications } from '@/lib/crm/staffTelegram'
import { syncCompanyFeatures } from '@/lib/company/configServer'
import { getStageConfig } from '@/lib/crm/stageConfig'

// CRM nazorati (docs/REJA-CRM-nazorat.md): eslatmalar (2-bosqiç) va qoidabuzarlik/kunlik jarima (3-bosqiç).
// /api/crm/tick (pg_cron, har 5 daqiqa, ish vaqtida) şu yerdagi funksiyalarni çaqiradi; GET — admin sinovi (yozmaydi).

export type PenaltySettings = {
  /** Jarima umuman yoziladimi (öçiq — faqat eslatmalar) */
  enabled: boolean
  test_mode: boolean
  notify_manager: boolean
  amounts: Record<ObligationKind, number>
  max_days: number
  daily_cap: number
  monthly_cap: number
}
export const DEFAULT_PENALTY_SETTINGS: PenaltySettings = {
  enabled: true,
  test_mode: true,
  notify_manager: true,
  // stage_stale — qo'shimcha bosqich muddati: standart jarimasiz (faqat eslatma), admin xohlasa summa qo'yadi
  amounts: { first_contact: 20000, retry: 10000, decide: 10000, follow_up: 20000, write_order: 20000, reply: 10000, stage_stale: 0 },
  max_days: 5,
  daily_cap: 100000,
  monthly_cap: 500000,
}

const int = (v: unknown, def: number) => {
  const n = Math.floor(Number(v))
  return Number.isFinite(n) && n >= 0 ? n : def
}
/** Bazadagi (yoki brauzer yuborgan) qiymatni tekşirib, töla sozlamaga aylantirish */
export function normalizePenaltySettings(v: any): PenaltySettings {
  const d = DEFAULT_PENALTY_SETTINGS
  const a = (v?.amounts || {}) as Record<string, unknown>
  return {
    enabled: v?.enabled !== false,
    test_mode: v?.test_mode !== false,
    notify_manager: v?.notify_manager !== false,
    amounts: Object.fromEntries((Object.keys(d.amounts) as ObligationKind[]).map((k) => [k, int(a[k], d.amounts[k])])) as PenaltySettings['amounts'],
    max_days: Math.max(1, int(v?.max_days, d.max_days)),
    daily_cap: int(v?.daily_cap, d.daily_cap),
    monthly_cap: int(v?.monthly_cap, d.monthly_cap),
  }
}

export async function loadPenaltySettings(): Promise<PenaltySettings> {
  const { data } = await serviceClient().from('crm_settings').select('value').eq('key', 'penalties').maybeSingle()
  return normalizePenaltySettings((data as { value?: unknown } | null)?.value)
}

/** Shu kuni ishda bo'lmagan xodimlar (ta'til, kasal) */
export async function employeesOffOn(day: string): Promise<Set<string>> {
  const { data, error } = await serviceClient().from('employee_days_off').select('employee_id').lte('from_date', day).gte('to_date', day)
  if (error) return new Set()
  return new Set(((data || []) as { employee_id: string }[]).map((r) => r.employee_id))
}

const LEAD_FIELDS = 'id, stage, substage, archived_at, created_at, last_inbound_at, updated_at, attempts, last_attempt_at, next_contact_at, order_id, ' +
  'messages, bot_paused_until, manychat_contact_id, assigned_to, phone, instagram, telegram, contact_raw, assignee:employees!assigned_to(full_name)'
const fmtPhone = (p: string) => p.replace(/^\+998(\d{2})(\d{3})(\d{2})(\d{2})$/, '+998 $1 $2 $3 $4')
const som = (n: number) => `${n.toLocaleString('ru-RU').replace(/,/g, ' ')} söm`

type ControlLead = Record<string, any>
/** Faol lidlar (arxivsiz) — bosqiçga tuşgan vaqti bilan */
export async function loadControlLeads(): Promise<ControlLead[]> {
  // Majburiyat qoidalari kompaniya qöşimçasiga boğliq (buyurtma yoziş yoki keyingi qadam) — joriy sozlamadan
  await syncCompanyFeatures()
  // Faqat asosiy lidlar: UV lidlari (2026-12-07) menejerlar nazorati va jarimalariga kirmaydi
  const { data, error } = await selectAll<any>((a, b) => serviceClient().from('leads').select(LEAD_FIELDS).neq('line', 'uv').is('archived_at', null).order('id').range(a, b))
  if (error) throw new Error(error.message)
  // Qöşimça bosqiç nomi va eslatma muddati — server modulida brauzer sozlamasi yöq, şuning uçun har lidga qöşiladi
  const cfg = await getStageConfig()
  const rows = ((data || []) as ControlLead[]).map((l) => {
    const c = l.substage ? cfg.custom.find((x) => x.key === l.substage && x.base === l.stage) : null
    return { ...l, stage_custom: c ? { label: c.label, days: c.days ?? null } : null }
  })
  return withTaskInfo(await withStageSince(rows))
}
const whoOf = (l: ControlLead) => (l.phone ? fmtPhone(l.phone) : l.instagram ? `@${l.instagram}` : l.telegram ? `@${l.telegram}` : l.contact_raw || 'Lid')
const okey = (leadId: string, kind: string, due: string | number) => `${leadId}|${kind}|${new Date(due).getTime()}`

// ───────────────────────────── Eslatmalar ─────────────────────────────

export type PlannedReminder = {
  leadId: string; kind: ObligationKind; label: string; due: string; level: 1 | 2
  assignedTo: string | null; assignee: string | null; who: string
}

/** Hozir vaqti kelgan eslatmalar (har majburiyat bo'yiça — eng yuqori daraja) */
export function planReminders(leads: ControlLead[], now: number): PlannedReminder[] {
  const out: PlannedReminder[] = []
  for (const l of leads) {
    for (const o of leadObligations(l as any, now)) {
      const due = reminderTimes(o).filter((t) => t.at <= now)
      if (!due.length) continue
      out.push({
        leadId: l.id, kind: o.kind, label: o.label, due: new Date(o.due).toISOString(),
        level: Math.max(...due.map((t) => t.level)) as 1 | 2,
        assignedTo: l.assigned_to ?? null, assignee: l.assignee?.full_name ?? null, who: whoOf(l),
      })
    }
  }
  return out
}

type Staff = { everyone: string[]; admins: string[]; names: Map<string, string> }
async function loadStaff(): Promise<Staff> {
  const { data } = await serviceClient().from('employees').select('id, role, full_name').in('role', ['manager', 'admin']).eq('is_active', true)
  const rows = (data || []) as { id: string; role: string; full_name: string }[]
  return { everyone: rows.map((e) => e.id), admins: rows.filter((e) => e.role === 'admin').map((e) => e.id), names: new Map(rows.map((e) => [e.id, e.full_name])) }
}

/** Eslatmalarni yuboriş (takrorsiz — crm_reminders). Mas'ul ta'tilda — 1-daraja adminlarga */
export async function sendReminders(planned: PlannedReminder[], off: Set<string>, staff?: Staff) {
  if (!planned.length) return { sent: 0, notifications: 0 }
  const db = serviceClient()
  const { data: inserted, error } = await db.from('crm_reminders')
    .upsert(planned.map((p) => ({ lead_id: p.leadId, kind: p.kind, due: p.due, level: p.level, recipient_id: p.assignedTo })),
      { onConflict: 'lead_id,kind,due,level', ignoreDuplicates: true })
    .select('lead_id, kind, due, level')
  if (error) throw new Error(`crm_reminders: ${error.message}`)
  const fresh = new Set(((inserted || []) as any[]).map((r) => `${okey(r.lead_id, r.kind, r.due)}|${r.level}`))
  const toSend = planned.filter((p) => fresh.has(`${okey(p.leadId, p.kind, p.due)}|${p.level}`))
  if (!toSend.length) return { sent: 0, notifications: 0 }
  const st = staff ?? await loadStaff()

  const rows: Record<string, unknown>[] = []
  for (const p of toSend) {
    const body = `${p.who}\nMuddat: ${formatDayTime(p.due)}`
    const base = { order_id: null, kind: 'lead', track: `lead:${p.leadId}`, urgency: 'urgent' }
    const away = Boolean(p.assignedTo && off.has(p.assignedTo))
    if (p.level === 1) {
      if (!p.assignedTo) {
        for (const rid of st.everyone) rows.push({ ...base, recipient_id: rid, title: `Eslatma: ${p.label} — mas'ul yöq`, body })
      } else if (away) {
        for (const rid of st.admins) rows.push({ ...base, recipient_id: rid, title: `Eslatma: ${p.label} — ${p.assignee || "mas'ul"} ishda emas`, body })
      } else {
        rows.push({ ...base, recipient_id: p.assignedTo, title: `Eslatma: ${p.label}`, body })
      }
    } else {
      if (p.assignedTo && !away) rows.push({ ...base, recipient_id: p.assignedTo, title: `Kechikdi: ${p.label}`, body })
      for (const rid of st.admins.filter((a) => a !== p.assignedTo)) {
        rows.push({ ...base, recipient_id: rid, title: `Kechikiş — ${p.assignee || "mas'ul yöq"}${away ? ' (ishda emas)' : ''}: ${p.label}`, body })
      }
    }
  }
  // Saytda va Telegram'da (5-bosqiç)
  await insertStaffNotifications(rows as any)
  await Promise.all(toSend.map((p) => leadEvent({
    leadId: p.leadId, type: 'reminder',
    note: `${p.label} — muddat ${formatDayTime(p.due)}${p.level === 2 ? '; kechikdi, adminga ham xabar berildi' : ''}`,
    details: { kind: p.kind, level: p.level, due: p.due, to: p.assignedTo },
  })))
  return { sent: toSend.length, notifications: rows.length }
}

// ───────────────────────────── Jarimalar ─────────────────────────────

export type PlannedPenalty = {
  leadId: string; employeeId: string; employee: string | null; kind: ObligationKind; label: string; who: string
  due: string; day: string; dayNo: number; amount: number; test: boolean
}

/**
 * Bugungi jarimalar. Şartlar (REJA 3–4-bölim): majburiyat oçiq; qoidabuzarlik vaqti kelgan (1-kun) yoki keyingi ish kuni
 * oxiri (19:00) ötgan; mas'ul bor va bugun ishda; shu majburiyat bo'yiça ESLATMA YUBORILGAN; kunlar soni ≤ max_days;
 * kunlik/oylik çegaradan oşsa — summa kamayadi (0 gaça, qoidabuzarlik baribir yoziladi)
 */
export async function planPenalties(leads: ControlLead[], now: number, s: PenaltySettings, off: Set<string>): Promise<PlannedPenalty[]> {
  // Jarima öçirilgan (kompaniya sozlamasi, 2026-12-12) — eslatmalar ishlayveradi, jarima yozilmaydi
  if (!s.enabled) return []
  const today = tashkentDateOf(now)
  if (!isWorkDate(today)) return []
  const cands: (PlannedPenalty & { key: string })[] = []
  for (const l of leads) {
    if (!l.assigned_to || off.has(l.assigned_to)) continue
    for (const o of leadObligations(l as any, now)) {
      const va = violationAt(o)
      if (now < va) continue
      const day1 = tashkentDateOf(va)
      if (!(today === day1 || (today > day1 && now >= workDayEnd(today)))) continue
      const due = new Date(o.due).toISOString()
      cands.push({
        key: okey(l.id, o.kind, due), leadId: l.id, employeeId: l.assigned_to, employee: l.assignee?.full_name ?? null,
        kind: o.kind, label: o.label, who: whoOf(l), due, day: today, dayNo: 1, amount: s.amounts[o.kind] ?? 0, test: s.test_mode,
      })
    }
  }
  if (!cands.length) return []
  const db = serviceClient()
  const leadIds = Array.from(new Set(cands.map((c) => c.leadId)))
  const monthStart = `${today.slice(0, 7)}-01`
  const [{ data: rem }, { data: prev }, { data: spent }] = await Promise.all([
    db.from('crm_reminders').select('lead_id, kind, due').in('lead_id', leadIds),
    db.from('crm_penalties').select('lead_id, kind, due, day').in('lead_id', leadIds),
    db.from('crm_penalties').select('employee_id, day, amount').in('employee_id', Array.from(new Set(cands.map((c) => c.employeeId))))
      .eq('status', 'active').gte('day', monthStart),
  ])
  const reminded = new Set(((rem || []) as any[]).map((r) => okey(r.lead_id, r.kind, r.due)))
  const days = new Map<string, string[]>()
  for (const p of (prev || []) as any[]) {
    const k = okey(p.lead_id, p.kind, p.due)
    days.set(k, [...(days.get(k) || []), String(p.day)])
  }
  const daySum = new Map<string, number>(), monthSum = new Map<string, number>()
  for (const r of (spent || []) as { employee_id: string; day: string; amount: number }[]) {
    monthSum.set(r.employee_id, (monthSum.get(r.employee_id) || 0) + (Number(r.amount) || 0))
    if (String(r.day) === today) daySum.set(r.employee_id, (daySum.get(r.employee_id) || 0) + (Number(r.amount) || 0))
  }

  const out: PlannedPenalty[] = []
  for (const c of cands.sort((a, b) => a.due.localeCompare(b.due))) {
    if (!reminded.has(c.key)) continue                       // eslatmasiz jarima yöq
    const had = days.get(c.key) || []
    if (had.includes(today)) continue                         // bugungisi allaqaçon yozilgan
    if (had.length >= s.max_days) continue                    // shu majburiyat bo'yiça kunlar tugadi
    const d = daySum.get(c.employeeId) || 0, m = monthSum.get(c.employeeId) || 0
    // Çegara 0 — çeklovsiz
    const dayCap = s.daily_cap > 0 ? s.daily_cap : Infinity, monthCap = s.monthly_cap > 0 ? s.monthly_cap : Infinity
    const amount = Math.max(0, Math.min(c.amount, dayCap - d, monthCap - m))
    daySum.set(c.employeeId, d + amount); monthSum.set(c.employeeId, m + amount)
    const { key: _key, ...rest } = c
    out.push({ ...rest, dayNo: had.length + 1, amount })
  }
  return out
}

/** Jarimalarni yoziş (takrorsiz), aloqa tarixiga "Qoidabuzarlik", menejerga bildirişnoma */
export async function recordPenalties(planned: PlannedPenalty[], s: PenaltySettings) {
  if (!planned.length) return { recorded: 0 }
  const db = serviceClient()
  const { data: inserted, error } = await db.from('crm_penalties').upsert(planned.map((p) => ({
    lead_id: p.leadId, employee_id: p.employeeId, kind: p.kind, label: p.label, lead_title: p.who,
    due: p.due, day: p.day, day_no: p.dayNo, amount: p.amount, test: p.test,
  })), { onConflict: 'lead_id,kind,due,day', ignoreDuplicates: true }).select('lead_id, kind, due, day')
  if (error) throw new Error(`crm_penalties: ${error.message}`)
  const fresh = new Set(((inserted || []) as any[]).map((r) => `${okey(r.lead_id, r.kind, r.due)}|${r.day}`))
  const done = planned.filter((p) => fresh.has(`${okey(p.leadId, p.kind, p.due)}|${p.day}`))
  const text = (p: PlannedPenalty) => `${p.label} — ${p.dayNo}-kun, ${som(p.amount)}${p.test ? ' (sinov, ushlanmaydi)' : ''}`
  await Promise.all(done.map((p) => leadEvent({
    leadId: p.leadId, type: 'violation', note: `${text(p)}; muddat ${formatDayTime(p.due)}`,
    details: { kind: p.kind, due: p.due, day: p.day, day_no: p.dayNo, amount: p.amount, test: p.test, employee: p.employeeId },
  })))
  if (s.notify_manager && done.length) {
    await insertStaffNotifications(done.map((p) => ({
      recipient_id: p.employeeId, order_id: null, kind: 'lead', track: `lead:${p.leadId}`, urgency: 'urgent',
      title: `${p.test ? 'Jarima (sinov)' : 'Jarima'}: ${p.label}`, body: `${p.who}\n${text(p)}`,
    })))
  }
  return { recorded: done.length }
}
