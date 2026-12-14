'use client'

// «Yozişmalar özgardi» signalini tinglaş (server tomoni — lib/crm/chatSignal.ts). Bitta brauzer oynasida kanalga
// bir marta ulaniladi, tinglovçilar şu ulanişni böliśadi (chat tugmasi, Telegram röyxati, oçiq suhbat, mijoz chati).

import { useEffect, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useDashboardUser } from '@/components/layout/dashboard-shell'

const listeners = new Set<() => void>()
let live: { topic: string; stop: () => void } | null = null

function listen(companyId: string, fn: () => void): () => void {
  const topic = `crm-chats:${companyId}`
  if (live && live.topic !== topic) { live.stop(); live = null }
  if (!live) {
    const supabase = createClient()
    const ch = supabase.channel(topic).on('broadcast', { event: 'changed' }, () => { listeners.forEach((l) => l()) }).subscribe()
    live = { topic, stop: () => { void supabase.removeChannel(ch) } }
  }
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
    if (!listeners.size && live) { live.stop(); live = null }
  }
}

/** Yozişmalar özgarganda `onChange` çaqiriladi (ketma-ket signallar 600 ms ga yiğiladi; yaşirin oynada — qaytilganda) */
export function useChatSignal(onChange: () => void) {
  const companyId = useDashboardUser()?.companyId
  const ref = useRef(onChange)
  ref.current = onChange
  useEffect(() => {
    if (!companyId) return
    let t: number | null = null, dirty = false
    const fire = () => { t = null; dirty = false; ref.current() }
    const kick = () => {
      if (document.visibilityState !== 'visible') { dirty = true; return }
      if (t) window.clearTimeout(t)
      t = window.setTimeout(fire, 600)
    }
    const onBack = () => { if (dirty && document.visibilityState === 'visible') kick() }
    const stop = listen(companyId, kick)
    document.addEventListener('visibilitychange', onBack)
    return () => { stop(); if (t) window.clearTimeout(t); document.removeEventListener('visibilitychange', onBack) }
  }, [companyId])
}
