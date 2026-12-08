// birtizim bo'limlari (modullar): bosh ekrandagi kartochkalar va har bo'limning yon menyusi shu yerdan olinadi.
// Sahifa manzillari o'zgarmagan (/dashboard, /leads ...) — bo'lim manzilga qarab aniqlanadi (moduleOfPath).
import type { LucideIcon } from 'lucide-react'
import {
  PhoneCall,
  Palette,
  LayoutDashboard,
  Users,
  DollarSign,
  Settings,
  UserCog,
  ShieldAlert,
  Trophy,
  History,
  BarChart3,
  ClipboardList,
  MessagesSquare,
  ShieldCheck,
  Warehouse,
  Megaphone,
} from 'lucide-react'

export type ModuleId = 'mes' | 'crm' | 'pos' | 'wms' | 'hr' | 'marketing'

export interface AppModule {
  id: ModuleId
  /** Qisqa nom — kartochkada yirik yoziladi */
  short: string
  /** To'liq nom */
  name: string
  /** Kartochkadagi bir qatorli izoh */
  about: string
  /** Hali sahifalari yo'q bo'lim */
  empty?: boolean
}

// Tartib — bosh ekrandagi kartochkalar tartibi (3 × 2)
export const MODULES: AppModule[] = [
  { id: 'mes', short: 'MES', name: 'Işlab çiqariş', about: 'Buyurtmalar taxtasi, dizayn, bosma va seh işlari' },
  { id: 'crm', short: 'CRM', name: 'Sotuv', about: 'Lidlar, yozişmalar va mijozlar bazasi' },
  { id: 'pos', short: 'POS', name: 'Savdo', about: 'Tölovlar, kirim-çiqim va qarzlar' },
  { id: 'wms', short: 'WMS', name: 'Ombor', about: 'Xomaşyo, qoldiq va yetkazib beruvçilar', empty: true },
  { id: 'hr', short: 'HR', name: 'Xodimlar', about: 'Xodimlar röyxati, lavozim va davomat' },
  { id: 'marketing', short: 'MKT', name: 'Marketing', about: 'Reklama, aksiyalar va tarqatmalar', empty: true },
]

export interface NavItem {
  label: string
  href: string
  icon: LucideIcon
  /** Qaysi bo'lim menyusida turadi; yo'q bo'lsa — hamma bo'limda (Sozlamalar) */
  module?: ModuleId
  roles?: string[] // if undefined → all roles
  /** Bu rollarga ko'rinmaydi (hisobçi — faqat Moliya, Mijozlar va öz profili; Kanban, Reyting kerak emas) */
  hiddenFor?: string[]
  /** Tezkor harf (klaviaturada shu harf bosilsa bo'lim ochiladi) */
  hotkey?: string
  /** Shu band faol ko'rinadigan qo'shimcha manzillar (masalan buyurtma formasi va kartalari — Kanban bandi) */
  match?: string[]
  badge?: number
  disabled?: boolean
  /** Bu rollarga (yoki "position:<lavozim>") band ko'rinadi, lekin bosib bo'lmaydi (xira) */
  lockedFor?: string[]
}

export const NAV_ITEMS: NavItem[] = [
  // ── MES ──
  // /orders/new, /orders/[id]/design, /orders/[id]/tech-card — Kanban ichidagi ish, menyuda shu band belgilanadi
  { module: 'mes', label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard, hiddenFor: ['accountant'], hotkey: 'D', match: ['/orders'] },
  // Dizayn — dizayn so'rovlari (buyurtmasiz) va dizayndagi buyurtmalar navbati (2026-12-02)
  { module: 'mes', label: 'Dizayn', href: '/design', icon: Palette, roles: ['admin', 'manager', 'sales', 'designer', 'uv'], hotkey: 'Z' },
  // Ishchilar (dizayner, bosmachi, bosmadan keyingi) — xodimlar paneli emas, faqat o'z braklari
  { module: 'mes', label: 'Braklarim', href: '/employees/me', icon: ShieldAlert, roles: ['designer', 'printer', 'worker'], hotkey: 'B' },
  // Reyting — seh xodimlari ballari; hammaga ochiq
  { module: 'mes', label: 'Reyting', href: '/rating', icon: Trophy, hiddenFor: ['accountant', 'uv'], hotkey: 'R' },
  // Tarix — kim, qachon, qaysi buyurtmada nima qildi (Bajarildi va boshqa harakatlar). Faqat admin
  { module: 'mes', label: 'Tarix', href: '/activity', icon: History, roles: ['admin'], hotkey: 'T' },

  // ── CRM ──
  // Call center lidlari — menejerlar, asoşçi va Admin paneli.
  // UV xodim — faqat öz CRM i (UV Instagram profilidan kelgan lidlar), zavod lidlari körinmaydi (2026-12-07)
  { module: 'crm', label: 'Lidlar', href: '/leads', icon: PhoneCall, roles: ['admin', 'manager', 'uv'], hotkey: 'L' },
  // Mijozlar bazasi — admin, menejer, sotuvchi, hisobchi
  { module: 'crm', label: 'Mijozlar', href: '/clients', icon: Users, roles: ['admin', 'manager', 'sales', 'accountant'], hotkey: 'M' },
  // Yozishmalar — barcha lidlar bilan suhbatlar bitta ro'yxatda (Instagram, Telegram)
  { module: 'crm', label: 'Yozişmalar', href: '/leads/yozishmalar', icon: MessagesSquare, roles: ['admin', 'manager'] },
  // Vazifalar — muddatli ishlar ro'yxati (lidga bog'langan yoki mustaqil)
  { module: 'crm', label: 'Vazifalar', href: '/leads/vazifalar', icon: ClipboardList, roles: ['admin', 'manager'] },
  // Voronka hisoboti — lidlar qayerda yo'qolayotgani (faqat admin)
  { module: 'crm', label: 'Hisobot', href: '/leads/hisobot', icon: BarChart3, roles: ['admin'] },
  // Nazorat: muddat, eslatma va jarimalar; menejerga — "Mening natijam"
  { module: 'crm', label: 'Nazorat', href: '/leads/nazorat', icon: ShieldCheck, roles: ['admin', 'manager'] },

  // ── POS ──
  // Moliya — admin (Asoschi ham), menejer va hisobchi
  { module: 'pos', label: 'Moliya', href: '/finance', icon: DollarSign, roles: ['admin', 'manager', 'accountant'], hotkey: 'H' },

  // ── HR ──
  // Xodimlar va braklar — admin, menejer, sotuvchi (API ham shunday tekshiradi)
  { module: 'hr', label: 'Xodimlar', href: '/employees', icon: UserCog, roles: ['admin', 'manager', 'sales'], hotkey: 'X' },

  // ── Hali bo'sh bo'limlar ──
  { module: 'wms', label: 'Ombor', href: '/wms', icon: Warehouse, roles: ['admin', 'manager'] },
  { module: 'marketing', label: 'Marketing', href: '/marketing', icon: Megaphone, roles: ['admin', 'manager'] },

  // ── Hamma bo'limda ──
  // Sozlamalar — pechatnik va ishchiga kerak emas (profilga chap pastdagi rasm orqali kiradi)
  { label: 'Sozlamalar', href: '/settings', icon: Settings, roles: ['admin', 'manager', 'sales', 'designer'], hotkey: 'S' },
]

export function canSee(item: NavItem, role: string) {
  return (!item.roles || item.roles.includes(role)) && !item.hiddenFor?.includes(role)
}

/** Rol kira oladigan bo'limlar (kamida bitta bandi ko'rinadiganlari) */
export function modulesForRole(role: string): AppModule[] {
  return MODULES.filter((m) => NAV_ITEMS.some((i) => i.module === m.id && canSee(i, role)))
}

/** Bo'limning birinchi ochiladigan sahifasi */
export function moduleHome(id: ModuleId, role: string): string | null {
  return NAV_ITEMS.find((i) => i.module === id && canSee(i, role))?.href ?? null
}

/** Bo'lim menyusi: o'z bandlari + umumiy bandlar */
export function navForModule(id: ModuleId | null, role: string): NavItem[] {
  return NAV_ITEMS.filter((i) => (!i.module || i.module === id) && canSee(i, role))
}

// Aniqroq manzil oldin turadi (/employees/me — MES, /employees — HR)
const PATH_MODULES: Array<[string, ModuleId]> = [
  ['/employees/me', 'mes'],
  ['/dashboard', 'mes'],
  ['/orders', 'mes'],
  ['/design', 'mes'],
  ['/production', 'mes'],
  ['/rating', 'mes'],
  ['/activity', 'mes'],
  ['/archive', 'mes'],
  ['/leads', 'crm'],
  ['/clients', 'crm'],
  ['/finance', 'pos'],
  ['/employees', 'hr'],
  ['/wms', 'wms'],
  ['/marketing', 'marketing'],
]

/** Manzil qaysi bo'limga tegishli; umumiy sahifalar (Sozlamalar, Profil, Bildirishnomalar) — null */
export function moduleOfPath(pathname: string): ModuleId | null {
  for (const [prefix, id] of PATH_MODULES) {
    if (pathname === prefix || pathname.startsWith(prefix + '/')) return id
  }
  return null
}
