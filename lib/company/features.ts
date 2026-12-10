// Kompaniya qo'shimchalari — har kompaniyaga alohida yoqiladigan imkoniyatlar. Brauzer va server uchun umumiy.
//
// birtizim bitta tizim, ichida har xil kompaniyalar ishlaydi. Bitta kompaniyaning o'z ish tartibiga xos narsa kodda
// qotib qolmaydi va o'chirib ham tashlanmaydi — shu yerda qo'shimcha bo'lib turadi. Standart holatda hammasi o'chiq:
// yangi kompaniya faqat umumiy tizimni ko'radi. Yoqish — admin panelida: "Tizimni sozlaş" (/tizim), bo'limning o'z qadamida.
// Kompaniya "menga mana shu kerak" desa — shu ro'yxatga yangi kalit qo'shiladi va unga yoqib beriladi.
//
// Sozlama bazada (lib/company/config.ts). U hali saqlanmagan bo'lsa — NEXT_PUBLIC_COMPANY_FEATURES (vergul bilan yoki
// "all") boshlang'ich qiymat bo'ladi.

import type { ModuleId } from '@/lib/modules'

export interface FeatureInfo {
  /** Qaysi bo'limning qadamida ko'rinadi */
  module: ModuleId
  label: string
  /** Bir qatorli izoh: nimani qo'shadi */
  about: string
  /** Sahifalari hali repoda yo'q — sozlash ekranida ko'rsatilmaydi */
  hidden?: boolean
}

export const COMPANY_FEATURES = {
  mes_books: {
    module: 'mes', label: 'Kitob buyurtmalari',
    about: 'Kitob texnik körsatkiçi bilan buyurtma formasi, muqova Corel (.cdr) fayli şarti, bosma qismlari va Riso/Epson filtri. Bölmasa — oddiy buyurtma formasi.',
  },
  mes_uv: {
    module: 'mes', label: 'UV pechat yönalişi',
    about: 'Alohida UV buyurtma formasi, taxtada asosiy yönaliş / UV almaştirgiçi va UV xodim roli.',
  },
  crm_orders: {
    module: 'crm', label: 'Lidni buyurtmaga boğlaş',
    about: 'Kelişilgan lidga işlab çiqariş buyurtmasi yoziladi: «Buyurtma yoziş» tugmasi, kartada buyurtma holati, nazoratda buyurtma yoziş muddati. Işlab çiqariş bölimi kerak.',
  },
  crm_design: {
    module: 'crm', label: 'Dizaynerga yuboriş',
    about: 'Buyurtmasiz dizayn sörovi va mijoz xabarlarini dizaynerga uzatiş. Menyuda «Dizayn» bandi kerak.',
  },
  crm_manychat: {
    module: 'crm', label: 'Instagram ManyChat orqali',
    about: 'Instagram suhbatini ManyChat’dagi suhbatga boğlaş va şu yerdan oçiş.',
  },
  crm_lines: {
    module: 'crm', label: 'Ikki yönaliş: asosiy va UV',
    about: 'Lidlar ikki alohida taxtaga bölinadi, UV xodim faqat öz lidlarini köradi.',
  },
  crm_ig_report: {
    module: 'crm', label: 'Instagram natijasi hisoboti',
    about: 'Instagram suhbatlari, qoldirilgan raqamlar, ish vaqtidan taşqari yozganlar va Instagram lidlari → buyurtma. «Instagram ManyChat orqali» ulangan bölişi kerak.',
  },
  clients_retail: {
    module: 'crm', label: 'Asosiy va donalik mijozlar',
    about: 'Mijozlar röyxati ikki tabga ajraladi, donalik mijoz kodi alohida şaklda.',
  },
} as const satisfies Record<string, FeatureInfo>

export type CompanyFeature = keyof typeof COMPANY_FEATURES
export const FEATURE_KEYS = Object.keys(COMPANY_FEATURES) as CompanyFeature[]
export const isFeatureKey = (k: unknown): k is CompanyFeature => typeof k === 'string' && k in COMPANY_FEATURES

// Boshlang'ich qiymat (sozlama bazada hali yo'q bo'lsa). NEXT_PUBLIC_* — Next.js faqat to'liq yozilgan nomni almashtiradi
const requested = (process.env.NEXT_PUBLIC_COMPANY_FEATURES || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
export const ENV_FEATURES: CompanyFeature[] = requested.includes('all') ? FEATURE_KEYS : FEATURE_KEYS.filter((k) => requested.includes(k))

// Joriy kompaniya sozlamasidagi qo'shimchalar. Brauzerda — sahifa ochilganda qo'yiladi (dashboard-shell);
// serverda — hisob-kitobdan oldin (lib/company/configServer.ts → syncCompanyFeatures).
let current: Set<string> = new Set(ENV_FEATURES)

export function setCompanyFeatures(list: readonly string[]) {
  current = new Set(list.filter(isFeatureKey))
}

/** Joriy kompaniyada qo'shimcha yoqilganmi. Chizish yoki hisoblash paytida chaqiriladi (modul yuklanganda emas) */
export const hasFeature = (f: CompanyFeature): boolean => current.has(f)

// Kompaniyaning ManyChat sahifasi (masalan "fb1234567890") — `crm_manychat` qo'shimchasi uchun. Sozlamalar → Tashqi
// ulanishlar'da qo'yiladi; brauzerda sahifa ochilganda dashboard-shell qo'yadi
let page = ''
export function setManychatPage(p: string | null | undefined) {
  page = (p || '').trim()
}
export const manychatPage = (): string => page
