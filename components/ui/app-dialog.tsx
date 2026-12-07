'use client'

// Brauzerning o'z oynalari (window.confirm / window.alert) o'rniga — sayt dizaynidagi oyna,
// oq va qorong'i rejimda (ranglar app/theme-dark.css orqali avtomatik).
//
//   if (!(await confirmDialog({ title: 'Buyurtma bekor qilinsinmi?', tone: 'danger', confirmLabel: 'Bekor qiliş' }))) return
//   await alertDialog({ title: 'Saqlab bölmadi', message: err.message, tone: 'error' })
//   const v = await choiceDialog({ title, options: [{ value: 'delete', label: 'Öçiriş', tone: 'danger' }, ...] })
//
// <AppDialogHost /> app/layout.tsx da bir marta joylangan. U yo'q bo'lsa — brauzer oynasiga qaytadi.

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, CheckCircle2, CircleHelp, Info, Trash2, XCircle } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export type DialogTone = 'danger' | 'warning' | 'info' | 'success' | 'error' | 'question'
type ButtonTone = 'primary' | 'danger' | 'neutral'

export type DialogOption<T extends string> = { value: T; label: string; tone?: ButtonTone }

type Request = {
  title: string
  message?: string
  tone: DialogTone
  /** Chapdan o'ngga; oxirgisi — asosiy tugma */
  options: DialogOption<string>[]
  /** Esc / fon bosilganda qaytadigan qiymat (null — "yopildi") */
  dismissValue: string | null
  /** Oyna ochilganda fokus qaysi tugmada (xavfli amalda — bekor qilishda) */
  focusIndex: number
  resolve: (value: string | null) => void
}

const queue: Request[] = []
let notify: (() => void) | null = null

function enqueue(r: Omit<Request, 'resolve'>, fallback: () => string | null): Promise<string | null> {
  if (!notify || typeof document === 'undefined') return Promise.resolve(fallback())
  return new Promise((resolve) => {
    queue.push({ ...r, resolve })
    notify?.()
  })
}

/** Bir nechta tanlovli oyna. Esc yoki fon bosilsa — null */
export function choiceDialog<T extends string>(o: {
  title: string
  message?: string
  tone?: DialogTone
  options: DialogOption<T>[]
  /** Fokus qaysi tugmada (indeks). Standart — oxirgi (asosiy) tugma */
  focusIndex?: number
}): Promise<T | null> {
  return enqueue(
    { title: o.title, message: o.message, tone: o.tone || 'question', options: o.options, dismissValue: null, focusIndex: o.focusIndex ?? o.options.length - 1 },
    () => (window.confirm([o.title, o.message].filter(Boolean).join('\n\n')) ? o.options[o.options.length - 1].value : null)
  ) as Promise<T | null>
}

/** Ha / Yo'q oynasi. true — tasdiqlandi */
export async function confirmDialog(o: {
  title: string
  message?: string
  tone?: 'danger' | 'warning' | 'question' | 'info'
  confirmLabel?: string
  cancelLabel?: string
}): Promise<boolean> {
  const danger = o.tone === 'danger'
  const v = await enqueue(
    {
      title: o.title,
      message: o.message,
      tone: o.tone || 'question',
      options: [
        { value: 'no', label: o.cancelLabel || 'Yöq', tone: 'neutral' },
        { value: 'yes', label: o.confirmLabel || 'Ha', tone: danger ? 'danger' : 'primary' },
      ],
      dismissValue: 'no',
      // Öçirish kabi qaytarib bo'lmaydigan amalda Enter tasodifan tasdiqlab yubormasin
      focusIndex: danger ? 0 : 1,
    },
    () => (window.confirm([o.title, o.message].filter(Boolean).join('\n\n')) ? 'yes' : 'no')
  )
  return v === 'yes'
}

/** Xabar oynasi (bitta tugma) */
export async function alertDialog(o: string | { title: string; message?: string; tone?: 'error' | 'warning' | 'info' | 'success'; okLabel?: string }): Promise<void> {
  const opts = typeof o === 'string' ? { title: o } : o
  await enqueue(
    {
      title: opts.title,
      message: opts.message,
      tone: opts.tone || 'info',
      options: [{ value: 'ok', label: opts.okLabel || 'Tuşunarli', tone: 'primary' }],
      dismissValue: 'ok',
      focusIndex: 0,
    },
    () => { window.alert([opts.title, opts.message].filter(Boolean).join('\n\n')); return 'ok' }
  )
}

const TONE: Record<DialogTone, { icon: LucideIcon; tile: string }> = {
  danger: { icon: Trash2, tile: 'bg-rose-50 text-rose-600 ring-rose-100' },
  error: { icon: XCircle, tile: 'bg-rose-50 text-rose-600 ring-rose-100' },
  warning: { icon: AlertTriangle, tile: 'bg-amber-50 text-amber-600 ring-amber-100' },
  info: { icon: Info, tile: 'bg-blue-50 text-blue-600 ring-blue-100' },
  success: { icon: CheckCircle2, tile: 'bg-emerald-50 text-emerald-600 ring-emerald-100' },
  question: { icon: CircleHelp, tile: 'bg-blue-50 text-blue-600 ring-blue-100' },
}

const BUTTON: Record<ButtonTone, string> = {
  primary: 'bg-[#373435] hover:bg-[#4a4748] text-white border-[#373435] font-bold',
  danger: 'bg-rose-600 hover:bg-rose-700 text-white border-rose-600 font-bold',
  neutral: 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200',
}

export function AppDialogHost() {
  const [, setTick] = useState(0)
  const [mounted, setMounted] = useState(false)
  useEffect(() => {
    setMounted(true)
    notify = () => setTick((n) => n + 1)
    if (queue.length) setTick((n) => n + 1)
    return () => { notify = null }
  }, [])

  const req = mounted ? queue[0] : undefined
  const panelRef = useRef<HTMLDivElement>(null)
  const returnFocusRef = useRef<HTMLElement | null>(null)

  function close(value: string | null) {
    const r = queue.shift()
    setTick((n) => n + 1)
    if (!queue.length) {
      const el = returnFocusRef.current
      returnFocusRef.current = null
      setTimeout(() => el?.focus?.({ preventScroll: true }), 0)
    }
    r?.resolve(value)
  }

  // Ochilganda: fokus tugmaga, sahifa aylanmaydi; Esc — yopish, Tab — oyna ichida aylanadi
  useEffect(() => {
    if (!req) return
    if (!returnFocusRef.current) returnFocusRef.current = document.activeElement as HTMLElement | null
    const buttons = Array.from(panelRef.current?.querySelectorAll<HTMLButtonElement>('button') || [])
    ;(buttons[req.focusIndex] || buttons[buttons.length - 1])?.focus({ preventScroll: true })
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(req.dismissValue); return }
      if (e.key !== 'Tab' || !buttons.length) return
      const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
      e.preventDefault()
      buttons[(i + (e.shiftKey ? buttons.length - 1 : 1)) % buttons.length].focus()
    }
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      document.body.style.overflow = prevOverflow
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [req])

  if (!req) return null
  const { icon: Icon, tile } = TONE[req.tone]

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-900/50 animate-in fade-in duration-150"
      onMouseDown={(e) => { if (e.target === e.currentTarget) close(req.dismissValue) }}
    >
      <div
        ref={panelRef}
        role={req.options.length > 1 ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-labelledby="app-dialog-title"
        aria-describedby={req.message ? 'app-dialog-message' : undefined}
        className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-2xl animate-in fade-in zoom-in-95 duration-150"
      >
        <div className="flex items-start gap-4 px-6 pt-6">
          <span className={cn('w-11 h-11 shrink-0 rounded-xl ring-1 flex items-center justify-center', tile)} aria-hidden="true">
            <Icon className="w-5 h-5" />
          </span>
          <div className="min-w-0 flex-1 pt-0.5">
            <h2 id="app-dialog-title" className="text-base font-semibold leading-snug text-slate-900 break-words">{req.title}</h2>
            {req.message && (
              <p id="app-dialog-message" className="mt-1.5 text-sm leading-relaxed text-slate-600 whitespace-pre-line break-words">{req.message}</p>
            )}
          </div>
        </div>
        <div className="mt-6 flex flex-wrap justify-end gap-2 px-6 pb-5">
          {req.options.map((o) => (
            <button
              key={o.value}
              type="button"
              onClick={() => close(o.value)}
              className={cn(
                'h-10 px-4 rounded-xl border text-sm font-semibold transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2',
                BUTTON[o.tone || 'neutral']
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body
  )
}
