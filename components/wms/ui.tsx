'use client'

// Ombor sahifalari uchun umumiy ko'rinish bo'laklari (tugma, maydon, oyna qobig'i) va API chaqiruvi.

import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Modal } from '@/components/ui/modal'

export const INPUT = 'h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-slate-400 placeholder:text-slate-400'
export const BTN = 'h-10 px-4 rounded-lg text-sm font-medium inline-flex items-center justify-center gap-1.5 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:opacity-50'
export const BTN_DARK = cn(BTN, 'bg-[#373435] hover:bg-[#4a4748] text-white')
export const BTN_LIGHT = cn(BTN, 'bg-white ring-1 ring-slate-200 hover:bg-slate-50 text-slate-800')
export const LABEL = 'block text-xs font-medium text-slate-600 mb-1'

export const todayIso = () => new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10) // Toşkent vaqti
export const fmtDate = (iso: string) => iso.slice(0, 10).split('-').reverse().join('.')

export async function api<T = any>(url: string, init?: RequestInit): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const res = await fetch(url, { cache: 'no-store', ...init, headers: init?.body ? { 'Content-Type': 'application/json' } : undefined })
    const j = await res.json().catch(() => ({}))
    return res.ok ? { ok: true, data: j } : { ok: false, error: j?.error || `Xato (${res.status})` }
  } catch {
    return { ok: false, error: 'Internet yöq yoki server javob bermadi' }
  }
}

export function Chip({ on, tone, onClick, children }: { on: boolean; tone?: 'amber'; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={cn('h-8 px-3 rounded-full text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-slate-400 tabular-nums',
        on ? (tone === 'amber' ? 'bg-amber-600 text-white' : 'bg-[#373435] text-white')
          : tone === 'amber' ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100' : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50')}>
      {children}
    </button>
  )
}

export function ModalShell({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <Modal isOpen onClose={onClose} contentClassName={cn('bg-white rounded-2xl w-full p-0', wide ? 'max-w-3xl' : 'max-w-lg')}>
      <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
        <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Yopiş" className="w-9 h-9 -mr-2 rounded-lg inline-flex items-center justify-center text-slate-500 hover:bg-slate-100 outline-none focus-visible:ring-2 focus-visible:ring-slate-400">
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
      {children}
    </Modal>
  )
}
