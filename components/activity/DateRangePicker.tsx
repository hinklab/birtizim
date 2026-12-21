'use client'

// Davr tanlagichi (Tarix): bitta tugma — "18–24 noyabr". Ochilganda chapda tez tanlovlar, o'ngda bitta oy kalendari.
// Birinchi bosish — boshlanish, ikkinchisi — tugash (teskari bosilsa o'zi almashadi); oraliq yaxlit tasma bo'lib
// bo'yaladi va sichqoncha yurganda oldindan ko'rinadi. Kelajak kunlari o'chiq. Sahifa ustida ochiladi (portal).

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, m, useReducedMotion, type Variants } from 'motion/react'
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { MotionProvider } from '@/components/motion/MotionProvider'
import { cn } from '@/lib/utils'

const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr']
const MONTHS_CAP = MONTHS.map((x) => x[0].toUpperCase() + x.slice(1))
const WEEKDAYS = ['Du', 'Se', 'Ço', 'Pa', 'Ju', 'Şa', 'Ya']
const pad2 = (n: number) => String(n).padStart(2, '0')
const toIso = (y: number, m0: number, d: number) => `${y}-${pad2(m0 + 1)}-${pad2(d)}`
/** Toshkent vaqti bo'yicha kun (YYYY-MM-DD), n kun oldin */
const dayIso = (n = 0) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' }) }
const parts = (iso: string) => ({ y: +iso.slice(0, 4), m: +iso.slice(5, 7) - 1, d: +iso.slice(8, 10) })
const shiftIso = (iso: string, days: number) => { const p = parts(iso); const dt = new Date(p.y, p.m, p.d + days); return toIso(dt.getFullYear(), dt.getMonth(), dt.getDate()) }

/** "24-noyabr", "18–24 noyabr", "28-oktabr – 3-noyabr" (boshqa yil bo'lsa — yil bilan) */
export function rangeLabel(from: string, to: string) {
  const a = parts(from), b = parts(to)
  const thisYear = +dayIso().slice(0, 4)
  const yr = (p: { y: number }) => (p.y !== thisYear ? ` ${p.y}` : '')
  if (from === to) return `${a.d}-${MONTHS[a.m]}${yr(a)}`
  if (a.y === b.y && a.m === b.m) return `${a.d}–${b.d} ${MONTHS[a.m]}${yr(a)}`
  if (a.y === b.y) return `${a.d}-${MONTHS[a.m]} – ${b.d}-${MONTHS[b.m]}${yr(a)}`
  return `${a.d}-${MONTHS[a.m]} ${a.y} – ${b.d}-${MONTHS[b.m]} ${b.y}`
}

function presets() {
  const today = dayIso()
  const t = parts(today)
  const monthStart = toIso(t.y, t.m, 1)
  const prevEnd = shiftIso(monthStart, -1)
  const pe = parts(prevEnd)
  return [
    { label: 'Bugun', from: today, to: today },
    { label: 'Keça', from: dayIso(1), to: dayIso(1) },
    { label: 'Oxirgi 7 kun', from: dayIso(6), to: today },
    { label: 'Şu oy', from: monthStart, to: today },
    { label: 'Ötgan oy', from: toIso(pe.y, pe.m, 1), to: prevEnd },
  ]
}

const SPRING = { type: 'spring', stiffness: 520, damping: 34, mass: 0.8 } as const
const GRID: Variants = {
  enter: (dir: number) => ({ x: dir * 28, opacity: 0 }),
  center: { x: 0, opacity: 1, transition: SPRING },
  exit: (dir: number) => ({ x: dir * -28, opacity: 0, transition: { duration: 0.14, ease: [0.4, 0, 1, 1] } }),
}

export function DateRangePicker({ from, to, onChange }: {
  from: string
  to: string
  onChange: (from: string, to: string) => void
}) {
  const [open, setOpen] = useState(false)
  const btnRef = useRef<HTMLButtonElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (!btnRef.current?.contains(t) && !popRef.current?.contains(t)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])
  const close = () => { setOpen(false); btnRef.current?.focus() }

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Davr: ${rangeLabel(from, to)}`}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'h-10 pl-3 pr-2 rounded-lg border bg-white text-sm text-slate-900 inline-flex items-center gap-2 outline-none transition-colors',
          open ? 'border-blue-500 ring-2 ring-blue-100' : 'border-slate-200 hover:border-slate-300 focus-visible:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-100'
        )}
      >
        <CalendarDays className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
        <span className="font-medium tabular-nums whitespace-nowrap">{rangeLabel(from, to)}</span>
        <ChevronDown className={cn('w-4 h-4 shrink-0 text-slate-400 transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      <MotionProvider>
        <AnimatePresence>
          {open && (
            <RangePopover
              key="range"
              from={from}
              to={to}
              anchorRef={btnRef}
              popRef={popRef}
              onClose={close}
              onPick={(a, b) => { onChange(a, b); close() }}
            />
          )}
        </AnimatePresence>
      </MotionProvider>
    </>
  )
}

function RangePopover({ from, to, anchorRef, popRef, onClose, onPick }: {
  from: string
  to: string
  anchorRef: React.RefObject<HTMLElement>
  popRef: React.RefObject<HTMLDivElement>
  onClose: () => void
  onPick: (from: string, to: string) => void
}) {
  const reduce = !!useReducedMotion()
  const today = dayIso()
  const [pos, setPos] = useState<{ top: number; left: number; up: boolean } | null>(null)
  useLayoutEffect(() => {
    const place = () => {
      const a = anchorRef.current?.getBoundingClientRect()
      const p = popRef.current
      if (!a || !p) return
      const w = p.offsetWidth, h = p.offsetHeight, gap = 6, edge = 8
      const left = Math.max(edge, Math.min(a.left, window.innerWidth - w - edge))
      const below = a.bottom + gap
      const up = below + h > window.innerHeight - edge && a.top - gap - h > edge
      setPos({ top: up ? a.top - gap - h : below, left, up })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
  }, [anchorRef, popRef])

  // Ko'rinayotgan oy — tugash sanasining oyi
  const [view, setView] = useState(() => { const p = parts(to); return { y: p.y, m: p.m } })
  const [dir, setDir] = useState(1)
  // Birinchi bosilgan kun (ikkinchisi kutilmoqda) va sichqoncha ustidagi kun — oraliqni oldindan ko'rsatish uchun
  const [anchor, setAnchor] = useState<string | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const [focusIso, setFocusIso] = useState(to)
  const gridRef = useRef<HTMLDivElement>(null)

  const shift = (delta: number) => {
    setDir(delta > 0 ? 1 : -1)
    setView((v) => { const dt = new Date(v.y, v.m + delta, 1); return { y: dt.getFullYear(), m: dt.getMonth() } })
  }
  const tp = parts(today)
  const canNext = view.y < tp.y || (view.y === tp.y && view.m < tp.m)

  // Ko'rsatiladigan oraliq: tanlash jarayonida — birinchi kun bilan sichqoncha orasidagi, aks holda — joriy
  let lo = from, hi = to
  if (anchor) {
    const other = hover || anchor
    ;[lo, hi] = anchor <= other ? [anchor, other] : [other, anchor]
  }

  const pick = (iso: string) => {
    if (!anchor) { setAnchor(iso); setHover(iso); return }
    const [a, b] = anchor <= iso ? [anchor, iso] : [iso, anchor]
    onPick(a, b)
  }

  const first = new Date(view.y, view.m, 1)
  const lead = (first.getDay() + 6) % 7
  const daysIn = new Date(view.y, view.m + 1, 0).getDate()
  const cells: (string | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysIn }, (_, i) => toIso(view.y, view.m, i + 1)),
  ]
  while (cells.length % 7) cells.push(null)

  // Klaviatura: strelkalar — kun bo'ylab, Enter/Space — tanlash, Esc — yopish
  useEffect(() => {
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-iso="${focusIso}"]`)?.focus({ preventScroll: true })
  }, [focusIso, view])
  function onKey(e: React.KeyboardEvent) {
    if (e.key === 'Escape') { e.preventDefault(); onClose(); return }
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key as string]
    if (!step || !(e.target as HTMLElement).dataset.iso) return
    e.preventDefault()
    const iso = shiftIso(focusIso, step)
    if (iso > today) return
    const p = parts(iso)
    if (p.m !== view.m || p.y !== view.y) { setDir(step > 0 ? 1 : -1); setView({ y: p.y, m: p.m }) }
    setFocusIso(iso)
    if (anchor) setHover(iso)
  }

  const activePreset = presets().find((p) => p.from === from && p.to === to)?.label
  const monthKey = `${view.y}-${view.m}`

  return createPortal(
    <m.div
      ref={popRef}
      role="dialog"
      aria-label="Davrni tanlaş"
      onKeyDown={onKey}
      initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: pos?.up ? 8 : -8 }}
      animate={{ opacity: 1, scale: 1, y: 0, transition: reduce ? { duration: 0.15 } : SPRING }}
      exit={reduce ? { opacity: 0, transition: { duration: 0.1 } } : { opacity: 0, scale: 0.98, y: pos?.up ? 4 : -4, transition: { duration: 0.14, ease: [0.4, 0, 1, 1] } }}
      style={{
        top: pos?.top ?? -9999, left: pos?.left ?? -9999, visibility: pos ? 'visible' : 'hidden',
        transformOrigin: pos?.up ? '12% 100%' : '12% 0%',
      }}
      className="fixed z-[9500] flex flex-col sm:flex-row rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden"
    >
      {/* Tez tanlovlar */}
      {/* Telefonda tez tanlovlar kalendar enida suriladi — oyna ekranning chap chetidan chiqib ketardi */}
      <ul className="flex sm:flex-col gap-1 overflow-x-auto p-2 max-sm:max-w-[calc(292*var(--px))] sm:w-[calc(150*var(--px))] border-b sm:border-b-0 sm:border-r border-slate-100 bg-slate-50/70">
        {presets().map((p) => (
          <li key={p.label}>
            <button
              type="button"
              onClick={() => onPick(p.from, p.to)}
              aria-pressed={activePreset === p.label}
              className={cn(
                'w-full whitespace-nowrap text-left h-9 px-2.5 rounded-lg text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-200',
                activePreset === p.label ? 'bg-slate-900 text-white font-medium' : 'text-slate-700 hover:bg-white hover:text-slate-900'
              )}
            >
              {p.label}
            </button>
          </li>
        ))}
      </ul>

      <div className="w-[calc(292*var(--px))] p-3">
        <div className="flex items-center justify-between mb-2">
          <button type="button" onClick={() => shift(-1)} aria-label="Oldingi oy" className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100">
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <div className="relative h-5 flex-1 overflow-hidden text-center" aria-live="polite">
            <AnimatePresence initial={false} mode="popLayout" custom={dir}>
              <m.p
                key={monthKey}
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: dir * 10 }}
                animate={{ opacity: 1, y: 0, transition: reduce ? { duration: 0.15 } : SPRING }}
                exit={reduce ? { opacity: 0, transition: { duration: 0.1 } } : { opacity: 0, y: dir * -10, transition: { duration: 0.12 } }}
                className="text-sm font-semibold text-slate-900"
              >
                {MONTHS_CAP[view.m]} {view.y}
              </m.p>
            </AnimatePresence>
          </div>
          <button type="button" onClick={() => shift(1)} disabled={!canNext} aria-label="Keyingi oy"
            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-transparent">
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-7 mb-1" aria-hidden="true">
          {WEEKDAYS.map((w, i) => (
            <span key={w} className={cn('h-7 flex items-center justify-center text-2xs font-semibold', i === 6 ? 'text-rose-500' : 'text-slate-400')}>{w}</span>
          ))}
        </div>

        <div ref={gridRef} className="relative overflow-hidden" onMouseLeave={() => anchor && setHover(anchor)}>
          <AnimatePresence initial={false} mode="popLayout" custom={dir}>
            <m.div
              key={monthKey}
              role="grid"
              custom={dir}
              variants={reduce ? undefined : GRID}
              initial={reduce ? { opacity: 0 } : 'enter'}
              animate={reduce ? { opacity: 1 } : 'center'}
              exit={reduce ? { opacity: 0 } : 'exit'}
              className="grid grid-cols-7 gap-y-1"
            >
              {cells.map((iso, i) => {
                if (!iso) return <span key={`e${i}`} />
                const future = iso > today
                const inRange = iso >= lo && iso <= hi
                const isStart = iso === lo, isEnd = iso === hi
                const col = i % 7
                // Tasma: oraliq ichidagi kunlar bir-biriga ulanadi; qator boshi/oxirida va uchlarida yumaloqlanadi
                const bandL = inRange && (isStart || col === 0)
                const bandR = inRange && (isEnd || col === 6)
                return (
                  <div key={iso} className={cn('relative h-9', inRange && !(isStart && isEnd) && 'bg-slate-100', bandL && 'rounded-l-lg', bandR && 'rounded-r-lg')}>
                    <button
                      type="button"
                      data-iso={iso}
                      disabled={future}
                      tabIndex={iso === focusIso ? 0 : -1}
                      aria-pressed={isStart || isEnd}
                      aria-label={`${parts(iso).d}-${MONTHS[view.m]} ${view.y}${iso === today ? ', bugun' : ''}`}
                      onClick={() => pick(iso)}
                      onMouseEnter={() => anchor && setHover(iso)}
                      className={cn(
                        'relative w-full h-9 rounded-lg text-sm tabular-nums transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-300',
                        future && 'text-slate-300 cursor-not-allowed',
                        !future && !isStart && !isEnd && 'text-slate-700 hover:bg-slate-200/70',
                        (isStart || isEnd) && 'bg-slate-900 text-white font-semibold',
                        iso === today && !isStart && !isEnd && 'font-semibold text-slate-900 ring-1 ring-inset ring-slate-300'
                      )}
                    >
                      {parts(iso).d}
                    </button>
                  </div>
                )
              })}
            </m.div>
          </AnimatePresence>
        </div>

        <p className="mt-2.5 min-h-[1.25rem] text-xs text-slate-500" aria-live="polite">
          {anchor ? 'Endi tugaş kunini tanlang' : 'Boşlaniş kunini tanlang'}
        </p>
      </div>
    </m.div>,
    document.body
  )
}
