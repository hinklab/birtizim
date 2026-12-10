// CRM: lid kartasidagi "So'rov tafsiloti" maydonlari va "Qayerdan keldi" manbalari — har kompaniya o'zi sozlaydi
// (Sozlamalar → CRM nazorati). Bazada: crm_settings, kalit 'lead_form' (kompaniya bo'yicha ajratilgan). Sozlanmagan
// bo'lsa — standart ro'yxat. Brauzer va server uchun umumiy.
//
// Qiymatlar leads.request (jsonb) ichida maydon kaliti bilan saqlanadi. To'rtta asosiy kalit: product, qty, details,
// amount (2026-12-10 gacha book_type, copies, format edi — eski nomni tashqi manbalar hali yuborishi mumkin, LEGACY_KEYS
// bo'yicha yangisiga o'giriladi). Kompaniya qo'shgan
// maydon kaliti — f_xxxx. Maydon o'chirilmaydi, yashiriladi (off): eski lidlardagi qiymat bazada qoladi va maydon
// qaytarilsa yana ko'rinadi. Summa (amount) yashirilmaydi — uni voronka hisoboti va sotuvni yopish ishlatadi.

export const LEAD_FIELD_TYPES = ['text', 'number', 'money', 'date', 'select'] as const
export type LeadFieldType = (typeof LEAD_FIELD_TYPES)[number]

export const LEAD_FIELD_TYPE_LABELS: Record<LeadFieldType, string> = {
  text: 'Matn',
  number: 'Raqam',
  money: "Summa (söm)",
  date: 'Sana',
  select: "Röyxatdan tanlaş",
}

export interface LeadField {
  key: string
  label: string
  type: LeadFieldType
  /** Faqat 'select' turida: tanlanadigan variantlar */
  options?: string[]
  /** Yashirilgan: kartada körinmaydi, qiymati bazada qoladi */
  off?: boolean
}

export interface LeadFormConfig {
  fields: LeadField[]
  /** Lid qölda qöşilganda "Qayerdan keldi" röyxati */
  sources: string[]
  /** Instagram'dan (ManyChat / ko'prik) kelgan lid manbasi — ko'prik manba yubormasa şu yoziladi, Instagram hisoboti şuni sanaydi */
  igSource: string
}

/** Asosiy maydonlar: turi özgarmaydi (tashqi manbalar şu turda yozadi) */
export const BASE_FIELD_TYPES: Record<string, LeadFieldType> = { product: 'text', qty: 'number', details: 'text', amount: 'money' }
/** Eski asosiy kalitlar → yangi (Instagram ko'prigi va eski sozlamalar hali eski nom bilan yuborishi mumkin) */
export const LEGACY_KEYS: Record<string, string> = { book_type: 'product', copies: 'qty', format: 'details' }

/** So'rov obyektidagi eski kalitlarni yangisiga o'giradi (yangi kalit bor bo'lsa — u qoladi). Obyekt bo'lmasa — {} */
export function renameLegacyKeys(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const nk = LEGACY_KEYS[k] ?? k
    if (nk !== k && Object.prototype.hasOwnProperty.call(raw, nk)) continue
    out[nk] = v
  }
  return out
}
/** Yashirib bölmaydigan maydon */
export const REQUIRED_FIELD = 'amount'

export const MAX_LEAD_FIELDS = 16
export const MAX_LEAD_SOURCES = 20
export const MAX_SELECT_OPTIONS = 30
export const CUSTOM_FIELD_KEY_RE = /^f_[a-z0-9]{4,12}$/

export const DEFAULT_LEAD_FORM: LeadFormConfig = {
  fields: [
    { key: 'product', label: 'Mahsulot yoki xizmat', type: 'text' },
    { key: 'qty', label: 'Miqdor', type: 'number' },
    { key: 'details', label: 'Tafsilot', type: 'text' },
    { key: 'amount', label: 'Summa (söm)', type: 'money' },
  ],
  sources: ['Qönğiroq', 'Instagram DM', 'Telegram', 'Tanişlar orqali', 'Ofisga keldi', 'Boşqa'],
  igSource: 'Instagram DM',
}

const isBaseKey = (k: string) => Object.prototype.hasOwnProperty.call(BASE_FIELD_TYPES, k)
const str = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max)
const uniqueBy = <T,>(list: T[], key: (x: T) => string) => {
  const seen = new Set<string>()
  return list.filter((x) => { const k = key(x); if (!k || seen.has(k)) return false; seen.add(k); return true })
}

/** Bazadan yoki brauzerdan kelgan qiymatni tekshirib to'ldiradi: noto'g'ri qismi tashlanadi, yo'q qismi — standart */
export function normalizeLeadForm(raw: unknown): LeadFormConfig {
  const v = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  let fields: LeadField[] = DEFAULT_LEAD_FORM.fields
  if (Array.isArray(v.fields)) {
    fields = uniqueBy(
      (v.fields as Record<string, unknown>[]).map((f): LeadField | null => {
        const raw = str(f?.key, 20)
        const key = LEGACY_KEYS[raw] ?? raw
        if (!isBaseKey(key) && !CUSTOM_FIELD_KEY_RE.test(key)) return null
        const label = str(f?.label, 40)
        if (!label) return null
        const type: LeadFieldType = isBaseKey(key)
          ? BASE_FIELD_TYPES[key]
          : (LEAD_FIELD_TYPES as readonly string[]).includes(String(f?.type)) ? (f.type as LeadFieldType) : 'text'
        const out: LeadField = { key, label, type }
        if (type === 'select') {
          out.options = uniqueBy((Array.isArray(f?.options) ? f.options : []).map((o) => str(o, 60)), (o) => o.toLowerCase()).slice(0, MAX_SELECT_OPTIONS)
        }
        if (f?.off === true && key !== REQUIRED_FIELD) out.off = true
        return out
      }).filter((f): f is LeadField => f !== null),
      (f) => f.key,
    ).slice(0, MAX_LEAD_FIELDS)
    // Summa doim bor (hisobot va sotuvni yopiş uni işlatadi)
    if (!fields.some((f) => f.key === REQUIRED_FIELD)) fields.push({ ...DEFAULT_LEAD_FORM.fields.find((f) => f.key === REQUIRED_FIELD)! })
  }
  const sources = Array.isArray(v.sources)
    ? uniqueBy((v.sources as unknown[]).map((s) => str(s, 60)), (s) => s.toLowerCase()).slice(0, MAX_LEAD_SOURCES)
    : DEFAULT_LEAD_FORM.sources
  return { fields, sources: sources.length ? sources : DEFAULT_LEAD_FORM.sources, igSource: str(v.igSource, 60) || DEFAULT_LEAD_FORM.igSource }
}

/** Kartada körinadigan maydonlar (yashirilganlarsiz) */
export const visibleFields = (cfg: LeadFormConfig) => cfg.fields.filter((f) => !f.off)

/**
 * Bitta maydon qiymatini turiga qarab tozalaydi (server saqlaşdan oldin). Böş — null.
 * Xato bölsa { error } — jimgina böşatilmaydi.
 */
export function cleanFieldValue(f: LeadField, raw: unknown): { value: string | number | null } | { error: string } {
  const s = String(raw ?? '').trim()
  if (!s) return { value: null }
  switch (f.type) {
    case 'number':
    case 'money': {
      const n = Number(s.replace(/[\s,]/g, ''))
      if (!Number.isFinite(n) || n < 0) return { error: `“${f.label}” — raqam yozing` }
      return { value: (f.type === 'money' ? Math.round(n) : Math.floor(n)) || null }
    }
    case 'date':
      return /^\d{4}-\d{2}-\d{2}$/.test(s) ? { value: s } : { error: `“${f.label}” — sana notöğri` }
    case 'select':
      return (f.options || []).includes(s) ? { value: s } : { error: `“${f.label}” — röyxatda yöq qiymat` }
    default:
      return { value: s.slice(0, 200) }
  }
}

// ── Brauzer uchun joriy sozlama (lidlar bilan birga keladi — applyLeadForm). Serverda getLeadForm() (leadFormConfig.ts).
let currentForm: LeadFormConfig = DEFAULT_LEAD_FORM
export function applyLeadForm(raw: unknown) { currentForm = normalizeLeadForm(raw) }
export const leadForm = (): LeadFormConfig => currentForm
