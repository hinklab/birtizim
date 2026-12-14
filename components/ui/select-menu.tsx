'use client'

// Brauzerning oddiy <select> ro'yxati o'rniga — sayt dizaynidagi ochiluvchi ro'yxat (oq va qorong'i rejimda).
// Klaviatura: Enter/Space/↓ — ochish, ↑↓ — yurish, Enter — tanlash, Esc — yopish. Ro'yxat jadval ichida
// qirqilib qolmasligi uchun body'ga chiziladi (fixed, tugma ostida).

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

const LIST_MAX_H = 300

export function SelectMenu<T extends string>({ value, options, onChange, ariaLabel, className }: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  ariaLabel: string
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [pos, setPos] = useState<{ left: number; top: number; width: number; up: boolean } | null>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const id = useId()
  const current = options.find((o) => o.value === value)

  function openMenu() {
    const r = btnRef.current?.getBoundingClientRect()
    if (!r) return
    // Uzun röyxat (masalan vaqtlar) ekrandan çiqmaydi: balandlik çegaralanadi, içida aylanadi
    const height = Math.min(options.length * 36 + 12, LIST_MAX_H)
    const up = r.bottom + height + 8 > window.innerHeight && r.top > height
    setPos({ left: r.left, top: up ? r.top - height - 4 : r.bottom + 4, width: Math.max(r.width, 160), up })
    setActive(Math.max(0, options.findIndex((o) => o.value === value)))
    setOpen(true)
  }
  function choose(i: number) {
    const o = options[i]
    if (o) onChange(o.value)
    setOpen(false)
    btnRef.current?.focus()
  }

  // Ro'yxat ekranning o'ng chetidan chiqib ketmasin (telefonda tugma o'ngda bo'lsa) — çizilgandan keyin o'lçab suriladi
  useLayoutEffect(() => {
    if (!open || !pos || !listRef.current) return
    const w = listRef.current.offsetWidth
    const maxLeft = window.innerWidth - w - 8
    if (pos.left > maxLeft) setPos({ ...pos, left: Math.max(8, maxLeft) })
  }, [open, pos])
  // Faol band körinib tursin (oçilganda tanlangan vaqt, strelkalar bilan yurilganda)
  useEffect(() => {
    if (!open) return
    document.getElementById(`${id}-opt-${active}`)?.scrollIntoView({ block: 'nearest' })
  }, [open, active, id])

  // Tashqarida bosilsa, aylantirilsa yoki oyna o'lchami o'zgarsa — yopiladi
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (!btnRef.current?.contains(t) && !listRef.current?.contains(t)) setOpen(false)
    }
    const close = () => setOpen(false)
    // Röyxatning öz içida aylantiriş yopmaydi
    const onScroll = (e: Event) => { if (!listRef.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', onDown)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [open])

  function onKey(e: React.KeyboardEvent) {
    if (!open) {
      if (['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); openMenu() }
      return
    }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false) }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => (i + 1) % options.length) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => (i - 1 + options.length) % options.length) }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0) }
    else if (e.key === 'End') { e.preventDefault(); setActive(options.length - 1) }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(active) }
    else if (e.key === 'Tab') setOpen(false)
  }

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-activedescendant={open ? `${id}-opt-${active}` : undefined}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={onKey}
        className={cn(
          'h-9 pl-3 pr-2 rounded-lg border bg-white text-sm text-slate-900 inline-flex items-center justify-between gap-2 transition-colors outline-none',
          open ? 'border-slate-400' : 'border-slate-200 hover:border-slate-300',
          className
        )}
      >
        <span className="truncate">{current?.label ?? '—'}</span>
        <ChevronDown className={cn('w-4 h-4 shrink-0 text-slate-400 transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && pos && createPortal(
        <ul
          ref={listRef}
          id={`${id}-list`}
          role="listbox"
          aria-label={ariaLabel}
          style={{ position: 'fixed', left: pos.left, top: pos.top, maxHeight: LIST_MAX_H, minWidth: Math.min(pos.width, window.innerWidth - 16), maxWidth: 'calc(100vw - 16px)' }}
          className="z-[150] p-1.5 overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white shadow-xl animate-in fade-in zoom-in-95 duration-100"
        >
          {options.map((o, i) => {
            const selected = o.value === value
            return (
              <li
                key={o.value}
                id={`${id}-opt-${i}`}
                role="option"
                aria-selected={selected}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(i)}
                className={cn(
                  'h-9 px-2.5 rounded-lg flex items-center justify-between gap-3 text-sm cursor-pointer select-none',
                  i === active ? 'bg-slate-100 text-slate-900' : 'text-slate-700',
                  selected && 'font-medium text-slate-900'
                )}
              >
                <span className="whitespace-nowrap">{o.label}</span>
                {selected ? <Check className="w-4 h-4 text-slate-900 shrink-0" aria-hidden="true" /> : <span className="w-4" aria-hidden="true" />}
              </li>
            )
          })}
        </ul>,
        document.body
      )}
    </>
  )
}
