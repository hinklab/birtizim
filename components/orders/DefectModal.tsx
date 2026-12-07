'use client'

// "Yaroqsiz (brak)" — buyurtmadagi kitoblar tanlangan xodimlar orasida teng bo'linib brak yoziladi,
// buyurtma bekor qilinadi (Kanbandan yo'qoladi), menejer uni qaytadan yozadi.

import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Check, Loader2, Search, X } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { cn } from '@/lib/utils'

type Emp = { id: string; full_name: string; login: string | null; role: string; position: { name: string } | null }

/** n kitobni k xodimga teng: qoldiq birinchilarga (server ham xuddi shunday hisoblaydi) */
function splitEven(n: number, k: number) {
  const base = Math.floor(n / k)
  const rest = n % k
  return Array.from({ length: k }, (_, i) => base + (i < rest ? 1 : 0))
}

export function DefectModal({ order, onClose, onDone }: {
  order: { id: string; order_number?: string | null; quantity?: number | null; order_items?: { name?: string | null; quantity?: number | null }[] | null }
  onClose: () => void
  /** Brak yozildi va buyurtma bekor qilindi */
  onDone: (orderId: string) => void
}) {
  const [emps, setEmps] = useState<Emp[] | null>(null)
  const [loadErr, setLoadErr] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [query, setQuery] = useState('')
  const [note, setNote] = useState('')
  // Brak qaysi qismda — ball shunga qarab qaytariladi (boshqa qism xodimlariniki qoladi)
  const [part, setPart] = useState<'inner' | 'cover' | 'whole' | ''>('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const books = useMemo(() => {
    const sum = (order.order_items || []).reduce((s, i) => s + (Number(i.quantity) || 0), 0)
    return Math.max(1, sum || Number(order.quantity) || 1)
  }, [order])
  const title = (order.order_items || []).map((i) => i.name).filter(Boolean).join(', ')

  useEffect(() => {
    fetch('/api/employees?active=1', { cache: 'no-store' })
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`); return j })
      .then((j) => setEmps(j.employees || []))
      .catch((e) => setLoadErr(e?.message || 'Xodimlar yuklanmadi'))
  }, [])

  const shown = (emps || []).filter((e) => {
    const q = query.trim().toLowerCase()
    return !q || e.full_name.toLowerCase().includes(q) || (e.position?.name || '').toLowerCase().includes(q) || (e.login || '').includes(q)
  })
  const parts = picked.length ? splitEven(books, picked.length) : []
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  const nameOf = (id: string) => emps?.find((e) => e.id === id)?.full_name || '—'

  async function submit() {
    if (!picked.length) { setError('Kamida bitta xodimni tanlang'); return }
    setSaving(true)
    setError('')
    try {
      const r = await fetch(`/api/orders/${order.id}/defect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ employeeIds: picked, note, part: part || 'whole' }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      onDone(order.id)
    } catch (e: any) {
      setError(e?.message || 'Saqlanmadi')
      setSaving(false)
    }
  }

  return (
    <Modal isOpen onClose={saving ? () => {} : onClose} contentClassName="bg-white rounded-2xl w-full max-w-lg shadow-2xl">
      <div className="p-5 border-b border-slate-100 flex items-start gap-3">
        <span className="w-10 h-10 shrink-0 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center" aria-hidden="true">
          <AlertTriangle className="w-5 h-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold text-slate-900">Yaroqsiz (brak) — {order.order_number}</h2>
          <p className="text-sm text-slate-500 truncate">{title || 'Kitob'} · <b className="font-semibold text-slate-700">{books} ta kitob</b></p>
        </div>
        <button type="button" onClick={onClose} disabled={saving} aria-label="Yopiş" className="p-1.5 rounded-lg hover:bg-slate-100">
          <X className="w-4 h-4 text-slate-500" />
        </button>
      </div>

      <div className="p-5 space-y-4">
        <div>
          <p className="text-sm font-semibold text-slate-800">Kimning braki?</p>
          <p className="text-xs text-slate-500">Bir nechta xodim tanlansa, {books} ta kitob ular orasida teng bölinadi.</p>
        </div>

        <label className="relative block">
          <span className="sr-only">Xodimni qidiriş</span>
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ism yoki lavozim böyiça qidiriş"
            className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-200 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none" />
        </label>

        <div className="max-h-64 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100" role="group" aria-label="Xodimlar">
          {!emps && !loadErr && (
            <p className="flex items-center gap-2 p-4 text-sm text-slate-500"><Loader2 className="w-4 h-4 animate-spin" /> Yuklanmoqda…</p>
          )}
          {loadErr && <p className="p-4 text-sm text-rose-700">{loadErr}</p>}
          {emps && shown.length === 0 && <p className="p-4 text-sm text-slate-500">Xodim topilmadi.</p>}
          {shown.map((e) => {
            const on = picked.includes(e.id)
            const idx = picked.indexOf(e.id)
            return (
              <button key={e.id} type="button" role="checkbox" aria-checked={on} onClick={() => toggle(e.id)}
                className={cn('w-full flex items-center gap-3 px-3.5 py-2.5 text-left transition-colors', on ? 'bg-rose-50' : 'hover:bg-slate-50')}>
                <span className={cn('w-5 h-5 shrink-0 rounded-md border-2 flex items-center justify-center',
                  on ? 'bg-rose-600 border-rose-600 text-white' : 'border-slate-300')} aria-hidden="true">
                  {on && <Check className="w-3.5 h-3.5" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-slate-900 truncate">{e.full_name}</span>
                  <span className="block text-xs text-slate-500">{e.position?.name || e.role}</span>
                </span>
                {on && <span className="text-sm font-semibold text-rose-700 tabular-nums">{parts[idx]} ta</span>}
              </button>
            )
          })}
        </div>

        {picked.length > 0 && (
          <p className="text-sm text-slate-700" aria-live="polite">
            Brak yoziladi: {picked.map((id, i) => `${nameOf(id)} — ${parts[i]} ta`).join(', ')}
          </p>
        )}

        <fieldset>
          <legend className="text-sm font-semibold text-slate-800">Brak qaysi qismda?</legend>
          <div className="mt-1.5 grid grid-cols-3 gap-2" role="radiogroup">
            {([['inner', 'Ichki qism'], ['cover', 'Muqova'], ['whole', 'Butun kitob']] as const).map(([k, label]) => (
              <button key={k} type="button" role="radio" aria-checked={part === k} onClick={() => setPart(k)}
                className={cn('h-10 rounded-lg border text-sm font-medium transition-colors',
                  part === k ? 'border-rose-500 bg-rose-50 text-rose-700' : 'border-slate-200 text-slate-700 hover:bg-slate-50')}>
                {label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            {part === 'inner' ? 'Ichki qism işlari bali qaytarib olinadi, muqova işlari bali qoladi.'
              : part === 'cover' ? 'Muqova işlari bali qaytarib olinadi, ichki qism işlari bali qoladi.'
              : part === 'whole' ? 'Shu buyurtma uçun berilgan hamma ball qaytarib olinadi.'
              : 'Ball shunga qarab qaytariladi — brak bölmagan qism xodimlarining bali saqlanadi.'}
          </p>
        </fieldset>

        <label className="block">
          <span className="text-sm font-semibold text-slate-800">Izoh <span className="font-normal text-slate-400">(ixtiyoriy)</span></span>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Masalan: muqova qiyşiq kesilgan"
            className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm resize-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none" />
        </label>

        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          Saqlangaç buyurtma <b>bekor qilinadi</b> va Kanbandan yöqoladi — menejer uni qaytadan yozadi.
        </p>
        {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      </div>

      <div className="px-5 pb-5 flex justify-end gap-2">
        <button type="button" onClick={onClose} disabled={saving}
          className="h-10 px-4 rounded-xl bg-white ring-1 ring-slate-300 hover:bg-slate-50 text-sm font-semibold text-slate-800">
          Bekor qiliş
        </button>
        <button type="button" onClick={submit} disabled={saving || !picked.length}
          className="h-10 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-2">
          {saving && <Loader2 className="w-4 h-4 animate-spin" />}
          Brak deb yoziş
        </button>
      </div>
    </Modal>
  )
}
