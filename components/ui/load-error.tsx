'use client'

// Ma'lumot yuklanmadi — "bo'sh" deb ko'rsatish o'rniga aniq xabar va "Qayta uriniş" (HOLAT.md I2).
// Kanbandagi banner (app/(dashboard)/orders/page.tsx) bilan bir xil ko'rinish.
//
//   {loadErr && <LoadError message={loadErr} stale={rows.length > 0} onRetry={reload} />}
//   ...va bo'sh holat faqat `!loadErr` bo'lganda chiziladi.

import { AlertCircle, RefreshCw } from 'lucide-react'
import { cn } from '@/lib/utils'

export function LoadError({ message, onRetry, stale, className }: {
  message?: string
  onRetry?: () => void
  /** Ekranda oldingi ma'lumot qolgan bo'lsa — "eski bo'lishi mumkin" deb qo'shiladi */
  stale?: boolean
  className?: string
}) {
  return (
    <div role="alert" className={cn('flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800', className)}>
      <span className="inline-flex items-center gap-2">
        <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
        {message || "Maʼlumot yuklanmadi. Internetni tekşiring."}{stale ? ' — körinayotganlar eski bölişi mumkin' : ''}
      </span>
      {onRetry && (
        <button type="button" onClick={onRetry}
          className="h-8 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0">
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Qayta uriniş
        </button>
      )}
    </div>
  )
}
