// Kompaniya qo'shimchalari — har biznesga alohida yoqiladigan imkoniyatlar. Brauzer va server uchun umumiy.
//
// birtizim bitta koddan bir nechta biznesga xizmat qiladi; har biznes — alohida o'rnatma (o'z bazasi, o'z manzili).
// Standart holatda hammasi o'chiq: yangi biznes faqat umumiy tizimni ko'radi. Bitta biznesning o'z ish tartibiga xos
// narsa kodda qotib qolmaydi va o'chirib ham tashlanmaydi — shu yerda qo'shimcha bo'lib turadi va faqat o'sha biznesning
// o'rnatmasida yoqiladi. Biznes "menga mana shu kerak" desa — yangi kalit qo'shiladi va unga yoqib beriladi.
//
// Yoqish: o'rnatmaning muhit o'zgaruvchisi (Vercel → Environment Variables, lokalda .env.local), vergul bilan:
//   NEXT_PUBLIC_COMPANY_FEATURES=crm_orders,crm_design,crm_manychat
// "all" — hammasi. Qiymat build vaqtida kodga yoziladi — o'zgartirilgach qayta deploy kerak.

export const COMPANY_FEATURES = {
  /** Lid ishlab chiqarish buyurtmasiga bog'lanadi: "Buyurtma yoziş" tugmasi, kartada buyurtma holati, "N ta buyurtma",
   *  nazoratda "Buyurtma yoziş" majburiyati, voronkada "Buyurtma yozilgan" qadami. MES (buyurtmalar) bo'limi kerak */
  crm_orders: 'CRM: lidni buyurtmaga boğlaş',
  /** Buyurtmasiz dizayn so'rovi ("Dizayn kerak") va mijoz xabarlarini dizaynerga yuborish. Dizayn bo'limi kerak */
  crm_design: 'CRM: dizaynerga yuboriş',
  /** Instagram suhbati ManyChat orqali: suhbatni qo'lda bog'lash, ManyChat'dagi suhbatga havola. NEXT_PUBLIC_MANYCHAT_PAGE kerak */
  crm_manychat: 'CRM: Instagram (ManyChat)',
  /** Ikki yo'nalish — alohida lidlar taxtasi va alohida xodim roli ("Zavod / UV" almashtirgichi) */
  crm_lines: "CRM: ikki yönaliş (Zavod / UV)",
  /** Instagram "Natija" hisoboti (bot suhbatlari, qoldirilgan raqamlar) */
  crm_ig_report: 'CRM: Instagram natijasi hisoboti',
  /** Mijozlar "asosiy" va "donalik" (chakana) ga ajraladi: alohida tab va alohida kod shakli */
  clients_retail: 'Mijozlar: asosiy va donalik',
} as const

export type CompanyFeature = keyof typeof COMPANY_FEATURES

// NEXT_PUBLIC_* — Next.js faqat to'liq yozilgan nomni build vaqtida almashtiradi (dinamik kalit bilan o'qib bo'lmaydi)
const requested = (process.env.NEXT_PUBLIC_COMPANY_FEATURES || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
const enabled = new Set<string>(requested.includes('all') ? Object.keys(COMPANY_FEATURES) : requested)

/** Shu o'rnatmada qo'shimcha yoqilganmi */
export const hasFeature = (f: CompanyFeature): boolean => enabled.has(f)

/** Kompaniyaning ManyChat sahifasi (masalan "fb1234567890") — `crm_manychat` qo'shimchasi uchun */
export const MANYCHAT_PAGE = (process.env.NEXT_PUBLIC_MANYCHAT_PAGE || '').trim()
