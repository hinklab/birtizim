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

// Bitta kompaniyaning ish tartibiga xos narsalar (buyurtmaga bog'lash, dizaynerga yuborish, ManyChat, Zavod/UV,
// donalik mijozlar) — kompaniya qo'shimchalari: hasFeature('crm_orders') ... (lib/company/features.ts).
