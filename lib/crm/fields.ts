// CRM: lid kartasidagi so'rov maydonlari va manbalar ro'yxati — brauzer va server uchun umumiy.
// birtizim har xil biznesga mo'ljallangan, shuning uchun nomlar umumiy (kitob bosmaxonasiga xos emas).
// Baza kalitlari (leads.request jsonb: book_type, copies, format, amount) eski nomida qolgan — tashqi
// manbalar (/api/leads/ingest, bot) shu kalitlar bilan yozadi; faqat ko'rinadigan nomlar o'zgargan.
// Keyingi bosqichda bu ro'yxat har kompaniyaning o'z sozlamasiga ko'chadi.

export const LEAD_REQUEST_FIELDS = [
  { key: 'book_type', label: 'Mahsulot yoki xizmat', numeric: false },
  { key: 'copies', label: 'Miqdor', numeric: true },
  { key: 'format', label: 'Tafsilot', numeric: false },
  { key: 'amount', label: 'Summa (söm)', numeric: true },
] as const

export type LeadRequestKey = (typeof LEAD_REQUEST_FIELDS)[number]['key']

/** Lid qo'lda qo'shilganda tanlanadigan manbalar */
export const LEAD_SOURCES = ['Qönğiroq', 'Instagram DM', 'Telegram', 'Tanişlar orqali', 'Ofisga keldi', 'Boşqa'] as const

/**
 * Mijozlarni "asosiy" va "donalik" (chakana) ga ajratish — alohida tab va alohida kod shakli (#Ism_001D).
 * Bu BookFactory'ning ish tartibi; umumiy tizimda o'chiq: bitta "Mijozlar" ro'yxati va VIP.
 * Keyingi bosqichda kompaniya sozlamasiga ko'chadi.
 */
export const CLIENT_RETAIL_SPLIT = false

/**
 * BookFactory'dan qolgan CRM panellari: "Zavod / UV" yo'nalish almashtirgichi va Instagram "Natija" hisoboti.
 * Umumiy tizimda o'chiq (yo'nalishlar keyin "bir nechta voronka" sifatida qaytadi).
 */
export const CRM_LEGACY_PANELS = false
