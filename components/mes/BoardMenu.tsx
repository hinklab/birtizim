'use client'

// Taxtani tahrirlaş menyusi: bölim yoki ustun sarlavhasida siçqonçaning öng tugmasi bosilganda oçiladi (faqat admin).
// Uç xil band: oddiy amal, nom yoziş (menyu içida kiçik forma) va içki röyxat (masalan "Boşqa bölimga köçiriş").

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export type BoardMenuItem =
  | { kind: 'action'; label: string; icon?: LucideIcon; danger?: boolean; disabled?: boolean; onSelect: () => void }
  | { kind: 'input'; label: string; icon?: LucideIcon; value: string; placeholder?: string; submitLabel: string; onSubmit: (value: string) => void }
  | { kind: 'sub'; label: string; icon?: LucideIcon; items: { label: string; onSelect: () => void }[] }
  | { kind: 'sep' }

const row = 'flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-40 disabled:hover:bg-transparent outline-none focus-visible:bg-slate-100'

export function BoardMenu({ at, heading, items, initialView, onClose }: {
  at: { x: number; y: number }; heading: string; items: BoardMenuItem[]; onClose: () => void
  /** Menyu darhol şu bandning içki körinişida oçiladi (masalan yangi bölim nomi) */
  initialView?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  // Oçiq içki körinis: nom yoziş yoki içki röyxat bandining tartib raqami
  const [view, setView] = useState<number | null>(initialView ?? null)
  const first = initialView !== undefined ? items[initialView] : null
  const [text, setText] = useState(first && first.kind === 'input' ? first.value : '')
  const [pos, setPos] = useState(at)

  // Ekran çetidan çiqib ketmasin (ölçam körinis almaşganda ham özgaradi)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    setPos({ x: Math.max(8, Math.min(at.x, window.innerWidth - r.width - 8)), y: Math.max(8, Math.min(at.y, window.innerHeight - r.height - 8)) })
  }, [at, view])

  useEffect(() => {
    const down = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose() }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    const away = () => onClose()
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key, true)
    window.addEventListener('resize', away)
    window.addEventListener('blur', away)
    return () => {
      document.removeEventListener('mousedown', down)
      document.removeEventListener('keydown', key, true)
      window.removeEventListener('resize', away)
      window.removeEventListener('blur', away)
    }
  }, [onClose])

  const open = view !== null ? items[view] : null

  return createPortal(
    <div ref={ref} role="menu" aria-label={heading} style={{ position: 'fixed', left: pos.x, top: pos.y }}
      onContextMenu={(e) => e.preventDefault()}
      className="z-[70] w-64 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
      {open && open.kind === 'input' ? (
        <form className="px-3 pb-2.5 pt-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { open.onSubmit(text.trim()); onClose() } }}>
          <label className="block text-xs font-semibold text-slate-500">{open.label}
            <input autoFocus value={text} onChange={(e) => setText(e.target.value)} maxLength={40} placeholder={open.placeholder}
              onFocus={(e) => e.currentTarget.select()}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-[length:calc(15*var(--px))] font-medium text-slate-900 outline-none" />
          </label>
          <div className="mt-2 flex justify-end gap-1.5">
            <button type="button" onClick={() => (initialView !== undefined ? onClose() : setView(null))} className="h-9 rounded-lg px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">Bekor</button>
            <button type="submit" disabled={!text.trim()} className="h-9 rounded-lg bg-[#373435] px-3.5 text-sm font-bold text-white hover:bg-[#4a4748] disabled:opacity-40">{open.submitLabel}</button>
          </div>
        </form>
      ) : open && open.kind === 'sub' ? (
        <>
          <button type="button" onClick={() => setView(null)} className={cn(row, 'text-slate-500')}>
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />{open.label}
          </button>
          <div className="my-1 border-t border-slate-100" />
          {open.items.length === 0 && <p className="px-3.5 py-2 text-sm text-slate-500">Boşqa bölim yöq</p>}
          {open.items.map((s, i) => (
            <button key={i} type="button" role="menuitem" onClick={() => { s.onSelect(); onClose() }} className={row}>{s.label}</button>
          ))}
        </>
      ) : (
        <>
          <p className="truncate px-3.5 pb-1.5 pt-2 text-xs font-semibold text-slate-500">{heading}</p>
          {items.map((it, i) => {
            if (it.kind === 'sep') return <div key={i} className="my-1 border-t border-slate-100" />
            const Icon = it.icon
            if (it.kind === 'action') {
              return (
                <button key={i} type="button" role="menuitem" disabled={it.disabled} onClick={() => { it.onSelect(); onClose() }}
                  className={cn(row, it.danger && 'text-rose-700 hover:bg-rose-50')}>
                  {Icon && <Icon className="h-4 w-4 shrink-0 opacity-70" aria-hidden="true" />}{it.label}
                </button>
              )
            }
            return (
              <button key={i} type="button" role="menuitem" onClick={() => { if (it.kind === 'input') setText(it.value); setView(i) }} className={row}>
                {Icon && <Icon className="h-4 w-4 shrink-0 opacity-70" aria-hidden="true" />}
                <span className="flex-1">{it.label}</span>
                {it.kind === 'sub' && <ChevronRight className="h-4 w-4 opacity-50" aria-hidden="true" />}
              </button>
            )
          })}
        </>
      )}
    </div>,
    document.body,
  )
}
