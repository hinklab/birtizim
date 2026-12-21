'use client'

// Menejerga «Mening jarimalarim» (2026-12-12): Nazorat sahifasi menyudan olingach — menejer öz jarimalarini Lidlar sahifasidan
// köradi va e'tiroz yozadi (/api/crm/control, menejerga faqat özinikini beradi). Jarima yöq bölsa — tugma körinmaydi.

import { useCallback, useEffect, useState } from 'react'
import { Scale, X } from 'lucide-react'
import { PenaltyItem, type Penalty } from '@/components/crm/ControlReport'
import { formatNumber } from '@/lib/utils/format'

const thisMonth = () => new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 7)

export function MyPenalties() {
  const [list, setList] = useState<Penalty[] | null>(null)
  const [me, setMe] = useState<string | null>(null)
  const [open, setOpen] = useState(false)

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/crm/control?month=${thisMonth()}`, { cache: 'no-store' })
      if (!r.ok) return
      const j = await r.json()
      setList(j.penalties || []); setMe(j.me?.id ?? null)
    } catch { /* tugma körinmaydi */ }
  }, [])
  useEffect(() => { void load() }, [load])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const active = (list || []).filter((p) => p.status === 'active')
  if (!list || list.length === 0) return null
  const sum = active.filter((p) => !p.test).reduce((s, p) => s + p.amount, 0)

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} title="Şu oydagi jarimalarim"
        className="h-10 sm:h-11 px-3.5 sm:px-4 rounded-lg border border-slate-200 bg-white text-[length:calc(15*var(--px))] font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-2">
        <Scale className="w-4 h-4" aria-hidden="true" /><span className="max-sm:sr-only">Jarimalarim</span>
        <span className={active.length ? 'tabular-nums text-rose-700' : 'tabular-nums text-slate-500'}>{active.length}</span>
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/40 p-4 sm:p-10" onClick={() => setOpen(false)}>
          <section role="dialog" aria-modal="true" aria-label="Mening jarimalarim" onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[85vh] overflow-hidden rounded-xl border border-slate-200 bg-white flex flex-col">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold tracking-tight text-slate-900">Mening jarimalarim</h2>
                <p className="text-sm text-slate-500">Şu oy · faol: {active.length}{sum ? ` · ${formatNumber(sum)} söm` : ''}. Notöğri bölsa — «E'tiroz» yozing, admin köradi.</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Yopiş" className="h-9 w-9 shrink-0 rounded-lg border border-slate-200 inline-flex items-center justify-center text-slate-600 hover:bg-slate-50">
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <ul className="divide-y divide-slate-100 overflow-y-auto">
              {list.map((p) => <PenaltyItem key={p.id} p={p} admin={false} mine={p.employee_id === me} onChanged={() => void load()} />)}
            </ul>
          </section>
        </div>
      )}
    </>
  )
}
