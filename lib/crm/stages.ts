// CRM bosqichlari — brauzer va server uchun umumiy (server-only emas)

export const LEAD_STAGES = ['new', 'no_answer', 'thinking', 'in_progress', 'lost'] as const
export type LeadStage = (typeof LEAD_STAGES)[number]

/** Standart nomlar. Kompaniya o'z nomlarini qo'yishi mumkin (Sozlamalar → CRM → Bosqichlar) */
export const DEFAULT_STAGE_LABELS: Record<LeadStage, string> = {
  new: 'Yangi sörov',
  no_answer: 'Telefonni kötarmadi',
  thinking: 'Öylab köraman',
  in_progress: 'Jarayon',
  lost: 'Bekor',
}

/** Har bosqichning vazifasi — nomi o'zgarsa ham shu ishlaydi (tahrirchida izoh sifatida ko'rsatiladi) */
export const STAGE_ROLE: Record<LeadStage, string> = {
  new: 'Yangi kelgan lid — birinçi aloqa kutilmoqda',
  no_answer: 'Boğlanib bölmadi — urinişlar sanaladi',
  thinking: 'Mijoz qaror qilmagan — sabab va qayta aloqa sanasi söraladi',
  in_progress: 'Kelişildi — buyurtma yoziladi',
  lost: 'Lid yöqoldi — sabab söraladi',
}

/** Kompaniyaning bosqich sozlamasi (crm_settings, key 'stages') */
export interface StageConfig { labels: Record<LeadStage, string>; order: LeadStage[] }

export const DEFAULT_STAGE_CONFIG: StageConfig = { labels: { ...DEFAULT_STAGE_LABELS }, order: [...LEAD_STAGES] }

/** Bazadan kelgan qiymatni tekshirib to'ldiradi: noto'g'ri yoki yetishmagan qismi standart bilan almashadi */
export function normalizeStageConfig(raw: unknown): StageConfig {
  const v = (raw && typeof raw === 'object' ? raw : {}) as { labels?: Record<string, unknown>; order?: unknown }
  const labels = { ...DEFAULT_STAGE_LABELS }
  for (const k of LEAD_STAGES) {
    const t = typeof v.labels?.[k] === 'string' ? (v.labels[k] as string).trim().slice(0, 40) : ''
    if (t) labels[k] = t
  }
  const given = Array.isArray(v.order) ? (v.order as unknown[]).filter((x): x is LeadStage => (LEAD_STAGES as readonly string[]).includes(String(x))) : []
  const order = Array.from(new Set([...given, ...LEAD_STAGES])) as LeadStage[]
  return { labels, order }
}

// ── Brauzer uchun joriy sozlama ──
// CRM taxtasi lidlar bilan birga kelgan sozlamani applyStageConfig() bilan qo'yadi; undan keyingi chizishlarda
// LEAD_STAGE_LABELS va orderedStages() shu qiymatni beradi. Faqat brauzerda chaqiriladi: serverda modul hamma
// so'rovlar uchun umumiy, shuning uchun server kodi sozlamani getStageConfig() dan oladi (lib/crm/stageConfig.ts).
export const LEAD_STAGE_LABELS: Record<LeadStage, string> = { ...DEFAULT_STAGE_LABELS }
let currentOrder: LeadStage[] = [...LEAD_STAGES]

export function applyStageConfig(raw: unknown) {
  const cfg = normalizeStageConfig(raw)
  Object.assign(LEAD_STAGE_LABELS, cfg.labels)
  currentOrder = cfg.order
}

/** Ustunlar tartibi (kompaniya sozlamasi bo'yicha) */
export const orderedStages = (): LeadStage[] => currentOrder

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
