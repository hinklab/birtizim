'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { startAppPush } from '@/lib/push/app'

/** Telefon app'ida kirgan xodimni push'ga ulaydi; Windows dasturida — bildirishnoma bosilsa sahifani ochadi. Oddiy brauzerda — hech narsa */
export function AppPush({ employeeId }: { employeeId?: string | null }) {
  const router = useRouter()
  useEffect(() => {
    const desktop = (window as any).birtizimDesktop
    if (!desktop?.onOpen) return
    return desktop.onOpen((url: string) => { if (typeof url === 'string' && url.startsWith('/')) router.push(url) })
  }, [router])
  useEffect(() => {
    if (!employeeId) return
    let stop = () => {}
    let alive = true
    startAppPush((url) => router.push(url))
      .then((s) => { if (alive) stop = s; else s() })
      .catch((e) => console.warn('push:', e?.message || e))
    return () => { alive = false; stop() }
  }, [employeeId, router])
  return null
}
