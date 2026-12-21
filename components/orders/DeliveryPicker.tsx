'use client'

// "Arxivga yuboriş" oynasidagi "Kim yetkazib berdi?" (egasi, 2026-12-21): buyurtmani Yandex / BTS orqali
// chiqarib yuborgan yoki mijozga yetkazgan xodim(lar) tanlanadi — ularga ball (Sozlamalar → KPI: "Yetkazib beriş").
// Ro'yxat — shu ishga biriktirilgan xodimlar, bo'lmasa hamma seh xodimlari.
// Admin va menejer "Mijoz özi olib ketdi" ni tanlay oladi — ball yozilmaydi.

import { useEffect, useState } from 'react'
import { Check, Loader2, UserRoundCheck } from 'lucide-react'
import { cn } from '@/lib/utils'

export type DeliveryChoice = { workers: string[]; self: boolean }
type Worker = { id: string; full_name: string; position: string | null; role: string }

let cache: Worker[] | null = null

export function DeliveryPicker({ value, onChange, canSelf }: {
  value: DeliveryChoice
  onChange: (v: DeliveryChoice) => void
  /** Admin va menejer — "Mijoz özi olib ketdi" (ball yöq) */
  canSelf: boolean
}) {
  const [workers, setWorkers] = useState<Worker[] | null>(cache)
  const [err, setErr] = useState('')

  useEffect(() => {
    let off = false
    fetch('/api/employees/workers?track=yetkazish', { cache: 'no-store' })
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`); return j })
      .then((j: { workers: Worker[] }) => { cache = j.workers || []; if (!off) setWorkers(cache) })
      .catch((e) => { if (!off && !cache) setErr(e?.message || 'Xodimlar yuklanmadi') })
    return () => { off = true }
  }, [])

  const toggle = (id: string) => {
    const on = value.workers.includes(id)
    onChange({ self: false, workers: on ? value.workers.filter((x) => x !== id) : [...value.workers, id] })
  }

  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold text-gray-900">Kim yetkazib berdi?</p>
      <div className="rounded-xl border border-gray-200 divide-y divide-gray-100 overflow-hidden" role="group" aria-label="Yetkazib bergan xodim">
        {!workers && !err && (
          <p className="flex items-center gap-2 p-3 text-sm text-gray-500"><Loader2 className="w-4 h-4 animate-spin" /> Yuklanmoqda…</p>
        )}
        {err && <p className="p-3 text-sm text-rose-700">{err}</p>}
        {workers?.map((w) => {
          const on = value.workers.includes(w.id)
          return (
            <button key={w.id} type="button" role="checkbox" aria-checked={on} onClick={() => toggle(w.id)}
              className={cn('w-full flex items-center gap-3 px-3.5 py-2.5 text-left transition-colors', on ? 'bg-emerald-50' : 'hover:bg-gray-50')}>
              <span className={cn('w-5 h-5 shrink-0 rounded-md border-2 flex items-center justify-center',
                on ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-gray-300')} aria-hidden="true">
                {on && <Check className="w-3.5 h-3.5" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-gray-900 truncate">{w.full_name}</span>
                <span className="block text-xs text-gray-500">{w.position || w.role}</span>
              </span>
            </button>
          )
        })}
        {canSelf && (
          <button type="button" role="checkbox" aria-checked={value.self}
            onClick={() => onChange({ self: !value.self, workers: [] })}
            className={cn('w-full flex items-center gap-3 px-3.5 py-2.5 text-left transition-colors', value.self ? 'bg-amber-50' : 'hover:bg-gray-50')}>
            <span className={cn('w-5 h-5 shrink-0 rounded-md border-2 flex items-center justify-center',
              value.self ? 'bg-amber-500 border-amber-500 text-white' : 'border-gray-300')} aria-hidden="true">
              {value.self && <Check className="w-3.5 h-3.5" />}
            </span>
            <UserRoundCheck className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-gray-900">Mijoz özi olib ketdi</span>
              <span className="block text-xs text-gray-500">Ball yozilmaydi</span>
            </span>
          </button>
        )}
      </div>
      <p className="text-xs text-gray-500" aria-live="polite">
        {value.self ? 'Hech kimga ball yozilmaydi.'
          : value.workers.length > 1 ? `Ball ${value.workers.length} xodim orasida teng bölinadi.`
          : value.workers.length === 1 ? 'Ball şu xodimga yoziladi.'
          : canSelf ? 'Yetkazib bergan xodimni yoki «Mijoz özi olib ketdi» ni tanlang.' : 'Yetkazib bergan xodimni tanlang.'}
      </p>
    </div>
  )
}
