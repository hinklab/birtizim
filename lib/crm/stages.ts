// CRM bosqichlari — brauzer va server uchun umumiy (server-only emas)

export const LEAD_STAGES = ['new', 'no_answer', 'thinking', 'in_progress', 'won', 'lost'] as const
export type LeadStage = (typeof LEAD_STAGES)[number]

/** Standart nomlar. Kompaniya o'z nomlarini qo'yishi mumkin (Sozlamalar → CRM → Bosqichlar) */
export const DEFAULT_STAGE_LABELS: Record<LeadStage, string> = {
  new: 'Yangi sörov',
  no_answer: 'Telefonni kötarmadi',
  thinking: 'Öylab köraman',
  in_progress: 'Jarayon',
  won: 'Buyurtma berdi',
  lost: 'Bekor',
}

/** Har bosqichning vazifasi — nomi o'zgarsa ham shu ishlaydi (tahrirchida izoh sifatida ko'rsatiladi) */
export const STAGE_ROLE: Record<LeadStage, string> = {
  new: 'Yangi kelgan lid — birinçi aloqa kutilmoqda',
  no_answer: 'Boğlanib bölmadi — urinişlar sanaladi',
  thinking: 'Mijoz qaror qilmagan — sabab va qayta aloqa sanasi söraladi',
  in_progress: 'Kelişilmoqda — sotuv hali yopilmagan',
  won: 'Sotuv yopildi — summa söraladi',
  lost: 'Lid yöqoldi — sabab söraladi',
}

/**
 * Kompaniya o'zi qo'shgan bosqich: taxtada alohida ustun. Lidning asosiy bosqichi (`base`) o'zgarmaydi —
 * qoidalar unga bog'langan; qo'shimcha bosqich leads.substage da saqlanadi.
 * Hozircha faqat "Jarayon" turida (kelishilgandan yopilgunga qadar bo'lgan qadamlar).
 */
export interface CustomStage { key: string; label: string; base: 'in_progress' }
export const CUSTOM_STAGE_KEY_RE = /^c_[a-z0-9]{4,12}$/
export const MAX_CUSTOM_STAGES = 8

/** Kompaniyaning bosqich sozlamasi (crm_settings, key 'stages') */
export interface StageConfig {
  labels: Record<LeadStage, string>
  /** Asosiy bosqichlar tartibi (menyular va hisobot uchun) */
  order: LeadStage[]
  /** Qo'shimcha bosqichlar */
  custom: CustomStage[]
  /** Taxta ustunlari tartibi: asosiy va qo'shimcha bosqich kalitlari birga */
  columns: string[]
}

export const DEFAULT_STAGE_CONFIG: StageConfig = { labels: { ...DEFAULT_STAGE_LABELS }, order: [...LEAD_STAGES], custom: [], columns: [...LEAD_STAGES] }

/** Bazadan kelgan qiymatni tekshirib to'ldiradi: noto'g'ri yoki yetishmagan qismi standart bilan almashadi */
export function normalizeStageConfig(raw: unknown): StageConfig {
  const v = (raw && typeof raw === 'object' ? raw : {}) as { labels?: Record<string, unknown>; order?: unknown }
  const labels = { ...DEFAULT_STAGE_LABELS }
  for (const k of LEAD_STAGES) {
    const t = typeof v.labels?.[k] === 'string' ? (v.labels[k] as string).trim().slice(0, 40) : ''
    if (t) labels[k] = t
  }
  const isBase = (x: unknown): x is LeadStage => (LEAD_STAGES as readonly string[]).includes(String(x))
  const rawCustom = Array.isArray((v as { custom?: unknown }).custom) ? ((v as { custom: unknown[] }).custom) : []
  const custom: CustomStage[] = []
  for (const c of rawCustom as { key?: unknown; label?: unknown }[]) {
    const key = String(c?.key || '')
    const label = typeof c?.label === 'string' ? c.label.trim().slice(0, 40) : ''
    if (!CUSTOM_STAGE_KEY_RE.test(key) || !label || custom.some((x) => x.key === key) || custom.length >= MAX_CUSTOM_STAGES) continue
    custom.push({ key, label, base: 'in_progress' })
  }
  // Ustunlar tartibi: `columns` (yangi) yoki `order` (eski yozuvlar) — noma'lum kalitlar tashlanadi, yetishmaganlari qo'shiladi
  const src = (v as { columns?: unknown }).columns
  const given = (Array.isArray(src) ? src : Array.isArray(v.order) ? v.order : []) as unknown[]
  const known = (x: unknown) => isBase(x) || custom.some((c) => c.key === x)
  const columns = Array.from(new Set(given.map(String).filter(known)))
  // Yetishmagan asosiy bosqich (masalan eski sozlamada yo'q "Buyurtma berdi") — o'zidan keyingi asosiy bosqich oldiga
  for (const k of LEAD_STAGES) {
    if (columns.includes(k)) continue
    const after = LEAD_STAGES.slice(LEAD_STAGES.indexOf(k) + 1).find((x) => columns.includes(x))
    if (after) columns.splice(columns.indexOf(after), 0, k)
    else columns.push(k)
  }
  // Sozlamada bor, tartibda yo'q qo'shimcha bosqich — o'z asosiy bosqichidan keyin
  for (const c of custom) if (!columns.includes(c.key)) columns.splice(columns.indexOf(c.base) + 1, 0, c.key)
  return { labels, order: columns.filter(isBase), custom, columns }
}

// ── Brauzer uchun joriy sozlama ──
// CRM taxtasi lidlar bilan birga kelgan sozlamani applyStageConfig() bilan qo'yadi; undan keyingi chizishlarda
// LEAD_STAGE_LABELS va orderedStages() shu qiymatni beradi. Faqat brauzerda chaqiriladi: serverda modul hamma
// so'rovlar uchun umumiy, shuning uchun server kodi sozlamani getStageConfig() dan oladi (lib/crm/stageConfig.ts).
export const LEAD_STAGE_LABELS: Record<LeadStage, string> = { ...DEFAULT_STAGE_LABELS }
let currentOrder: LeadStage[] = [...LEAD_STAGES]
let currentConfig: StageConfig = DEFAULT_STAGE_CONFIG

export function applyStageConfig(raw: unknown) {
  const cfg = normalizeStageConfig(raw)
  Object.assign(LEAD_STAGE_LABELS, cfg.labels)
  currentOrder = cfg.order
  currentConfig = cfg
}

/** Asosiy bosqichlar tartibi (menyular uchun) */
export const orderedStages = (): LeadStage[] => currentOrder

/** Taxta ustuni: asosiy bosqich yoki kompaniya qo'shgan bosqich */
export interface BoardColumn { id: string; label: string; base: LeadStage; custom: boolean }

/** Taxta ustunlari tartibi bilan (asosiy + qo'shimcha) */
export function boardColumns(): BoardColumn[] {
  return currentConfig.columns.map((id) => {
    const c = currentConfig.custom.find((x) => x.key === id)
    return c ? { id, label: c.label, base: c.base, custom: true } : { id, label: LEAD_STAGE_LABELS[id as LeadStage], base: id as LeadStage, custom: false }
  })
}

/** Lid qaysi ustunda turadi: qo'shimcha bosqichi sozlamada bor va asosiy bosqichiga mos bo'lsa — o'sha, aks holda asosiy */
export function columnOfLead(l: { stage: LeadStage; substage?: string | null }): string {
  const c = l.substage ? currentConfig.custom.find((x) => x.key === l.substage) : null
  return c && c.base === l.stage ? c.key : l.stage
}

/** Lid turgan ustun nomi (karta va oyna sarlavhasida) */
export function stageLabelOfLead(l: { stage: LeadStage; substage?: string | null }): string {
  const id = columnOfLead(l)
  return currentConfig.custom.find((x) => x.key === id)?.label || LEAD_STAGE_LABELS[l.stage]
}

/** Qoidalar (REJA-call-center-crm.md) */
export const LEAD_RULES = {
  /** Yangi so'rovga shu vaqtda bog'lanilmasa — karta ajratib ko'rsatiladi */
  firstContactMinutes: 15,
  /** Telefonni ko'tarmadi: shuncha urinishdan keyin "Bekor — javob bermadi" taklif qilinadi */
  maxAttempts: 3,
  /** Urinişlar orasida kamida shuncha soat — 1 daqiqada 3 marta "Kötarmadi" bosib, sanoqni to'ldirib bo'lmasin (nazorat) */
  minAttemptGapHours: 2,
  /** O'ylab ko'raman: shuncha kun aloqasiz — eslatma */
  staleDays: 30,
} as const

/** Yangi "Kötarmadi" urinişi sanaladimi: oldingi urinişdan minAttemptGapHours ötgan bo'lsa (yoki urinish yo'q) */
export function attemptCounts(lastAttemptAt: string | null | undefined, now = Date.now()) {
  return !lastAttemptAt || now - new Date(lastAttemptAt).getTime() >= LEAD_RULES.minAttemptGapHours * 3600_000
}

/** ERP buyurtma bosqichi → CRM kartasida ko'rinadigan holat (qo'lda belgilanmaydi) */
export const ORDER_STAGE_FOR_LEAD: Record<string, string> = {
  reception: 'Dizayn kutilmoqda',
  design: 'Dizayn',
  design_ready: 'Dizayn',
  print: 'Çop etiş',
  cutting: 'Çop etiş (tayyorlaş)',
  ready: 'Tayyor — topşiriş uçun',
  delivered: 'Topşirildi',
  cancelled: 'Bekor qilingan',
}
