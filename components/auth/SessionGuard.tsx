'use client'

// Sessiya qo'riqchisi: kirish kaliti (access token) har soatda yangilanadi. Yangilash bir zum kechiksa yoki parallel
// so'rovlar xalaqit bersa, server API so'rovini "Unauthorized" (401) bilan rad etadi — so'rov serverda hech narsa
// bajarmagan bo'ladi. Shunda sessiya brauzerda yangilanadi va so'rov BIR MARTA qayta yuboriladi.
// Yana 401 bo'lsa — "Sessiya tugadi" oynasi va kirish sahifasi.

import { useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { alertDialog } from '@/components/ui/app-dialog'

let installed = false
let refreshing: Promise<boolean> | null = null
let expiredShown = false

function sameOriginApi(input: RequestInfo | URL): boolean {
  try {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const u = new URL(url, window.location.origin)
    return u.origin === window.location.origin && u.pathname.startsWith('/api/') && !u.pathname.startsWith('/api/auth/')
  } catch {
    return false
  }
}

export function SessionGuard() {
  useEffect(() => {
    if (installed || typeof window === 'undefined') return
    installed = true
    const original = window.fetch.bind(window)
    const supabase = createClient()

    // Bir vaqtda bitta yangilash — parallel so'rovlar bir-birining kalitini "eskirtib" qo'ymasin
    const refreshOnce = () => {
      if (!refreshing) {
        refreshing = supabase.auth.refreshSession()
          .then(({ data, error }) => !error && Boolean(data.session))
          .catch(() => false)
          .finally(() => { setTimeout(() => { refreshing = null }, 2000) })
      }
      return refreshing
    }

    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const res = await original(input, init)
      if (res.status !== 401 || !sameOriginApi(input)) return res
      // Tana (body) faqat matn/JSON bo'lsa qayta yuboriladi (fayl oqimlari emas)
      const body = init?.body
      if (body && typeof body !== 'string' && !(body instanceof URLSearchParams) && !(body instanceof FormData) && !(body instanceof Blob)) return res
      const ok = await refreshOnce()
      if (ok) {
        const again = await original(input, init)
        if (again.status !== 401) return again
      }
      if (!expiredShown) {
        expiredShown = true
        void alertDialog({ title: 'Sessiya tugadi', message: 'Davom etiş uçun qayta kiring.', tone: 'warning', okLabel: 'Kiriş' })
          .then(() => { window.location.href = '/login' })
      }
      return res
    }
  }, [])
  return null
}
