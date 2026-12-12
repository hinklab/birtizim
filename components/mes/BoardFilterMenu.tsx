'use client'

// Taxta tepasidagi "Filtr" tugmasi (2026-12-11): muddat, menejer, tölov, muammo. Tanlanganlari tugma yonida kiçik
// belgilar bölib turadi (× — olib taşlaş). Admin menyu pastida qaysi filtrlar xodimlarga körinişini tanlaydi.

import { useEffect, useRef, useState } from 'react'
import { Check, Filter, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  BOARD_FILTER_IDS, BOARD_FILTER_NAMES, DEADLINE_OPTIONS, EMPTY_BOARD_FILTER, PAYMENT_OPTIONS, activeCount,
  type BoardFilterId, type BoardFilterValue,
} from '@/lib/mes/boardFilters'

const chip = (on: boolean) => cn(
  'h-8 px-2.5 rounded-md text-xs font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-slate-400',
  on ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900',
)

export function BoardFilterMenu({ value, onChange, enabled, managers, isAdmin, onEnabledChange, printers, printerUsers = [], onPrinterUsersChange }: {
  /** Faqat yoqilgan filtrlar (activeFilter bilan tozalangan) */
  value: BoardFilterValue
  onChange: (v: BoardFilterValue) => void
  enabled: BoardFilterId[]
  /** Taxtadagi buyurtmalarni yozgan xodimlar */
  managers: { id: string; name: string }[]
  isAdmin: boolean
  onEnabledChange: (ids: BoardFilterId[]) => Promise<string | null>
  /** Kitob qo'shimchasi: Riso / Epson filtrini ko'rishi mumkin bo'lgan bosmachilar (faqat adminga beriladi) */
  printers?: { id: string; name: string }[]
  printerUsers?: string[]
  onPrinterUsersChange?: (ids: string[]) => Promise<string | null>
}) {
  const [open, setOpen] = useState(false)
  const [saveErr, setSaveErr] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  const count = activeCount(value)

  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false) } }
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key, true)
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key, true) }
  }, [open])

  // Xodim uçun filtr yöq (admin hammasini öçirgan) — tugma ham körinmaydi
  if (!enabled.length && !isAdmin) return null

  const set = (patch: Partial<BoardFilterValue>) => onChange({ ...value, ...patch })
  const label = (opts: readonly (readonly [string, string])[], k: string | null) => opts.find(([x]) => x === k)?.[1] || ''
  const managerName = managers.find((m) => m.id === value.manager)?.name || 'Menejer'

  // Tanlangan filtrlar — tugma yonida belgilar
  const tags: { key: string; text: string; clear: () => void }[] = []
  if (value.deadline) tags.push({ key: 'd', text: label(DEADLINE_OPTIONS, value.deadline), clear: () => set({ deadline: null }) })
  if (value.manager) tags.push({ key: 'm', text: managerName, clear: () => set({ manager: null }) })
  if (value.payment) tags.push({ key: 'p', text: label(PAYMENT_OPTIONS, value.payment), clear: () => set({ payment: null }) })
  if (value.issue) tags.push({ key: 'i', text: 'Muammo bor', clear: () => set({ issue: false }) })

  const toggleEnabled = async (id: BoardFilterId) => {
    setSaveErr('')
    const next = enabled.includes(id) ? enabled.filter((x) => x !== id) : BOARD_FILTER_IDS.filter((x) => x === id || enabled.includes(x))
    const err = await onEnabledChange(next)
    if (err) setSaveErr(err)
  }

  const togglePrinterUser = async (id: string) => {
    if (!onPrinterUsersChange) return
    setSaveErr('')
    const next = printerUsers.includes(id) ? printerUsers.filter((x) => x !== id) : [...printerUsers, id]
    const err = await onPrinterUsersChange(next)
    if (err) setSaveErr(err)
  }

  return (
    <div ref={ref} className="relative flex items-center gap-1">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="dialog"
        className={cn(chip(count > 0), 'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap', count === 0 && 'bg-transparent text-slate-500 hover:bg-slate-100')}>
        <Filter className="w-3.5 h-3.5" aria-hidden="true" />
        <span className="max-sm:sr-only">Filtr</span>{count > 0 && <span className="tabular-nums">· {count}</span>}
      </button>
      {tags.map((t) => (
        <span key={t.key} className="inline-flex h-8 shrink-0 whitespace-nowrap items-center gap-1 rounded-md bg-slate-100 pl-2.5 pr-1 text-xs font-semibold text-slate-800">
          <span className="max-w-[10rem] truncate">{t.text}</span>
          <button type="button" onClick={t.clear} aria-label={`${t.text} — filtrni olib taşlaş`}
            className="w-6 h-6 rounded inline-flex items-center justify-center text-slate-500 hover:bg-slate-200 hover:text-slate-900">
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </span>
      ))}

      {open && (
        <div role="dialog" aria-label="Taxta filtrlari"
          className="absolute right-0 top-full z-50 mt-2 w-[22rem] max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-4 shadow-xl max-sm:fixed max-sm:inset-x-3 max-sm:top-24 max-sm:mt-0 max-sm:w-auto max-sm:max-w-none max-sm:max-h-[calc(100dvh-8rem)] max-sm:overflow-y-auto">
          {!enabled.length && <p className="text-sm text-slate-500">Hamma filtrlar öçirilgan. Pastda yoqing.</p>}

          {enabled.includes('deadline') && (
            <fieldset className="mb-4">
              <legend className="mb-1.5 text-xs font-semibold text-slate-500">Muddat</legend>
              <div className="flex flex-wrap gap-1.5">
                {DEADLINE_OPTIONS.map(([k, t]) => (
                  <button key={k} type="button" aria-pressed={value.deadline === k} onClick={() => set({ deadline: value.deadline === k ? null : k })} className={chip(value.deadline === k)}>{t}</button>
                ))}
              </div>
            </fieldset>
          )}

          {enabled.includes('manager') && (
            <label className="mb-4 block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-500">Menejer (buyurtmani yozgan)</span>
              <select value={value.manager || ''} onChange={(e) => set({ manager: e.target.value || null })}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-900">
                <option value="">Hammasi</option>
                {managers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </label>
          )}

          {enabled.includes('payment') && (
            <fieldset className="mb-4">
              <legend className="mb-1.5 text-xs font-semibold text-slate-500">Tölov</legend>
              <div className="flex flex-wrap gap-1.5">
                {PAYMENT_OPTIONS.map(([k, t]) => (
                  <button key={k} type="button" aria-pressed={value.payment === k} onClick={() => set({ payment: value.payment === k ? null : k })} className={chip(value.payment === k)}>{t}</button>
                ))}
              </div>
            </fieldset>
          )}

          {enabled.includes('issue') && (
            <label className="mb-4 flex items-center gap-2 text-sm font-medium text-slate-800">
              <input type="checkbox" checked={value.issue} onChange={(e) => set({ issue: e.target.checked })} className="h-4 w-4" />
              Faqat muammosi bor buyurtmalar
            </label>
          )}

          {count > 0 && (
            <button type="button" onClick={() => onChange(EMPTY_BOARD_FILTER)} className="text-sm font-semibold text-slate-700 underline-offset-2 hover:underline">
              Filtrlarni tozalaş
            </button>
          )}

          {isAdmin && (
            <div className="mt-4 border-t border-slate-100 pt-3">
              <p className="mb-1.5 text-xs font-semibold text-slate-500">Xodimlarga körinadigan filtrlar</p>
              <div className="flex flex-wrap gap-1.5">
                {BOARD_FILTER_IDS.map((id) => {
                  const on = enabled.includes(id)
                  return (
                    <button key={id} type="button" aria-pressed={on} onClick={() => void toggleEnabled(id)}
                      className={cn('h-8 px-2.5 rounded-md border text-xs font-semibold inline-flex items-center gap-1 transition-colors',
                        on ? 'border-slate-900 text-slate-900' : 'border-slate-200 text-slate-400 hover:text-slate-700')}>
                      {on && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                      {BOARD_FILTER_NAMES[id]}
                    </button>
                  )
                })}
              </div>
              {printers && (
                <>
                  <p className="mb-1.5 mt-3 text-xs font-semibold text-slate-500">Riso / Epson filtrini köradigan bosmaçilar</p>
                  {printers.length === 0
                    ? <p className="text-xs text-slate-400">Bosmaçi rolida xodim yöq.</p>
                    : (
                      <div className="flex flex-wrap gap-1.5">
                        {printers.map((p) => {
                          const on = printerUsers.includes(p.id)
                          return (
                            <button key={p.id} type="button" aria-pressed={on} onClick={() => void togglePrinterUser(p.id)}
                              className={cn('h-8 px-2.5 rounded-md border text-xs font-semibold inline-flex items-center gap-1 transition-colors',
                                on ? 'border-slate-900 text-slate-900' : 'border-slate-200 text-slate-400 hover:text-slate-700')}>
                              {on && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                              {p.name}
                            </button>
                          )
                        })}
                      </div>
                    )}
                </>
              )}
              {saveErr && <p role="alert" className="mt-2 text-xs text-rose-700">{saveErr}</p>}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
