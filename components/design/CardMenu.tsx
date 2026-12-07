'use client'

// Kartaning o'ng tugma menyusi ("Dizayn" bo'limi, 2026-12-02): ochish, tahrirlash, o'chirish kabi amallar.
//  • Sichqoncha turgan joyda ochiladi, ekrandan chiqib ketmaydi (avval yashirin o'lchanadi, keyin joylanadi)
//  • Esc, tashqariga bosish, sahifani surish — yopiladi; klaviatura: Menu tugmasi yoki Shift+F10
//  • Xavfli amal (o'chirish) — menyuning o'zida tasdiq so'raladi: xavfsiz tugma chapda, xavfli — o'ngda

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

export type CardMenuItem = {
  label: string
  icon: React.ComponentType<{ className?: string }>
  onSelect: () => void
  danger?: boolean
  /** Berilsa — bosilganda avval shu matn bilan tasdiq so'raladi */
  confirm?: string
}

export function CardMenu({ x, y, title, items, onClose }: {
  x: number; y: number; title: string; items: CardMenuItem[]; onClose: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const [asking, setAsking] = useState<CardMenuItem | null>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    setPos({ left: Math.max(8, Math.min(x, window.innerWidth - r.width - 8)), top: Math.max(8, Math.min(y, window.innerHeight - r.height - 8)) })
  }, [x, y, asking])

  useEffect(() => {
    if (!pos) return
    ref.current?.querySelector<HTMLElement>(asking ? '[data-confirm-no]' : '[role="menuitem"]')?.focus({ preventScroll: true })
  }, [pos === null, asking]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const openedAt = performance.now()
    const away = (e: Event) => { if (!ref.current?.contains(e.target as Node)) onClose() }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    const onScroll = (e: Event) => {
      if (performance.now() - openedAt < 400 || ref.current?.contains(e.target as Node)) return
      onClose()
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onClose)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', esc)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onClose)
    }
  }, [onClose])

  // Yuqori/pastga strelkalar — bandlar orasida yurish
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (asking || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return
    e.preventDefault()
    const list = Array.from(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') || [])
    const i = list.indexOf(document.activeElement as HTMLElement)
    list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus()
  }

  const row = 'w-full flex items-center gap-2.5 px-3 h-9 rounded-lg text-sm text-left outline-none'
  return (
    <div ref={ref} role="menu" aria-label={`${title} — amallar`} onKeyDown={onKeyDown} onContextMenu={(e) => e.preventDefault()}
      style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: 'hidden' }}
      className="!fixed z-50 w-60 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
      <p className="px-3 pt-1 pb-1.5 text-xs font-medium text-slate-500 truncate" title={title}>{title}</p>
      {!asking ? items.map((it) => (
        <button key={it.label} type="button" role="menuitem"
          onClick={() => { if (it.confirm) setAsking(it); else { onClose(); it.onSelect() } }}
          className={cn(row, it.danger ? 'text-rose-600 hover:bg-rose-50 focus:bg-rose-50' : 'text-slate-700 hover:bg-slate-100 focus:bg-slate-100')}>
          <it.icon className="w-4 h-4" aria-hidden="true" /> {it.label}
        </button>
      )) : (
        <div className="px-2 pb-1 space-y-2.5" role="alertdialog" aria-label={`${asking.label} — tasdiqlang`}>
          <p className="text-sm text-slate-800">{asking.confirm}</p>
          <div className="flex gap-2">
            <button type="button" data-confirm-no onClick={onClose}
              className="flex-1 h-9 rounded-lg bg-white ring-1 ring-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-semibold">Yöq</button>
            <button type="button" onClick={() => { onClose(); asking.onSelect() }}
              className="flex-1 h-9 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold">Ha, {asking.label.toLowerCase()}</button>
          </div>
        </div>
      )}
    </div>
  )
}

/** Kartaga: o'ng tugma yoki klaviaturadagi Menu / Shift+F10 — menyu ochiladi */
export function menuTriggers(open: (x: number, y: number) => void) {
  return {
    onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); open(e.clientX, e.clientY) },
    onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
      if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
        e.preventDefault()
        const r = e.currentTarget.getBoundingClientRect()
        open(r.left + 16, r.top + r.height / 2)
      }
    },
  }
}
