'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { cn } from '@/lib/utils'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { NotificationBell } from '@/components/notify/NotificationBell'
import { m } from 'motion/react'
import { MotionProvider } from '@/components/motion/MotionProvider'
import type { ProfileUser } from '@/lib/auth/profileUser'
import type { LucideIcon } from 'lucide-react'
import {
  PhoneCall,
  Palette,
  LayoutDashboard,
  Users,
  ClipboardList,
  Briefcase,
  CalendarCheck,
  Banknote,
  DollarSign,
  FileText,
  Settings,
  Menu,
  X,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  LogOut,
  Plus,
  Archive,
  Factory,
  Edit3,
  UserCog,
  ShieldAlert,
  Lock,
  Trophy,
  History,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { clearUnlocked } from '@/lib/auth/pinSession'
import { MODULES, modulesForRole, moduleOfPath, navForModule, type ModuleId, type NavItem } from '@/lib/modules'
import { useCompanyConfig } from '@/lib/company/context'

type NavItemWithBadge = NavItem

interface SidebarProps {
  user?: ProfileUser
  isOpen?: boolean
  onToggle?: () => void
  mounted?: boolean
  onUserUpdate?: (updatedUser: ProfileUser) => void
}

export function Sidebar({
  user = { name: 'Admin', role: 'admin' },
  isOpen: controlledIsOpen,
  onToggle: controlledOnToggle,
  mounted = true,
  onUserUpdate,
}: SidebarProps) {
  const [currentUser, setCurrentUser] = useState<ProfileUser>(user)

  useEffect(() => {
    setCurrentUser(user)
  }, [user])

  const [internalIsOpen, setInternalIsOpen] = useState(true)
  const isControlled = controlledIsOpen !== undefined
  const isOpen = isControlled ? controlledIsOpen : internalIsOpen
  const toggleOpen = () => {
    if (controlledOnToggle) {
      controlledOnToggle()
    } else {
      setInternalIsOpen(prev => !prev)
    }
  }
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const pathname = usePathname()
  // Bosilgan, lekin hali ochilmagan band — faol fon darhol shu bandga sirpanadi; sahifa ochilgach tozalanadi
  const [pendingHref, setPendingHref] = useState<string | null>(null)
  useEffect(() => { setPendingHref(null) }, [pathname])
  const router = useRouter()
  const supabase = createClient()

  const userRole = currentUser.role || ''

  // Joriy bo'lim: manzilga qarab; umumiy sahifalarda (Sozlamalar, Profil) — oxirgi ochilgan bo'lim eslab qolinadi
  const pathModule = moduleOfPath(pathname)
  const [lastModule, setLastModule] = useState<ModuleId | null>(null)
  useEffect(() => {
    try {
      if (pathModule) { localStorage.setItem('pf-module', pathModule); setLastModule(pathModule) }
      else setLastModule((localStorage.getItem('pf-module') as ModuleId | null) || null)
    } catch { /* ignore */ }
  }, [pathModule])
  // Kompaniya sozlamasi: admin öçirgan bölim va bandlar menyuda körinmaydi
  const company = useCompanyConfig()
  const allowedModules = modulesForRole(userRole, company)
  const moduleId = pathModule || (lastModule && allowedModules.some((x) => x.id === lastModule) ? lastModule : null)
  const currentModule = MODULES.find((x) => x.id === moduleId) || null
  // Faqat shu bo'limning bandlari (+ umumiy bandlar), rol bo'yicha
  const allItems = navForModule(moduleId, userRole, company)

  // Tezkor harflar: D — Dashboard, M — Mijozlar, X — Xodimlar, H — Moliya, S — Sozlamalar.
  // Harf joyi bo'yicha (e.code) — kirill yoki boshqa klaviatura tilida ham ishlaydi.
  // Matn yozilayotganda, oyna/menyu ochiq bo'lsa, Ctrl/Alt/Shift bilan yoki boshqa joy tugmani o'zi ishlatsa — ishlamaydi.
  const isLocked = (item: NavItemWithBadge) =>
    Boolean(item.lockedFor?.includes(userRole) || item.lockedFor?.includes(`position:${(currentUser.position || '').toLowerCase()}`))
  const hotkeyItems = allItems.filter((i) => i.hotkey && !isLocked(i))
  const hotkeySig = hotkeyItems.map((i) => i.hotkey + i.href).join(',')
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.repeat || e.defaultPrevented) return
      // Avtoto'ldirish (autofill) va ba'zi dasturlar `code`siz hodisa yuboradi — tezkor harf faqat haqiqiy tugmada
      if (!e.code?.startsWith('Key')) return
      const t = e.target instanceof HTMLElement ? e.target : null
      if (t?.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], audio, video')) return
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return
      const item = hotkeyItems.find((i) => 'Key' + i.hotkey === e.code)
      if (!item) return
      e.preventDefault()
      if (pathname === item.href) return
      // Saqlanmagan buyurtma formasi bo'lsa — avval so'raladi (orders/new/page.tsx qo'yadi; HOLAT.md I5)
      const guard = (window as Window & { __pfLeaveGuard?: () => Promise<boolean> }).__pfLeaveGuard
      const go = () => { setPendingHref(item.href); router.push(item.href) }
      if (guard) { void guard().then((ok) => { if (ok) go() }); return }
      go()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hotkeySig, pathname, router])

  // ── Bo'limlarni fonda oldindan yuklash (HOLAT.md N1) ──
  // Oldin faqat sichqoncha ustiga kelganda yuklanardi: tez bosish, harf tugmasi, telefon — har o'tish 0.6–0.8 s.
  // Endi sahifa o'z ma'lumotini olib bo'lgach (3 s + brauzer bo'sh payti) menyudagi bo'limlar BIRMA-BIR
  // (250 ms oraliq — Kanban so'rovlari bilan tortishmasin) oldindan yuklanadi. Next.js ularni 30 daqiqa saqlaydi
  // (next.config.mjs staleTimes.static).
  // Yangilash vaqt bo'yicha emas, FOYDALANUVCHI HARAKATIDA (bosish/tugma/vkladkaga qaytish, ko'pi bilan 60 s da bir):
  // muddati o'tmagan bo'limga router.prefetch hech narsa qilmaydi, o'tganini qayta yuklaydi. Kompyuter yonib,
  // hech kim ishlamay tursa — so'rov ketmaydi (Vercel limiti behuda sarflanmaydi).
  // Ichidagi ma'lumot eski bo'lsa sahifaning o'zi fonda yangilaydi (lib/perf/freshness.ts, N2).
  const prefetchHrefs = Array.from(new Set(allItems.filter((i) => !isLocked(i)).map((i) => i.href)))
  const prefetchSig = prefetchHrefs.join(',')
  useEffect(() => {
    // Lokal ishlab chiqishda o'chiq: `next dev` har bo'limni birinchi so'ralganda kompilyatsiya qiladi —
    // fonda hammasini yuklash kompyuterni bir necha daqiqa band qilib, ochiq sahifani qotirardi
    if (process.env.NODE_ENV === 'development') return
    let cancelled = false
    let running = false
    let lastRun = 0
    const run = async () => {
      if (running || cancelled || document.visibilityState !== 'visible') return
      running = true
      lastRun = Date.now()
      for (const href of prefetchHrefs) {
        if (cancelled) break
        // Ochiq turgan bo'lim ham yuklanadi — aks holda (masalan, Dashboard'dan boshlaganda) unga qaytish sekin bo'lardi
        router.prefetch(href)
        await new Promise((r) => setTimeout(r, 250))
      }
      running = false
    }
    const schedule = () => {
      const ric = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback
      if (ric) ric(() => void run(), { timeout: 3000 })
      else setTimeout(() => void run(), 200)
    }
    const first = setTimeout(schedule, 3000)
    const onActivity = () => { if (lastRun && Date.now() - lastRun > 60_000) schedule() }
    const onVisible = () => { if (document.visibilityState === 'visible') onActivity() }
    window.addEventListener('pointerdown', onActivity, { passive: true })
    window.addEventListener('keydown', onActivity, { passive: true })
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      clearTimeout(first)
      window.removeEventListener('pointerdown', onActivity)
      window.removeEventListener('keydown', onActivity)
      document.removeEventListener('visibilitychange', onVisible)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefetchSig, router])

  const [loggingOut, setLoggingOut] = useState(false)
  async function handleLogout() {
    if (loggingOut) return
    setLoggingOut(true)
    // Serverda chiqish (sessiya cookie'lari o'chadi), keyin brauzerdagi nusxa ham tozalanadi
    // Chiqildi — keyingi kirishda (login yoki PIN) shu vkladka qulflangan holatda boshlanadi
    clearUnlocked()
    try { await fetch('/api/auth/logout', { method: 'POST' }) } catch { /* tarmoq xatosi — baribir davom etamiz */ }
    try { await supabase.auth.signOut({ scope: 'local' }) } catch { /* ignore */ }
    // To'liq qayta yuklash — Next.js keshidagi eski (kirilgan) sahifa ko'rinib qolmasin
    window.location.href = '/login'
  }

  const roleLabel: Record<string, string> = {
    admin: 'Administrator',
    manager: 'Menejer',
    sales: 'Sotuv menejeri',
    designer: 'Dizayner',
    printer: 'Print xodimi',
    worker: 'Seh xodimi',
    accountant: 'Hisobçi',
    uv: 'UV pechat',
  }

  return (
    <>
      {/* Mobile hamburger */}
      <button
        onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
        className="lg:hidden fixed top-4 left-4 z-50 p-2.5 rounded-lg bg-[#373435] text-white"
        aria-label={mobileMenuOpen ? 'Menyuni yopiş' : 'Menyuni oçiş'}
        aria-expanded={mobileMenuOpen}
        aria-controls="app-sidebar"
      >
        {mobileMenuOpen ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
      </button>

      {/* Mobile overlay */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 bg-black/60 backdrop-blur-sm z-30 transition-opacity"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        id="app-sidebar"
        aria-label="Asosiy menyu"
        className={cn(
          'fixed left-0 top-0 h-full bg-[#373435] text-white z-40 flex flex-col',
          mounted && 'transition-all duration-300 ease-in-out',
          isOpen ? 'w-64' : 'w-[72px]',
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        )}
      >
        {/* Logo / Header */}
        <div className={cn(
          "flex items-center h-16 border-b border-white/10 flex-shrink-0",
          mounted && "transition-all",
          isOpen ? "justify-between px-4" : "justify-center px-2"
        )}>
          {/* Logo — ochiq panelda (oq variant); yig'ilgan panelda joy yo'q, faqat ochish tugmasi */}
          {isOpen ? (
            <Link href="/" className="min-w-0 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-white/60 max-lg:ml-14" aria-label="birtizim — barça bölimlar">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/birtizim-logo-white.svg" alt="birtizim" className="h-7 w-auto" />
            </Link>
          ) : null}
          <button
            onClick={toggleOpen}
            className="hidden lg:flex p-2 rounded-lg hover:bg-white/10 text-white/60 hover:text-white transition-all flex-shrink-0"
            title={isOpen ? "Panelni yopiş (Ctrl+B)" : "Panelni oçiş (Ctrl+B)"}
            aria-label={isOpen ? "Panelni yopiş" : "Panelni oçiş"}
            aria-expanded={isOpen}
          >
            {isOpen ? <ChevronLeft size={18} aria-hidden="true" /> : <ChevronRight size={18} aria-hidden="true" />}
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 py-3 px-2.5 overflow-y-auto overflow-x-hidden">
          <MotionProvider>
          {/* Joriy bölim: yirik qisqa nom (boş ekrandagi kartochka bilan bir xil) va barça bölimlarga qaytiş */}
          {currentModule && isOpen && (
            <div className="px-3 pt-2 pb-4">
              <p className="text-[2.5rem] font-semibold leading-none tracking-[-0.04em] text-white">{currentModule.short}</p>
              <p className="mt-1.5 text-sm font-medium text-white/60">{currentModule.name}</p>
            </div>
          )}
          {allowedModules.length > 1 && (
            <Link
              href="/"
              onClick={() => setMobileMenuOpen(false)}
              title={!isOpen ? 'Barça bölimlar' : undefined}
              aria-label="Barça bölimlar"
              className={cn('mb-3 flex items-center gap-3 rounded-lg border border-white/15 text-white/75 hover:bg-white/10 hover:text-white transition-colors outline-none focus-visible:ring-2 focus-visible:ring-white/60',
                isOpen ? 'px-3 py-2.5' : 'justify-center p-2.5')}
            >
              <LayoutGrid size={20} className="flex-shrink-0" aria-hidden="true" />
              {isOpen && <span className="text-[15px] font-semibold truncate">Barça bölimlar</span>}
            </Link>
          )}
          <ul className="space-y-1">
            {allItems.map((item: NavItemWithBadge) => {
              // Exact path match OR startsWith for sub-pages (e.g. /clients/123)
              // BUT not if another nav item is a more specific match
              const isExactMatch = pathname === item.href
              const isSubRoute = pathname.startsWith(item.href + '/')
              const hasMoreSpecificNavItem = allItems.some(
                (other) => other.href !== item.href && (pathname === other.href || pathname.startsWith(other.href + '/')) && other.href.startsWith(item.href + '/')
              )
              const extraMatch = (item.match || []).some((p) => pathname === p || pathname.startsWith(p + '/'))
              const routeActive = ((isExactMatch || isSubRoute) && !hasMoreSpecificNavItem) || extraMatch
              // Bosilgan zahoti (sahifa yuklanishini kutmasdan) faol bo'ladi — fon darhol sirpanadi
              const isActive = pendingHref ? pendingHref === item.href : routeActive
              if (item.lockedFor?.includes(userRole) || item.lockedFor?.includes(`position:${(currentUser.position || '').toLowerCase()}`)) {
                return (
                  <li key={item.href}>
                    <span
                      role="link"
                      aria-disabled="true"
                      title={`${item.label} — faqat admin uchun`}
                      aria-label={`${item.label} (ruxsat yo'q)`}
                      className="relative flex items-center gap-3 px-3 py-2.5 rounded-lg text-white/60 opacity-40 cursor-not-allowed select-none"
                    >
                      <item.icon size={20} className="relative flex-shrink-0 text-white/50" aria-hidden="true" />
                      {isOpen && <span className="relative text-sm font-medium truncate flex-1 text-white/75">{item.label}</span>}
                      {isOpen && <Lock size={14} className="relative text-white/50" aria-hidden="true" />}
                    </span>
                  </li>
                )
              }
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    // Next'ning o'z avto-yuklashi öçiq: u har sahifa oçilganda 7 ta og'ir sahifani BIRDANIGA so'rab, Kanban bilan
                    // tarmoq uçun tortişardi. Uning o'rniga yuqoridagi navbatli fon yuklash (N1) + ustiga kelganda/bosilganda
                    prefetch={false}
                    onMouseEnter={() => { if (!routeActive) router.prefetch(item.href) }}
                    onFocus={() => { if (!routeActive) router.prefetch(item.href) }}
                    // Telefon (hover yo'q) va tez bosish: barmoq/tugma bosilgan zahoti yuklash boshlanadi (~100 ms yutuq)
                    onPointerDown={() => { if (!routeActive) router.prefetch(item.href) }}
                    onClick={() => { setMobileMenuOpen(false); if (!routeActive) setPendingHref(item.href) }}
                    title={!isOpen ? item.label : undefined}
                    aria-label={!isOpen ? item.label : undefined}
                    aria-keyshortcuts={item.hotkey}
                    aria-current={routeActive ? 'page' : undefined}
                    className={cn(
                      'relative flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors duration-200 group outline-none focus-visible:ring-2 focus-visible:ring-white/60',
                      isActive ? 'text-[#373435]' : 'text-white/70 hover:bg-white/10 hover:text-white'
                    )}
                  >
                    {/* Faol fon — bitta element, bandlar orasida sirpanib o'tadi (layoutId) */}
                    {isActive && (
                      <m.span layoutId="sidebar-active" aria-hidden="true"
                        className="absolute inset-0 rounded-lg bg-white"
                        transition={{ type: 'spring', stiffness: 500, damping: 38 }}>
                      </m.span>
                    )}
                    <item.icon
                      size={20}
                      className={cn(
                        'relative flex-shrink-0 transition-colors',
                        isActive ? 'text-[#373435]' : 'text-white/60 group-hover:text-white'
                      )}
                    />
                    {isOpen && (
                      <span className={cn(
                        'relative text-[15px] truncate transition-colors flex-1',
                        isActive ? 'font-bold text-[#373435]' : 'font-medium text-white/80 group-hover:text-white'
                      )}>
                        {item.label}
                      </span>
                    )}
                    {/* Badge */}
                    {isOpen && item.badge && item.badge > 0 && (
                      <span className="relative bg-red-500 text-white text-2xs font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center">
                        {item.badge}
                      </span>
                    )}
                  </Link>
                </li>
              )
            })}
          </ul>
          </MotionProvider>
        </nav>

        {/* Bottom section */}
        <div className="border-t border-white/10 p-2.5 space-y-1 flex-shrink-0">

          {/* Bildirişnomalar tarixi — admin hisoblariga bildirişnoma yozilmaydi */}
          {userRole !== 'admin' && <NotificationBell expanded={isOpen} />}

          {/* Yorug'/qorong'i rejim — profil ustida */}
          <ThemeToggle expanded={isOpen} />

          {/* User info + logout */}
          <div className={cn(
            'flex items-center gap-2 rounded-lg',
            // Yig'ilgan panelda: avatar ustida, chiqish tugmasi ostida (ustma-ust)
            !isOpen ? 'flex-col justify-center p-0.5' : 'p-0.5'
          )}>
            {/* Profil — Sozlamalardagi "Mening profilim" bilan bir xil sahifa (/profile) */}
            <Link
              href="/profile"
              onClick={() => setMobileMenuOpen(false)}
              title="Profil sozlamalari (tahrirlaş)"
              aria-label="Profil sozlamalarini oçiş"
              aria-current={pathname === '/profile' ? 'page' : undefined}
              className={cn(
                'flex items-center rounded-lg cursor-pointer hover:bg-white/10 active:bg-white/15 transition-colors group select-none',
                pathname === '/profile' && 'bg-white/10',
                isOpen ? 'gap-3 px-2.5 py-1.5 flex-1 min-w-0' : 'p-1 justify-center'
              )}
            >
              <div className="relative w-9 h-9 rounded-full overflow-hidden flex-shrink-0 shadow-sm border border-white/20 group-hover:border-white/50 transition-colors">
                {currentUser.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={currentUser.avatarUrl}
                    alt={currentUser.fullName || currentUser.name}
                    className="w-full h-full object-cover rounded-full"
                  />
                ) : (
                  <div className="w-full h-full bg-white/15 flex items-center justify-center rounded-full">
                    <span className="text-xs font-bold text-white">
                      {/* Faqat harflardan: "(Panel) Admin" → "PA" */}
                      {(((currentUser.fullName || currentUser.name || 'A').match(/[A-Za-zÀ-ɏЀ-ӿ]+/g) || ['A'])
                        .slice(0, 2).map(w => w[0]).join('')).toUpperCase()}
                    </span>
                  </div>
                )}
              </div>

              {isOpen && (
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-white truncate leading-none group-hover:text-white transition-colors">
                    {currentUser.fullName || currentUser.name}
                  </p>
                  <p className="text-xs text-white/60 mt-1 truncate">
                    {roleLabel[userRole] || userRole}
                  </p>
                </div>
              )}

              {isOpen && (
                <Edit3 className="w-3.5 h-3.5 text-white/50 group-hover:text-white transition-colors opacity-60 group-hover:opacity-100 flex-shrink-0 mr-1" />
              )}
            </Link>

            {/* Chiqish — panel yig'ilgan bo'lsa ham ko'rinadi */}
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              title="Çiqiş"
              aria-label="Tizimdan çiqiş"
              className="p-2.5 rounded-lg hover:bg-white/10 text-white/60 hover:text-red-400 transition-colors flex-shrink-0 disabled:opacity-50"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>
    </>
  )
}
