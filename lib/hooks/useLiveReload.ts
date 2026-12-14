'use client'

// Röyxatni yangilab turiş: har N soniyada so'raş örniga — bazada özgariş bölganda (Supabase Realtime) va oynaga
// qaytilganda; zaxira sifatida kamdan-kam so'raladi (2026-12-14, tezlik 5-bosqiç — server çaqiruvlarini kamaytiriş).
//   useLiveReload(load, { tables: ['leads'], fallbackMs: 90_000 })
// Qoida: sahifa körinmayotganda so'ralmaydi (qaytilganda bir marta yangilanadi); ketma-ket özgarişlar bitta
// so'rovga yiğiladi (minGapMs).

import { useEffect, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'

export function useLiveReload(load: () => void | Promise<void>, opts: { tables: string[]; fallbackMs: number; minGapMs?: number; channel: string }) {
  const loadRef = useRef(load)
  loadRef.current = load
  const { fallbackMs, minGapMs = 2000, channel } = opts
  const tables = opts.tables.join(',')
  useEffect(() => {
    let last = Date.now(), timer: number | null = null, dirty = false
    const run = () => { timer = null; last = Date.now(); dirty = false; void loadRef.current() }
    const kick = () => {
      if (document.visibilityState !== 'visible') { dirty = true; return }
      if (timer) return
      timer = window.setTimeout(run, Math.max(400, minGapMs - (Date.now() - last)))
    }
    const onBack = () => { if (document.visibilityState === 'visible' && (dirty || Date.now() - last > Math.min(30_000, fallbackMs))) kick() }
    const i = window.setInterval(() => { if (document.visibilityState === 'visible' && Date.now() - last >= fallbackMs - 5000) kick() }, fallbackMs)
    const supabase = createClient()
    let ch = supabase.channel(channel)
    for (const table of tables.split(',').filter(Boolean)) ch = ch.on('postgres_changes', { event: '*', schema: 'public', table }, kick)
    ch.subscribe()
    window.addEventListener('focus', onBack)
    document.addEventListener('visibilitychange', onBack)
    return () => {
      window.clearInterval(i)
      if (timer) window.clearTimeout(timer)
      void supabase.removeChannel(ch)
      window.removeEventListener('focus', onBack)
      document.removeEventListener('visibilitychange', onBack)
    }
  }, [tables, fallbackMs, minGapMs, channel])
}
