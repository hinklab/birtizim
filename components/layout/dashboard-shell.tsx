'use client'

import { useState, useEffect, useCallback, createContext, useContext } from 'react'
import { Sidebar } from '@/components/layout/sidebar'
import { TabHotkeys } from '@/components/layout/TabHotkeys'
import { SessionGuard } from '@/components/auth/SessionGuard'
import { PinGate } from '@/components/auth/PinGate'
import { PerfMonitor } from '@/components/perf/PerfMonitor'
import { NotificationToaster } from '@/components/notify/NotificationToaster'
import type { ProfileUser } from '@/lib/auth/profileUser'
import { cn } from '@/lib/utils'
import { usePreventWindowFileDrop } from '@/lib/hooks/useFileDrop'

/** Hamma uchun standart orqa fon */
export const DEFAULT_BACKGROUND = '/bg/dashboard-bg.jpg'
const BG_EVENT = 'pf-background'
/** Profil sahifasidan: orqa fonni shu zahoti almashtirish ('' — standart) */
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
  initialOpen?: boolean
  children: React.ReactNode
}

export function DashboardShell({ user, initialOpen = true, children }: DashboardShellProps) {
  const [isOpen, setIsOpen] = useState(initialOpen)
  const [mounted, setMounted] = useState(false)
  // Shaxsiy orqa fon (bo'sh — standart)
  const [background, setBackground] = useState(user.backgroundUrl || '')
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
    <div className="pf-shell relative min-h-screen bg-gray-50 isolate">
      {/* Orqa fon — rasm yumshoq oq qatlam ostida: kontentga xalal bermaydi, shisha kartalar uchun rang beradi */}
      <div
        aria-hidden="true"
        className="dashboard-bg pointer-events-none fixed inset-0 -z-10"
        // 'none' — xodim orqa fon rasmini öçirgan (tekis fon)
        style={background ? ({ ['--dash-bg' as any]: background === 'none' ? 'none' : `url("${background.replace(/"/g, '%22')}")` } as React.CSSProperties) : undefined}
      />
      <Sidebar user={user} isOpen={isOpen} onToggle={handleToggle} mounted={mounted} />
      {/* 1, 2, 3 ... — sahifaning ichki bo'limlari (tablar) */}
      <TabHotkeys />
      {/* Kirish kaliti yangilanishida 'Unauthorized' bo'lsa — sessiyani yangilab, so'rovni qayta yuboradi */}
      {/* DEV: bazasiz ko'rish rejimida (lib/dev/demo.ts) API doim rad etadi — oyna ekranni to'sib qo'ymasin */}
      {user?.id !== 'demo' && <SessionGuard />}
      {/* Sekin kompyuterda xiralashtirish avtomatik o'chadi (Profil → Bu kompyuter) */}
      <PerfMonitor />
      {/* Bildirishnoma: buyurtma xodimning o'z ishiga kelganda (adminda yo'q) */}
      <NotificationToaster employeeId={user?.employeeId} role={user?.role} />
      {/* Sayt yopib ochilganda — PIN kod (xodim Sozlamalarda yoqgan bo'lsa) */}
      <PinGate name={user?.fullName || user?.name} avatarUrl={user?.avatarUrl} enabled={user?.pinEnabled} />
      <main
        className={cn(
          'app-glass min-h-screen',
          mounted && 'transition-[margin] duration-300 ease-in-out',
          isOpen ? 'lg:ml-64' : 'lg:ml-[72px]'
        )}
      >
        <div className="pt-16 lg:pt-0">
          {children}
        </div>
      </main>
    </div>
    </DashboardUserContext.Provider>
  )
}
