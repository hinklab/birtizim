'use client'

// Internet uzilganda hamma sahifa tepasida «Internet yo'q» lentasi chiqadi (sayt jim qotib qolgandek ko'rinmasin).
// Qaytganda 3 soniya «Internet qaytdi» ko'rinib, yo'qoladi. Supabase o'zi qayta ulanadi — sahifani yangilash shart emas.

import { useEffect, useState } from 'react'
import { Wifi, WifiOff } from 'lucide-react'
import { cn } from '@/lib/utils'

export function OfflineBanner() {
  const [state, setState] = useState<'online' | 'offline' | 'back'>('online')

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const goOff = () => { clearTimeout(timer); setState('offline') }
    const goOn = () => {
      clearTimeout(timer)
      setState((s) => (s === 'offline' ? 'back' : 'online'))
      timer = setTimeout(() => setState('online'), 3000)
    }
    if (navigator.onLine === false) setState('offline')
    window.addEventListener('offline', goOff)
    window.addEventListener('online', goOn)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('offline', goOff)
      window.removeEventListener('online', goOn)
    }
  }, [])

  if (state === 'online') return null
  const off = state === 'offline'
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-2 z-[100] flex justify-center px-3"
    >
      <div
        className={cn(
          'flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-white shadow-lg',
          off ? 'bg-slate-900' : 'bg-emerald-600'
        )}
      >
        {off ? <WifiOff className="h-4 w-4 shrink-0 text-amber-300" /> : <Wifi className="h-4 w-4 shrink-0" />}
        <span>{off ? "Internet yo'q — ulanish tiklanishi kutilmoqda" : 'Internet qaytdi'}</span>
      </div>
    </div>
  )
}
