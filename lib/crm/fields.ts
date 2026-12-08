import { hasFeature } from '@/lib/company/features'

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

// ── Kompaniya qo'shimchalari (lib/company/features.ts): bitta biznesning ish tartibiga xos narsalar.
// Standart holatda o'chiq; kerak bo'lgan biznesning o'rnatmasida NEXT_PUBLIC_COMPANY_FEATURES bilan yoqiladi.

/** Mijozlarni "asosiy" va "donalik" (chakana) ga ajratish — alohida tab va alohida kod shakli (#Ism_001D) */
export const CLIENT_RETAIL_SPLIT = hasFeature('clients_retail')
/** Lid buyurtmaga bog'lanadi: "Buyurtma yoziş", kartada buyurtma holati, nazoratda "Buyurtma yoziş" majburiyati */
export const CRM_ORDERS = hasFeature('crm_orders')
/** "Dizayn kerak" so'rovi va mijoz xabarlarini dizaynerga yuborish */
export const CRM_DESIGN = hasFeature('crm_design')
/** Instagram suhbati ManyChat orqali (qo'lda bog'lash, ManyChat'dagi suhbatga havola) */
export const CRM_MANYCHAT = hasFeature('crm_manychat')
/** "Zavod / UV" yo'nalish almashtirgichi (keyin "bir nechta voronka" sifatida umumlashadi) */
export const CRM_LINES = hasFeature('crm_lines')
/** Instagram "Natija" hisoboti */
export const CRM_IG_REPORT = hasFeature('crm_ig_report')
