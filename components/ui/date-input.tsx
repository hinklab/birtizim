'use client'

// Saytdagi sana maydoni (2026-11-26) — brauzerning "kk/oo/yyyy" maydoni o'rniga, hamma joyda bir xil:
//  • yozish: faqat raqam, nuqtalar o'zi qo'yiladi (26112026 → 26.11.2026);
//  • kalendar: dushanbadan, bugun belgilangan, yakshanba — dam olish (qizil), min/max dan tashqari — o'chiq;
//  • tezkor tugmalar (ixtiyoriy): "Bugun", "Ertaga"…
//  • qiymat — "YYYY-MM-DD" yoki '' (bo'sh).
//
//   <DateInput id="d" value={date} onChange={setDate} min={today} quick={[{ label: 'Ertaga', days: 1 }]} />

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

const MONTHS = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr']
const WEEK = ['Du', 'Se', 'Ço', 'Pa', 'Ju', 'Şa', 'Ya']
const pad = (n: number) => String(n).padStart(2, '0')
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`
/** Bugun — Toshkent vaqti bilan */
export const todayTashkent = () => new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10)
export const plusDaysTashkent = (n: number) => new Date(Date.now() + 5 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10)
const toDmy = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v.slice(8, 10)}.${v.slice(5, 7)}.${v.slice(0, 4)}` : '')
function fromDmy(s: string): string | null {
  const m = s.match(/^(\d{2})\.(\d{2})\.(\d{4})$/)
  if (!m) return null
  const [d, mo, y] = [+m[1], +m[2], +m[3]]
  const dt = new Date(Date.UTC(y, mo - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? `${m[3]}-${m[2]}-${m[1]}` : null
}

export function DateInput({
  id, value, onChange, min, max, quick, className, required, disabled, 'aria-label': ariaLabel, 'aria-describedby': describedBy,
}: {
  id?: string
  value: string
  onChange: (iso: string) => void
  min?: string
  max?: string
  quick?: { label: string; days: number }[]
  className?: string
  required?: boolean
  disabled?: boolean
  'aria-label'?: string
  'aria-describedby'?: string
}) {
  const [text, setText] = useState(toDmy(value))
  const [open, setOpen] = useState(false)
  const [err, setErr] = useState('')
  const base = value || min || todayTashkent()
  const [view, setView] = useState({ y: +base.slice(0, 4), m: +base.slice(5, 7) - 1 })
  const wrapRef = useRef<HTMLDivElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  // Kalendar body'ga (portal) va `fixed` bo'lib chiqadi: kartaning overflow-hidden'i qirqmaydi, qatorni surmaydi.
  // Pastda joy yetmasa — maydon ustida ochiladi (2026-12-09)
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number } | null>(null)
  useLayoutEffect(() => {
    if (!open) { setPos(null); return }
    const place = () => {
      const r = wrapRef.current?.getBoundingClientRect()
      if (!r) return
      const h = popRef.current?.offsetHeight || 340
      const below = window.innerHeight - r.bottom
      const left = Math.max(8, Math.min(r.left, window.innerWidth - 288))
      setPos(below < h + 12 && r.top > below ? { left, bottom: window.innerHeight - r.top + 6 } : { left, top: r.bottom + 6 })
    }
    place()
    // Ochilgandan keyin haqiqiy balandlik bilan yana bir bor
    const raf = requestAnimationFrame(place)
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place) }
  }, [open])

  useEffect(() => { if (toDmy(value) !== text && (value || !text.includes('.'))) setText(toDmy(value)) }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return
    const v = value || min || todayTashkent()
    setView({ y: +v.slice(0, 4), m: +v.slice(5, 7) - 1 })
    const down = (e: MouseEvent) => { const t = e.target as Node; if (!wrapRef.current?.contains(t) && !popRef.current?.contains(t)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false) } }
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', esc, true)
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', esc, true) }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const outOfRange = (d: string) => (min && d < min) || (max && d > max)
  function pick(d: string) {
    if (outOfRange(d)) return
    setErr(''); setText(toDmy(d)); onChange(d); setOpen(false)
  }
  function typed(raw: string) {
    const digits = raw.replace(/\D/g, '').slice(0, 8)
    const t = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter(Boolean).join('.')
    setText(t); setErr('')
    if (digits.length < 8) { if (value) onChange(''); return }
    const d = fromDmy(t)
    if (!d) { setErr('Bunday sana yöq'); onChange(''); return }
    if (outOfRange(d)) { setErr(min && d < min ? `${toDmy(min)} dan oldin bölmaydi` : `${toDmy(max!)} dan keyin bölmaydi`); onChange(''); return }
    onChange(d)
  }

  // Oy to'ri: dushanbadan boshlanadi
  const first = new Date(Date.UTC(view.y, view.m, 1))
  const lead = (first.getUTCDay() + 6) % 7
  const days = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate()
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)]
  const today = todayTashkent()
  const shift = (n: number) => setView(({ y, m }) => { const t = new Date(Date.UTC(y, m + n, 1)); return { y: t.getUTCFullYear(), m: t.getUTCMonth() } })

  return (
    <div ref={wrapRef} className="relative">
      <div className={cn('flex items-center gap-1.5', className)}>
        <input
          id={id} value={text} onChange={(e) => typed(e.target.value)} inputMode="numeric" placeholder="kk.oo.yyyy"
          required={required} disabled={disabled} aria-label={ariaLabel} aria-describedby={describedBy} aria-invalid={Boolean(err) || undefined}
          className="flex-1 min-w-0 h-full bg-transparent border-0 p-0 outline-none shadow-none text-inherit placeholder:text-slate-400 tabular-nums"
          onFocus={() => setOpen(true)}
        />
        <button type="button" onClick={() => setOpen((o) => !o)} disabled={disabled} aria-label="Kalendarni oçiş" aria-expanded={open}
          className="-mr-1 h-8 w-8 shrink-0 inline-flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-100">
          <CalendarDays className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
      {err && <p className="mt-1 text-xs text-rose-600" role="alert">{err}</p>}
      {open && typeof document !== 'undefined' && createPortal(
        <div ref={popRef} role="dialog" aria-label="Sana tanlaş"
          style={{ position: 'fixed', left: pos?.left ?? -9999, top: pos?.top, bottom: pos?.bottom, visibility: pos ? 'visible' : 'hidden' }}
          className="z-[130] w-[calc(280*var(--px))] rounded-xl border border-slate-200 bg-white p-3 shadow-xl text-slate-900">
          {quick && quick.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {quick.map((q) => {
                const d = plusDaysTashkent(q.days)
                return (
                  <button key={q.label} type="button" disabled={Boolean(outOfRange(d))} onClick={() => pick(d)}
                    className={cn('h-8 px-2.5 rounded-lg border text-xs font-medium disabled:opacity-40', value === d ? 'border-[#373435] bg-[#373435] text-white' : 'border-slate-200 text-slate-700 hover:bg-slate-50')}>
                    {q.label}
                  </button>
                )
              })}
            </div>
          )}
          <div className="flex items-center justify-between mb-1.5">
            <button type="button" onClick={() => shift(-1)} aria-label="Oldingi oy" className="h-8 w-8 inline-flex items-center justify-center rounded-md text-slate-600 hover:bg-slate-100"><ChevronLeft className="w-4 h-4" /></button>
            <span className="text-sm font-semibold text-slate-900">{MONTHS[view.m]} {view.y}</span>
            <button type="button" onClick={() => shift(1)} aria-label="Keyingi oy" className="h-8 w-8 inline-flex items-center justify-center rounded-md text-slate-600 hover:bg-slate-100"><ChevronRight className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-7 gap-0.5 text-center">
            {WEEK.map((w, i) => <span key={w} className={cn('h-7 flex items-center justify-center text-2xs font-semibold', i === 6 ? 'text-rose-500' : 'text-slate-400')}>{w}</span>)}
            {cells.map((d, i) => {
              if (d === null) return <span key={`e${i}`} />
              const v = iso(view.y, view.m, d)
              const sel = v === value
              const off = Boolean(outOfRange(v))
              const sunday = (i % 7) === 6
              return (
                <button key={v} type="button" disabled={off} onClick={() => pick(v)} aria-pressed={sel} aria-label={toDmy(v)}
                  className={cn('h-9 rounded-lg text-sm tabular-nums transition-colors disabled:opacity-30 disabled:cursor-not-allowed',
                    sel ? 'bg-[#373435] text-white font-semibold' : v === today ? 'ring-1 ring-slate-300 font-semibold text-slate-900 hover:bg-slate-100' : sunday ? 'text-rose-600 hover:bg-slate-100' : 'text-slate-700 hover:bg-slate-100')}>
                  {d}
                </button>
              )
            })}
          </div>
        </div>,
        document.body,
      )}
    </div>
  )
}
