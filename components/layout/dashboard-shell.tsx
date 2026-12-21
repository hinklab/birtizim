'use client'

import { useState, useEffect, useCallback, createContext, useContext } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { CrmChatDock } from '@/components/crm/CrmChatDock'
import { DEFAULT_COMPANY_CONFIG, type CompanyConfig } from '@/lib/company/config'
import { CompanyConfigContext } from '@/lib/company/context'
import { setCompanyFeatures, setManychatPage } from '@/lib/company/features'
import { blockedRedirect } from '@/lib/modules'
import { Sidebar } from '@/components/layout/sidebar'
import { TabHotkeys } from '@/components/layout/TabHotkeys'
import { SessionGuard } from '@/components/auth/SessionGuard'
import { PinGate } from '@/components/auth/PinGate'
import { PerfMonitor } from '@/components/perf/PerfMonitor'
import { PresenceTracker } from '@/components/presence/PresenceTracker'
import { OfflineBanner } from '@/components/layout/OfflineBanner'
import { NotificationToaster } from '@/components/notify/NotificationToaster'
import { AppPush } from '@/components/push/AppPush'
import type { ProfileUser } from '@/lib/auth/profileUser'
import { cn } from '@/lib/utils'
import { usePreventWindowFileDrop } from '@/lib/hooks/useFileDrop'

const BG_EVENT = 'pf-background'
/** Profil sahifasidan: orqa fonni shu zahoti almashtirish ('' yoki 'none' — rasmsiz, tekis fon) */
export function setLiveBackground(url: string) {
  window.dispatchEvent(new CustomEvent(BG_EVENT, { detail: url }))
}

// Layout serverda aniqlagan foydalanuvchi (rol bilan) — sahifalar qayta so'ramasin
const DashboardUserContext = createContext<ProfileUser | null>(null)
export function useDashboardUser() {
  return useContext(DashboardUserContext)
}

interface DashboardShellProps {
  user: ProfileUser
  company?: CompanyConfig
  /** Kompaniyaning ManyChat sahifasi (Tashqi ulanishlar) */
  manychatPage?: string | null
  initialOpen?: boolean
  children: React.ReactNode
}

export function DashboardShell({ user, company = DEFAULT_COMPANY_CONFIG, manychatPage, initialOpen = true, children }: DashboardShellProps) {
  // Qo'shimchalar — sahifalar chizilishidan oldin (hasFeature() shu ro'yxatga qaraydi)
  setCompanyFeatures(company.features)
  setManychatPage(manychatPage)
  // Admin o'chirgan bo'lim yoki bandning manzili to'g'ridan ochilsa — ochiq sahifaga qaytariladi
  const pathname = usePathname()
  const router = useRouter()
  const blocked = blockedRedirect(pathname, user.role || '', company)
  useEffect(() => { if (blocked) router.replace(blocked) }, [blocked, router])
  const [isOpen, setIsOpen] = useState(initialOpen)
  const [mounted, setMounted] = useState(false)
  // Shaxsiy orqa fon rasmi (bo'sh yoki 'none' — rasmsiz, tekis fon; 2026-12-09 dan standart rasm yo'q)
  const [background, setBackground] = useState(user.backgroundUrl || '')
  const hasImage = Boolean(background) && background !== 'none'
  useEffect(() => {
    const on = (e: Event) => setBackground(String((e as CustomEvent).detail || ''))
    window.addEventListener(BG_EVENT, on)
    return () => window.removeEventListener(BG_EVENT, on)
  }, [])
  // Fayl yuklash zonasidan tashqariga tashlangan fayl sahifani yopib yubormasin
  usePreventWindowFileDrop()

  useEffect(() => {
    setMounted(true)

    // Sync preference across localStorage and cookies
    try {
      const saved = localStorage.getItem('sidebar_open')
      if (saved !== null) {
        const boolVal = saved === 'true'
        setIsOpen(boolVal)
        document.cookie = `sidebar_open=${boolVal}; path=/; max-age=31536000`
      } else {
        localStorage.setItem('sidebar_open', String(initialOpen))
        document.cookie = `sidebar_open=${initialOpen}; path=/; max-age=31536000`
      }
    } catch {
      // ignore in environments with restricted storage
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      // Check for Ctrl+B or Cmd+B across all keyboard layouts
      if ((e.ctrlKey || e.metaKey) && (e.key?.toLowerCase() === 'b' || e.code === 'KeyB')) {
        const target = e.target as HTMLElement | null
        if (target?.isContentEditable) return
        e.preventDefault()
        setIsOpen(prev => {
          const next = !prev
          try {
            localStorage.setItem('sidebar_open', String(next))
            document.cookie = `sidebar_open=${next}; path=/; max-age=31536000`
          } catch {
            // ignore
          }
          return next
        })
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [initialOpen])

  const handleToggle = useCallback(() => {
    setIsOpen(prev => {
      const next = !prev
      try {
        localStorage.setItem('sidebar_open', String(next))
        document.cookie = `sidebar_open=${next}; path=/; max-age=31536000`
      } catch {
        // ignore
      }
      return next
    })
  }, [])

  return (
    <DashboardUserContext.Provider value={user}>
    <CompanyConfigContext.Provider value={company}>
    <div className={cn('pf-shell relative min-h-screen bg-gray-50 isolate', hasImage && 'has-bg')}>
      {/* Orqa fon — tekis; xodim rasm qo'ygan bo'lsa rasm yumshoq parda ostida (globals.css, .dashboard-bg[data-image]) */}
      <div
        aria-hidden="true"
        className="dashboard-bg pointer-events-none fixed inset-0 -z-10"
        data-image={hasImage ? '' : undefined}
        style={hasImage ? ({ ['--dash-bg' as any]: `url("${background.replace(/"/g, '%22')}")` } as React.CSSProperties) : undefined}
      />
      <Sidebar user={user} isOpen={isOpen} onToggle={handleToggle} mounted={mounted} />
      {/* 1, 2, 3 ... — sahifaning ichki bo'limlari (tablar) */}
      <TabHotkeys />
      {/* Kirish kaliti yangilanishida 'Unauthorized' bo'lsa — sessiyani yangilab, so'rovni qayta yuboradi */}
      {/* DEV: bazasiz ko'rish rejimida (lib/dev/demo.ts) API doim rad etadi — oyna ekranni to'sib qo'ymasin */}
      {user?.id !== 'demo' && <SessionGuard />}
      {/* Sekin kompyuterda xiralashtirish avtomatik o'chadi (Profil → Bu kompyuter) */}
      <PerfMonitor />
      {/* Internet uzilganda hamma sahifada lenta */}
      <OfflineBanner />
      {/* Bildirishnoma: buyurtma xodimning o'z ishiga kelganda (adminda yo'q) */}
      <NotificationToaster employeeId={user?.employeeId} role={user?.role} />
      <AppPush employeeId={user?.employeeId} />
      {/* Onlayn vaqt: xodim saytda qancha faol (admin o'lchanmaydi; hisobot — HR → Onlayn vaqt) */}
      {user?.id !== 'demo' && String(user?.role || '').toLowerCase() !== 'admin' && <PresenceTracker employeeId={user?.employeeId} companyId={user?.companyId} />}
      {/* Yozişmalar — o'ng pastdagi chat tugmasi (admin, menejer, call center rahbari); CRM yoqilgan kompaniyada */}
      {['admin', 'manager', 'cc_supervisor', 'cc_operator'].includes(String(user?.role || '').toLowerCase()) && !company.modulesOff?.includes('crm') && <CrmChatDock />}
      {/* Sayt yopib ochilganda — PIN kod (xodim Sozlamalarda yoqgan bo'lsa) */}
      <PinGate name={user?.fullName || user?.name} avatarUrl={user?.avatarUrl} enabled={user?.pinEnabled} />
      <main
        className={cn(
          'app-glass min-h-screen',
          mounted && 'transition-[margin] duration-300 ease-in-out',
          isOpen ? 'lg:ml-64' : 'lg:ml-[calc(72*var(--px))]'
        )}
      >
        <div className="pf-content pt-16 lg:pt-0">
          {blocked ? null : children}
        </div>
      </main>
    </div>
    </CompanyConfigContext.Provider>
    </DashboardUserContext.Provider>
  )
}
