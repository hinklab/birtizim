'use client'

// Saytdagi oy maydoni (2026-12-14) — brauzerning type="month" maydoni o'rniga, DateInput (date-input.tsx) uslubida:
//  • tugma: «Dekabr 2026»; bosilganda — yil va 12 oy to'ri; joriy oy belgilangan, min/max dan tashqari — o'chiq;
//  • qiymat — "YYYY-MM" yoki '' (bo'sh).
//
//   <MonthInput id="m" value={month} onChange={setMonth} max={thisMonth} />

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

const MONTHS = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr']
const SHORT = ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'Iyun', 'Iyul', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek']
const pad = (n: number) => String(n).padStart(2, '0')
/** Joriy oy — Toshkent vaqti bilan, "YYYY-MM" */
export const monthTashkent = () => new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 7)
const valid = (v: string) => /^\d{4}-\d{2}$/.test(v)
const label = (v: string) => (valid(v) ? `${MONTHS[+v.slice(5, 7) - 1]} ${v.slice(0, 4)}` : '')

export function MonthInput({
  id, value, onChange, min, max, className, disabled, placeholder = 'Oyni tanlang', 'aria-label': ariaLabel,
}: {
  id?: string
  value: string
  onChange: (ym: string) => void
  min?: string
  max?: string
  className?: string
  disabled?: boolean
  placeholder?: string
  'aria-label'?: string
}) {
  const [open, setOpen] = useState(false)
  const [year, setYear] = useState(() => +(valid(value) ? value : monthTashkent()).slice(0, 4))
  const wrapRef = useRef<HTMLButtonElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  // Ochiladigan oyna body'ga (portal) va `fixed` bo'lib chiqadi; pastda joy yetmasa — ustida (DateInput bilan bir xil)
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number } | null>(null)
  useLayoutEffect(() => {
    if (!open) { setPos(null); return }
    const place = () => {
      const r = wrapRef.current?.getBoundingClientRect()
      if (!r) return
      const h = popRef.current?.offsetHeight || 230
      const below = window.innerHeight - r.bottom
      const left = Math.max(8, Math.min(r.left, window.innerWidth - 268))
      setPos(below < h + 12 && r.top > below ? { left, bottom: window.innerHeight - r.top + 6 } : { left, top: r.bottom + 6 })
    }
    place()
    const raf = requestAnimationFrame(place)
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place) }
  }, [open])

  useEffect(() => {
    if (!open) return
    setYear(+(valid(value) ? value : max && monthTashkent() > max ? max : monthTashkent()).slice(0, 4))
    const down = (e: MouseEvent) => { const t = e.target as Node; if (!wrapRef.current?.contains(t) && !popRef.current?.contains(t)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); wrapRef.current?.focus() } }
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', esc, true)
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', esc, true) }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const outOfRange = (v: string) => Boolean((min && v < min) || (max && v > max))
  const now = monthTashkent()
  const pick = (v: string) => { if (outOfRange(v)) return; onChange(v); setOpen(false); wrapRef.current?.focus() }

  return (
    <>
      <button
        ref={wrapRef} id={id} type="button" disabled={disabled} onClick={() => setOpen((o) => !o)}
        aria-label={ariaLabel} aria-haspopup="dialog" aria-expanded={open}
        className={cn('inline-flex items-center justify-between gap-2 text-left disabled:opacity-50', className)}
      >
        <span className={cn('truncate', !valid(value) && 'text-slate-400')}>{label(value) || placeholder}</span>
        <CalendarDays className="w-4 h-4 shrink-0 text-slate-500" aria-hidden="true" />
      </button>
      {open && typeof document !== 'undefined' && createPortal(
        <div ref={popRef} role="dialog" aria-label="Oy tanlaş"
          style={{ position: 'fixed', left: pos?.left ?? -9999, top: pos?.top, bottom: pos?.bottom, visibility: pos ? 'visible' : 'hidden' }}
          className="z-[130] w-[calc(260*var(--px))] rounded-xl border border-slate-200 bg-white p-3 shadow-xl text-slate-900">
          <div className="flex items-center justify-between mb-2">
            <button type="button" onClick={() => setYear((y) => y - 1)} disabled={Boolean(min) && year <= +min!.slice(0, 4)} aria-label="Oldingi yil"
              className="h-8 w-8 inline-flex items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-30"><ChevronLeft className="w-4 h-4" /></button>
            <span className="text-sm font-semibold text-slate-900 tabular-nums">{year}</span>
            <button type="button" onClick={() => setYear((y) => y + 1)} disabled={Boolean(max) && year >= +max!.slice(0, 4)} aria-label="Keyingi yil"
              className="h-8 w-8 inline-flex items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-30"><ChevronRight className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {SHORT.map((m, i) => {
              const v = `${year}-${pad(i + 1)}`
              const sel = v === value
              const off = outOfRange(v)
              return (
                <button key={v} type="button" disabled={off} onClick={() => pick(v)} aria-pressed={sel} aria-label={`${MONTHS[i]} ${year}`}
                  className={cn('h-10 rounded-lg text-sm transition-colors disabled:opacity-30 disabled:cursor-not-allowed',
                    sel ? 'bg-[#373435] text-white font-semibold' : v === now ? 'ring-1 ring-slate-300 font-semibold text-slate-900 hover:bg-slate-100' : 'text-slate-700 hover:bg-slate-100')}>
                  {m}
                </button>
              )
            })}
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}
