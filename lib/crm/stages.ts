// CRM bosqichlari — brauzer va server uchun umumiy (server-only emas)

export const LEAD_STAGES = ['new', 'no_answer', 'thinking', 'in_progress', 'lost'] as const
export type LeadStage = (typeof LEAD_STAGES)[number]

export const LEAD_STAGE_LABELS: Record<LeadStage, string> = {
  new: 'Yangi sörov',
  no_answer: 'Telefonni kötarmadi',
  thinking: 'Öylab köraman',
  in_progress: 'Jarayon',
  lost: 'Bekor',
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
