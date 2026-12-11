// CRM nazorati, 1-bosqich (docs/REJA-CRM-nazorat.md 3-bölim): har lid bo'yiça menejerning majburiyati va muddati.
// Bazaga yozilmaydi — lid holatidan hisoblanadi (bosqiç, uriniş vaqti, aloqa sanasi, suhbatdagi oxirgi xabar), şuning uçun
// brauzer (karta, "Bugungi ishlar") va keyingi bosqiçlar (eslatma, jarima — server) bir xil qoidadan foydalanadi.
// Vaqtlar ISH VAQTI bo'yiça: kechasi yoki dam olish kuni kelgan lidning muddati keyingi ish kuni boşidan sanaladi (ish vaqti — kompaniya sozlamasi).
// Brauzer va server uçun umumiy (server-only emas).

import { LEAD_RULES, customStageOfLead } from '@/lib/crm/stages'
import { hasFeature } from '@/lib/company/features'

/** Ish vaqti (Toshkent, UTC+5, yozgi vaqt yöq) */
export interface CrmWork {
  /** Hafta kunlari: 0 — yakşanba, 1 — duşanba … 6 — şanba */
  days: number[]
  startHour: number
  endHour: number
}
/** Standart: Du–Sh 09:00–19:00. Kompaniya özi o'zgartiradi (Sozlamalar → CRM nazorati) — crm_settings kalit 'crm_work' */
export const DEFAULT_CRM_WORK: CrmWork = { days: [1, 2, 3, 4, 5, 6], startHour: 9, endHour: 19 }

/** Bazadan yoki brauzerdan kelgan qiymatni tekshiradi: notöğri bölsa — standart */
export function normalizeCrmWork(raw: unknown): CrmWork {
  const v = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const days = Array.isArray(v.days)
    ? Array.from(new Set(v.days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))).sort((a, b) => a - b)
    : []
  const start = Number(v.startHour), end = Number(v.endHour)
  if (!days.length || !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 24 || end - start < 1) return DEFAULT_CRM_WORK
  return { days, startHour: start, endHour: end }
}

// Joriy kompaniya ish vaqti. Brauzerda — lidlar/sozlama kelganda; serverda — syncCompanyFeatures() (hisob-kitobdan oldin)
let work: CrmWork = DEFAULT_CRM_WORK
export function setCrmWork(raw: unknown) { work = normalizeCrmWork(raw) }
export const crmWork = (): CrmWork => work
/** Bir ish kuni, daqiqada */
const workDayMin = () => (work.endHour - work.startHour) * 60

/** Majburiyat muddatlari (ish daqiqalarida) — REJA-CRM-nazorat.md 3-bölim jadvali */
export const OBLIGATION_RULES = {
  /** Yangi sörov: birinçi aloqa va natija */
  firstContactMin: LEAD_RULES.firstContactMinutes,
  /** Kötarmadi: keyingi uriniş */
  retryMin: 3 * 60,
  /** 3 uriniştan keyin qaror (Bekor / Öylab köraman / boşqa) va Jarayon: keyingi qadam — 1 ish kuni (workDayMin) */
  /** Mijoz yozdi — javob */
  replyMin: 30,
  /** Mijozning shundan eski xabari javob majburiyati emas (Telegram/Instagram 24 soatdan keyin yozişga ruxsat bermaydi) */
  replyWindowHours: 24,
} as const

const TZ = 5 * 3600_000
const HOUR = 3600_000
const DAY = 86_400_000

/** Toshkent kunining boshi (00:00) — UTC millisekundda */
const dayStartOf = (ms: number) => {
  const d = new Date(ms + TZ)
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - TZ
}
const isWorkDay = (ms: number) => work.days.includes(new Date(ms + TZ).getUTCDay())

/** Ish vaqtiga tögrilaş: ish vaqtida bo'lsa — öziga, aks holda keyingi ish kunining boşiga */
export function alignToWork(ms: number): number {
  let t = ms
  for (let i = 0; i < 15; i++) {
    const ds = dayStartOf(t)
    const ws = ds + work.startHour * HOUR
    const we = ds + work.endHour * HOUR
    if (isWorkDay(t)) {
      if (t < ws) return ws
      if (t < we) return t
    }
    t = ds + DAY + work.startHour * HOUR
  }
  return t
}

/** Ish vaqti bo'yiça N daqiqa qöşiş (tunlar va dam olish kunlari sanalmaydi) */
export function addWorkMinutes(fromMs: number, minutes: number): number {
  let t = alignToWork(fromMs)
  let left = minutes * 60_000
  for (let i = 0; i < 30; i++) {
    const we = dayStartOf(t) + work.endHour * HOUR
    if (t + left <= we) return t + left
    left -= we - t
    t = alignToWork(we)
  }
  return t + left
}

/** 'YYYY-MM-DD' (Toshkent) kunining ish oxiri */
export function workDayEnd(day: string): number {
  const [y, m, d] = day.split('-').map(Number)
  return Date.UTC(y, m - 1, d) - TZ + work.endHour * HOUR
}

export type ObligationKind = 'first_contact' | 'retry' | 'decide' | 'follow_up' | 'write_order' | 'reply' | 'stage_stale'
export type Obligation = {
  kind: ObligationKind
  /** Karta va ro'yxat uçun qisqa matn */
  label: string
  /** Muddat boşlangan vaqt (ms) */
  start: number
  /** Muddat (ms) */
  due: number
  channel?: 'telegram' | 'instagram'
}
export type ObligationState = 'ok' | 'soon' | 'overdue'

type Msg = { text?: string; at?: string; from?: 'client' | 'bot' | 'manager'; channel?: 'telegram' | 'instagram' }
/** Hisob uçun kerakli lid maydonlari */
export type ObligationLead = {
  stage: string
  archived_at?: string | null
  created_at: string
  last_inbound_at?: string | null
  updated_at?: string | null
  /** Lid joriy bosqiçga qaçon tuşgan (server lead_events'dan qöşadi) */
  stage_since?: string | null
  attempts?: number | null
  last_attempt_at?: string | null
  next_contact_at?: string | null
  order_id?: string | null
  substage?: string | null
  /** Qo'shimcha bosqich (nomi va eslatma muddati, ish kuni). Server qo'shadi; brauzerda joriy sozlamadan olinadi */
  stage_custom?: { label: string; days: number | null } | null
  /** Eng yaqin oçiq vazifa muddati va oxirgi bajarilgan vazifa vaqti (server qöşadi) */
  open_task_due?: string | null
  task_done_at?: string | null
  messages?: Msg[] | null
  bot_paused_until?: string | null
  manychat_contact_id?: string | null
}

const ms = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : NaN)
const first = (...v: number[]) => v.find((x) => Number.isFinite(x)) ?? Date.now()

/** Lidning hozirgi majburiyatlari (arxivdagi lid — yöq) */
export function leadObligations(l: ObligationLead, now = Date.now()): Obligation[] {
  if (l.archived_at) return []
  const out: Obligation[] = []
  const since = first(ms(l.stage_since), ms(l.updated_at), ms(l.created_at))

  if (l.stage === 'new') {
    const start = first(ms(l.stage_since), ms(l.created_at))
    out.push({ kind: 'first_contact', label: 'Aloqa va natija', start, due: addWorkMinutes(start, OBLIGATION_RULES.firstContactMin) })
  } else if (l.stage === 'no_answer') {
    const start = first(ms(l.last_attempt_at), since)
    const attempts = Number(l.attempts) || 0
    if (attempts >= LEAD_RULES.maxAttempts) {
      out.push({ kind: 'decide', label: `${attempts} uriniş — qaror`, start, due: addWorkMinutes(start, workDayMin()) })
    } else {
      out.push({ kind: 'retry', label: `${attempts + 1}-uriniş`, start, due: addWorkMinutes(start, OBLIGATION_RULES.retryMin) })
    }
  } else if (l.stage === 'thinking' && l.next_contact_at) {
    const due = workDayEnd(l.next_contact_at)
    out.push({ kind: 'follow_up', label: 'Qayta aloqa', start: due - workDayMin() * 60_000, due })
  } else if (hasFeature('crm_orders') && l.stage === 'in_progress' && !l.order_id && !l.substage) {
    // Buyurtma qöşimçasi yoqilgan kompaniya: kelişilgan lidga 1 ish kuni içida buyurtma yozilişi kerak
    out.push({ kind: 'write_order', label: 'Buyurtma yoziş', start: since, due: addWorkMinutes(since, workDayMin()) })
  } else if (l.stage === 'in_progress' && !l.order_id && !l.substage && !l.open_task_due) {
    // "Jarayon"dagi lid egasiz qolmasin: keyingi qadam (muddatli vazifa) yoki natija bölişi kerak. Oçiq vazifa bor — majburiyat yöq
    // (vazifaning öz muddati bor); vazifa bajarilgaç — muddat şundan qayta sanaladi.
    // Qöşimça bosqiçda (taklif, şartnoma ...) lid ataylab turibdi — muddat yurmaydi.
    // Tur kaliti 'write_order' (eski nom) — eslatma va jarima yozuvlari şu kalit bilan saqlangan
    const start = Math.max(since, Number.isFinite(ms(l.task_done_at)) ? ms(l.task_done_at) : 0)
    out.push({ kind: 'write_order', label: 'Keyingi qadam', start, due: addWorkMinutes(start, workDayMin()) })
  }

  // Qöşimça bosqiçda belgilangan ish kunidan ortiq turdi (admin Sozlamalar → Bosqiçlar'da kun yozgan bo'lsa)
  const cs = l.stage_custom !== undefined ? l.stage_custom : customStageOfLead(l)
  if (cs?.days) {
    const start = first(ms(l.stage_since), ms(l.updated_at), ms(l.created_at))
    out.push({ kind: 'stage_stale', label: `${cs.label}: ${cs.days} kundan oşdi`, start, due: addWorkMinutes(start, cs.days * workDayMin()) })
  }

  // Mijoz yozdi, javob yöq (oxirgi 24 soat). "Yangi"da — birinçi aloqa majburiyati yetarli.
  // Instagram — faqat bot jim bo'lsa (bot ishlayotganda javobni bot beradi)
  if (l.stage !== 'new') {
    const msgs = l.messages || []
    for (const ch of ['telegram', 'instagram'] as const) {
      let last: Msg | null = null
      for (let i = msgs.length - 1; i >= 0; i--) {
        if ((msgs[i].channel === 'telegram' ? 'telegram' : 'instagram') === ch) { last = msgs[i]; break }
      }
      if (!last || (last.from && last.from !== 'client')) continue
      const at = ms(last.at)
      if (!Number.isFinite(at) || now - at > OBLIGATION_RULES.replyWindowHours * HOUR) continue
      if (ch === 'instagram' && !(l.manychat_contact_id && ms(l.bot_paused_until) > now)) continue
      out.push({ kind: 'reply', label: `${ch === 'telegram' ? 'Telegram' : 'Instagram'}'da javob`, start: at, due: addWorkMinutes(at, OBLIGATION_RULES.replyMin), channel: ch })
    }
  }
  return out.sort((a, b) => a.due - b.due)
}

/**
 * Eslatmalar (nazorat, 2-bosqiç; REJA-CRM-nazorat.md 3-bölim): 1-daraja — mas'ul menejerga, 2-daraja — menejerga va adminlarga.
 * Vaqtlar ish vaqti bo'yiça. Server (/api/crm/tick) vaqti kelgan eng yuqori darajani bir marta yuboradi
 */
export function reminderTimes(o: Obligation): { level: 1 | 2; at: number }[] {
  switch (o.kind) {
    case 'first_contact': return [{ level: 1, at: o.due }, { level: 2, at: addWorkMinutes(o.start, 30) }]
    case 'retry':
    case 'decide': return [{ level: 1, at: o.due }, { level: 2, at: addWorkMinutes(o.due, 120) }]
    // O'sha kuni ish boşida — eslatma, 6 soatda qilinmasa — adminga
    case 'follow_up': return [{ level: 1, at: o.start }, { level: 2, at: o.start + 6 * HOUR }]
    case 'write_order': return [{ level: 1, at: addWorkMinutes(o.start, 4 * 60) }, { level: 2, at: o.due }]
    case 'reply': return [{ level: 1, at: o.due }, { level: 2, at: addWorkMinutes(o.start, 120) }]
    // Muddat tugadi — mas'ulga; yana 1 ish kuni o'tsa — adminga ham
    case 'stage_stale': return [{ level: 1, at: o.due }, { level: 2, at: addWorkMinutes(o.due, workDayMin()) }]
  }
}

/** Majburiyat turlari — sozlamalar va hisobotlar uçun (nomi kompaniya qöşimçasiga qarab — çiziş paytida çaqiriladi) */
export const obligationKindLabels = (): Record<ObligationKind, string> => ({
  first_contact: 'Yangi sörov: aloqa va natija (15 daq.)',
  retry: 'Kötarmadi: keyingi uriniş (3 soat)',
  decide: '3 uriniştan keyin qaror (1 ish kuni)',
  follow_up: 'Öylab köraman: belgilangan kuni aloqa',
  write_order: hasFeature('crm_orders') ? 'Jarayon: buyurtma yoziş (1 ish kuni)' : 'Jarayon: keyingi qadam — vazifa yoki natija (1 ish kuni)',
  reply: 'Mijoz yozdi: javob (30 daq.)',
  stage_stale: 'Qöşimça bosqiçda belgilangan kundan ortiq turdi',
})

/** Toshkent sanasi 'YYYY-MM-DD' */
export const tashkentDateOf = (ms: number) => new Date(ms + TZ).toISOString().slice(0, 10)
/** Shu sana ish kunimi */
export const isWorkDate = (day: string) => work.days.includes(new Date(`${day}T12:00:00Z`).getUTCDay())

/**
 * Qoidabuzarlik (jarima) boşlanadigan vaqt — REJA-CRM-nazorat.md 3-bölim. Şundan keyin ham majburiyat oçiq bo'lsa —
 * o'sha kuni 1-jarima; keyingi har ish kuni oxirida (19:00) hali oçiq bo'lsa — yana bittadan
 */
export function violationAt(o: Obligation): number {
  switch (o.kind) {
    case 'first_contact': return addWorkMinutes(o.start, 60)
    // Kun oxirigaça uriniş/qaror yöq
    case 'retry':
    case 'decide': return Math.max(o.due, workDayEnd(tashkentDateOf(o.due)))
    case 'follow_up':
    case 'write_order': return o.due
    case 'reply': return addWorkMinutes(o.start, 120)
    case 'stage_stale': return addWorkMinutes(o.due, workDayMin())
  }
}

/** Holat: muddati ötgan / yaqin (qolgan vaqt oralig'ining çorakidan kam yoki ≤ 10 daq.) / hali bor */
export function obligationState(o: Obligation, now = Date.now()): ObligationState {
  if (now > o.due) return 'overdue'
  const left = o.due - now
  return left <= Math.max(10 * 60_000, (o.due - o.start) * 0.25) ? 'soon' : 'ok'
}

/** "25 daq.", "2 soat 10 daq.", "3 kun" */
export function durationText(msLeft: number) {
  const m = Math.max(0, Math.round(Math.abs(msLeft) / 60_000))
  if (m < 60) return `${m} daq.`
  const h = Math.floor(m / 60)
  if (h < 24) return m % 60 ? `${h} soat ${m % 60} daq.` : `${h} soat`
  return `${Math.floor(h / 24)} kun`
}
