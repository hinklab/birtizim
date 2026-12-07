// Mijoz qoidalari — Mijozlar sahifasi va buyurtma formasi (yangi mijoz) bir xil ishlatadi.
//  • Asosiy mijoz ID: #Ism0287 (umumiy 4 xonali tartib raqami)
//  • Donalik mijoz ID: #Ism_001D (donaliklarning alohida 3 xonali raqami + D)
//  • Telefon — har bir mijozga majburiy (egasi, 2026-12-03); Telegram username — ixtiyoriy.
//    Telefoni yöq eski mijoz — ro'yxatda qizil, unga buyurtmadan oldin raqam kiritiladi

export const UZ_REGIONS = [
  'Toşkent şahri',
  'Toşkent viloyati',
  'Samarqand viloyati',
  'Farğona viloyati',
  'Andijon viloyati',
  'Namangan viloyati',
  'Buxoro viloyati',
  'Qaşqadaryo viloyati',
  'Surxondaryo viloyati',
  'Xorazm viloyati',
  'Jizzax viloyati',
  'Navoiy viloyati',
  'Sirdaryo viloyati',
  'Qoraqalpoğiston Resp.',
]


/**
 * Mijozning telefon raqami yöq ("—" — eski yozuvlardagi bo'sh telefon belgisi). Telegram bölsa ham hisoblanmaydi:
 * telefon majburiy (2026-12-03). Bunday mijoz Mijozlar ro'yxatida qizil turadi va unga buyurtma yozishdan oldin
 * telefon kiritilishi şart.
 */
export function clientHasNoPhone(c: { phone_primary?: string | null }): boolean {
  return !String(c.phone_primary || '').replace(/\D/g, '')
}

/**
 * Telefon to'liq yozilganmi. Bo'sh — muammo emas (Telegram bo'lishi mumkin).
 * O'zbekiston formati: +998 va 9 ta raqam.
 * Majburiylikni chetlab o'tish uchun "1234" kabi qisqa raqam yozilishining oldini oladi.
 */
export function phoneProblem(phone: string): string | null {
  const digits = phone.replace(/\D/g, '')
  if (!digits) return null
  const local = digits.startsWith('998') ? digits.slice(3) : digits
  return local.length === 9 ? null : "Telefon raqamini töliq kiriting: +998 XX XXX XX XX"
}

/** Telegram username: harf bilan boshlanadi, 5–32 belgi (harf, raqam, _) — Telegram qoidasi */
export function telegramProblem(tg: string): string | null {
  if (!tg) return null
  return /^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(tg) ? null : "Telegram username'ni töliq kiriting: kamida 5 belgi — harf, raqam yoki _ (masalan @aliyev_99)"
}

export function slugifyNameForCode(name: string): string {
  return name
    .trim()
    .replace(/['`ʻ’]/g, '')
    .replace(/[\s\-\/\.]+/g, '_')
    .replace(/[^\w\u0400-\u04FF]/g, '')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
}

/** ID'dan o'qiladigan nom (faqat ko'rsatish uchun): #AIM_Squad0286 → AIM Squad, #Ali_001D → Ali */
export function nameFromCode(code: string): string {
  return code.replace(/^#/, '').replace(/_\d+D$/i, '').replace(/\d+$/, '').replace(/_+/g, ' ').trim()
}

/** Donalik mijoz kodi: oxiri "_<raqam>D" (masalan #Ali_001D). Asosiy mijozlar — #Ism0262 */
export const RETAIL_CODE = /_(\d+)D$/i
export function isRetailClient(c: { client_code?: string | null; notes?: string | null }): boolean {
  return RETAIL_CODE.test(String(c.client_code || c.notes || '').trim())
}

/** Donalik mijozlarning keyingi tartib raqami (001, 002 …) — asosiy mijozlarnikidan alohida */
export function calculateNextRetailSequence(list: Array<{ client_code?: string | null; notes?: string | null }>): { nextNum: number; nextSeqStr: string } {
  let maxNum = 0
  for (const c of list) {
    const m = String(c.client_code || c.notes || '').trim().match(RETAIL_CODE)
    if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10) || 0)
  }
  return { nextNum: maxNum + 1, nextSeqStr: String(maxNum + 1).padStart(3, '0') }
}

export function calculateNextSequence(list: Array<{ client_code?: string | null; notes?: string | null }>): { nextNum: number; nextSeqStr: string } {
  let maxNum = 0
  for (const c of list) {
    const code = c.client_code || c.notes || ''
    // Donalik mijozlar (#Ali_001D) — o'z raqamlari bor, bu hisobga kirmaydi
    if (RETAIL_CODE.test(code.trim())) continue
    const match = code.match(/(\d+)$/)
    if (match) {
      // Faqat oxirgi 4 ta raqam: tasodifan "#Ism02870287" bo'lib qolgan kod keyingi raqamni 2 870 288 ga sakratmasin
      const n = parseInt(match[1].slice(-4), 10)
      if (!isNaN(n) && n > maxNum) {
        maxNum = n
      }
    }
  }
  const nextNum = maxNum + 1
  return {
    nextNum,
    nextSeqStr: String(nextNum).padStart(4, '0')
  }
}

export function validateClientCode(code: string): string | null {
  if (/\s/.test(code)) return "Mijoz ID da böş joy (probel) bölişi mumkin emas"
  if (!/^#[a-zA-Z0-9_Ѐ-ӿ]+$/.test(code)) return "Mijoz ID faqat harf, raqam va '_' belgisidan iborat bölişi şart"
  return null
}

/** Yangi asosiy mijoz ID si uchun ism: "#Abdulhafiz0287" deb yozilsa ham raqami olinadi — raqamni tizim o'zi qo'yadi */
export function baseNameForCode(typed: string): string {
  return typed.trim().replace(/^#/, '').replace(/[\s_]*\d+$/, '').trim()
}

/** Kod donalik mijoznikimi (#Ali_001D) */
export const isRetailCode = (code: string | null | undefined) => RETAIL_CODE.test(String(code || '').trim())
