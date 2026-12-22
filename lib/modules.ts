// birtizim bo'limlari (modullar): bosh ekrandagi kartochkalar va har bo'limning yon menyusi shu yerdan olinadi.
// Sahifa manzillari o'zgarmagan (/dashboard, /leads ...) — bo'lim manzilga qarab aniqlanadi (moduleOfPath).
import type { LucideIcon } from 'lucide-react'
import { isModuleOn, isNavOn, type CompanyConfig } from '@/lib/company/config'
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
  LineChart,
  Headset,
  AudioLines,
  ClipboardList,
  ShieldCheck,
  Warehouse,
  Megaphone,
  GraduationCap,
  Clock,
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
  { id: 'wms', short: 'WMS', name: 'Ombor', about: 'Materiallar, qoldiq, kirim va çiqim' },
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
  { module: 'mes', label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard, hiddenFor: ['accountant', 'cc_supervisor', 'cc_operator', 'warehouse'], hotkey: 'D', match: ['/orders'] },
  // Dizayn — dizayn so'rovlari (buyurtmasiz) va dizayndagi buyurtmalar navbati (2026-12-02)
  { module: 'mes', label: 'Dizayn', href: '/design', icon: Palette, roles: ['admin', 'manager', 'sales', 'designer', 'uv'], hotkey: 'Z' },
  // Ishchilar (dizayner, bosmachi, bosmadan keyingi) — xodimlar paneli emas, faqat o'z braklari
  { module: 'mes', label: 'Braklarim', href: '/employees/me', icon: ShieldAlert, roles: ['designer', 'printer', 'worker'], hotkey: 'B' },
  // Reyting — seh xodimlari ballari; hammaga ochiq
  { module: 'mes', label: 'Reyting', href: '/rating', icon: Trophy, hiddenFor: ['accountant', 'uv', 'cc_supervisor', 'warehouse'], hotkey: 'R' },
  // Tarix — kim, qachon, qaysi buyurtmada nima qildi (Bajarildi va boshqa harakatlar). Faqat admin
  { module: 'mes', label: 'Tarix', href: '/activity', icon: History, roles: ['admin'], hotkey: 'T' },

  // ── CRM ──
  // Call center lidlari — menejerlar, asoşçi va Admin paneli.
  // UV xodim — faqat öz CRM i (UV Instagram profilidan kelgan lidlar), zavod lidlari körinmaydi (2026-12-07)
  // Call center rahbari ('cc_supervisor' — menyu roli, lib/auth/currentUser.ts): CRM'ga kirganda birinchi shu panel ochiladi.
  // Unga faqat CRM ko'rinadi: Rahbar paneli, Lidlar, Mijozlar, Vazifalar (yozishmalar — o'ng pastdagi chat tugmasi)
  { module: 'crm', label: 'Rahbar paneli', href: '/leads/rahbar', icon: Headset, roles: ['cc_supervisor'] },
  // Call center operatori ('cc_operator' — lavozimi «Call center», bazada 'manager'): Lidlar, Mijozlar, Vazifalar, Nazorat (2026-12-15)
  { module: 'crm', label: 'Lidlar', href: '/leads', icon: PhoneCall, roles: ['admin', 'manager', 'uv', 'cc_supervisor', 'cc_operator'], hotkey: 'L' },
  // Mijozlar bazasi — admin, menejer, sotuvchi, hisobchi
  { module: 'crm', label: 'Mijozlar', href: '/clients', icon: Users, roles: ['admin', 'manager', 'sales', 'accountant', 'cc_supervisor', 'cc_operator'], hotkey: 'M' },
  // Yozishmalar menyudan olindi (2026-12-12): endi saytning o'ng pastidagi chat tugmasi — components/crm/CrmChatDock.tsx.
  // /leads/yozishmalar sahifasi ishlayveradi (eski havolalar uchun)
  // Vazifalar — muddatli ishlar ro'yxati (lidga bog'langan yoki mustaqil)
  { module: 'crm', label: 'Vazifalar', href: '/leads/vazifalar', icon: ClipboardList, roles: ['admin', 'manager', 'cc_supervisor', 'cc_operator'] },
  // Voronka hisoboti — lidlar qayerda yo'qolayotgani (faqat admin)
  { module: 'crm', label: 'Hisobot', href: '/leads/hisobot', icon: BarChart3, roles: ['admin'] },
  // Analitika — savdo paneli: oylik reja, bitimlar, voronka, menejerlar reytingi (faqat admin, 2026-12-12)
  // Qo'ng'iroqlar — Moi zvonki yozuvlari: kim, qaysi raqamdan, kim bilan gaplashgan (admin va call center rahbari, 2026-12-12)
  { module: 'crm', label: 'Qöng‘iroqlar', href: '/leads/qongiroqlar', icon: AudioLines, roles: ['admin', 'cc_supervisor'] },
  { module: 'crm', label: 'Analitika', href: '/leads/analitika', icon: LineChart, roles: ['admin', 'cc_supervisor'] },
  // Rahbar paneli — call center: hozirgi holat, operatorlar, amallar (admin; rahbar-menejerga — Lidlar sahifasidagi tugma)
  { module: 'crm', label: 'Rahbar paneli', href: '/leads/rahbar', icon: Headset, roles: ['admin'] },
  // Nazorat: muddat, eslatma va jarimalar; menejerga — "Mening natijam"
  { module: 'crm', label: 'Nazorat', href: '/leads/nazorat', icon: ShieldCheck, roles: ['admin', 'manager', 'cc_operator'] },

  // ── POS ──
  // Moliya — admin (Asoschi ham), menejer va hisobchi
  { module: 'pos', label: 'Moliya', href: '/finance', icon: DollarSign, roles: ['admin', 'manager', 'accountant'], hotkey: 'H' },

  // ── HR ──
  // Xodimlar va braklar — admin, menejer, sotuvchi (API ham shunday tekshiradi)
  { module: 'hr', label: 'Xodimlar', href: '/employees', icon: UserCog, roles: ['admin', 'manager', 'sales'], hotkey: 'X' },
  // Darsliklar — video darslar va test (2026-12-14): hamma xodimga (har kim o'z lavozimiga biriktirilganini ko'radi), admin yuklaydi
  { module: 'hr', label: 'Darsliklar', href: '/darslik', icon: GraduationCap },
  // Onlayn vaqt — xodim saytda qancha faol bo'lgani (2026-12-14): admin (Asoschi ham admin) va call center rahbari
  // (egasi ruxsat berdi, 14.12 — rahbar faqat operatorlarini ko'radi)
  { module: 'hr', label: 'Onlayn vaqt', href: '/onlayn', icon: Clock, roles: ['admin', 'cc_supervisor'] },

  // ── WMS ──
  // Ombor — materiallar, qoldiq, kirim va chiqim (2026-12-22): admin, menejer va omborchi ('warehouse' — menyu roli,
  // lavozimi «Ombor…» bilan boshlanadigan xodim: lib/wms/role.ts)
  { module: 'wms', label: 'Ombor', href: '/wms', icon: Warehouse, roles: ['admin', 'manager', 'warehouse'] },

  // ── Hali bo'sh bo'limlar ──
  { module: 'marketing', label: 'Marketing', href: '/marketing', icon: Megaphone, roles: ['admin', 'manager'] },

  // ── Hamma bo'limda ──
  // Sozlamalar — pechatnik va ishchiga kerak emas (profilga chap pastdagi rasm orqali kiradi)
  { label: 'Sozlamalar', href: '/settings', icon: Settings, roles: ['admin', 'manager', 'sales', 'designer'], hotkey: 'S' },
]

export function canSee(item: NavItem, role: string) {
  return (!item.roles || item.roles.includes(role)) && !item.hiddenFor?.includes(role)
}

// Kompaniya sozlamasi (`cfg`, lib/company/config.ts) berilsa — admin o'chirgan bo'lim va bandlar ham hisobga olinadi.

/** Rol kira oladigan bo'limlar (kamida bitta bandi ko'rinadiganlari) */
export function modulesForRole(role: string, cfg?: CompanyConfig): AppModule[] {
  return MODULES.filter((m) => (!cfg || isModuleOn(cfg, m.id))
    && NAV_ITEMS.some((i) => i.module === m.id && canSee(i, role) && (!cfg || isNavOn(cfg, m.id, i.href))))
}

/** Bo'limning birinchi ochiladigan sahifasi */
export function moduleHome(id: ModuleId, role: string, cfg?: CompanyConfig): string | null {
  return NAV_ITEMS.find((i) => i.module === id && canSee(i, role) && (!cfg || isNavOn(cfg, id, i.href)))?.href ?? null
}

/** Bo'lim menyusi: o'z bandlari + umumiy bandlar */
export function navForModule(id: ModuleId | null, role: string, cfg?: CompanyConfig): NavItem[] {
  return NAV_ITEMS.filter((i) => (!i.module || i.module === id) && canSee(i, role) && (!cfg || !id || isNavOn(cfg, id, i.href)))
}

/** Sozlash ekrani uchun: bo'lim menyusining hamma bandlari (rolga qaramay), umumiy bandlar bilan */
export function moduleNavItems(id: ModuleId): NavItem[] {
  return NAV_ITEMS.filter((i) => !i.module || i.module === id)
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
  ['/darslik', 'hr'],
  ['/onlayn', 'hr'],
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

/**
 * Manzil kompaniya sozlamasida yopiq bo'lsa — qayerga yo'naltirish (aks holda null).
 * Bo'lim o'chiq — bosh ekranga; band o'chiq — bo'limning birinchi ochiq sahifasiga.
 */
export function blockedRedirect(pathname: string, role: string, cfg: CompanyConfig): string | null {
  const mod = moduleOfPath(pathname)
  // Call center rahbari — faqat CRM (va o'z profili): boshqa bo'lim yoki Sozlamalar manzili ochilsa, o'z paneliga qaytadi
  // Darsliklar va Onlayn vaqt (operatorlari) — call center rahbariga ham ochiq
  // Call center operatori — CRM, Darsliklar va Reyting (va o'z profili); boshqa bo'lim yoki Sozlamalar ochilsa — Lidlarga
  if (role === 'cc_operator' && pathname !== '/darslik' && pathname !== '/rating' && ((mod && mod !== 'crm') || pathname === '/settings' || pathname.startsWith('/settings/'))) return '/leads'
  if (role === 'cc_supervisor' && pathname !== '/darslik' && pathname !== '/onlayn' && ((mod && mod !== 'crm') || pathname === '/settings' || pathname.startsWith('/settings/'))) return '/leads/rahbar'
  if (!mod) return null
  if (!isModuleOn(cfg, mod)) return '/'
  // Manzilga eng aniq mos keladigan band (/leads/hisobot — "Hisobot", "Lidlar" emas)
  let hit: NavItem | null = null
  let best = 0
  for (const i of NAV_ITEMS) {
    if (i.module !== mod) continue
    for (const p of [i.href, ...(i.match || [])]) {
      if ((pathname === p || pathname.startsWith(p + '/')) && p.length > best) { hit = i; best = p.length }
    }
  }
  if (hit && !isNavOn(cfg, mod, hit.href)) {
    const home = moduleHome(mod, role, cfg)
    return home && home !== pathname ? home : '/'
  }
  return null
}
