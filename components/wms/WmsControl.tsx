'use client'

// Ombor 4-bosqich (2026-12-22, Trello «Ombor 4»): nazorat — inventarizatsiya (hammasini sanab kiritish),
// «Xarid kerak» ro'yxati va umumiy jurnal (hamma materiallar harakati).

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { fmtQty, freeQty, isLow, isWriteoff, moveLabel, packsText, parseNum, type WmsItem, type WmsJournalRow } from '@/lib/wms/shared'
import { api, BTN_DARK, BTN_LIGHT, Chip, fmtDate, INPUT, LABEL, ModalShell } from '@/components/wms/ui'
import { exportJournal } from '@/components/wms/WmsExtras'

// ── Inventarizatsiya: hamma material bir oynada sanab kiritiladi; farqlar «Tuzatiş» bo'lib yoziladi
export function InventoryModal({ items, onClose, onSaved }: { items: WmsItem[]; onClose: () => void; onSaved: () => void }) {
  const [counted, setCounted] = useState<Record<string, string>>({})
  const [reason, setReason] = useState('Inventarizatsiya')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const rows = items.map((i) => {
    const raw = counted[i.id] ?? ''
    const n = raw.trim() === '' ? null : parseNum(raw)
    return { i, raw, n, bad: raw.trim() !== '' && (n == null || n < 0), diff: n != null ? Math.round((n - i.qty) * 1000) / 1000 : null }
  })
  const filled = rows.filter((r) => r.n != null && !r.bad)
  const changed = filled.filter((r) => r.diff !== 0)
  const plus = changed.filter((r) => (r.diff as number) > 0).length
  const minus = changed.length - plus

  const save = async () => {
    if (rows.some((r) => r.bad)) { setErr('Qizil belgilangan sonlarni tuzating'); return }
    if (!filled.length) { setErr('Kamida bitta materialni sanab kiriting'); return }
    if (!reason.trim()) { setErr('Sababni yozing'); return }
    setBusy(true); setErr(null)
    const r = await api('/api/wms/moves', { method: 'POST', body: JSON.stringify({ kind: 'count', reason, lines: filled.map((x) => ({ item_id: x.i.id, qty: x.n })) }) })
    setBusy(false)
    if (!r.ok) { setErr(r.error); return }
    onSaved()
  }

  return (
    <ModalShell title="Inventarizatsiya" onClose={onClose} wide>
      <div className="px-5 py-4 max-h-[70vh] overflow-y-auto">
        <p className="text-sm text-slate-600">Sanalgan sonni yozing. Böş qoldirilgan material özgarmaydi. Farq bölsa — «Tuzatiş» bölib yoziladi va tarixda qoladi.</p>
        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-100">
              <th scope="col" className="py-2 pr-3 font-semibold">Material</th>
              <th scope="col" className="py-2 px-3 font-semibold text-right">Tizimda</th>
              <th scope="col" className="py-2 px-3 font-semibold w-[calc(130*var(--px))]">Haqiqatda</th>
              <th scope="col" className="py-2 pl-3 font-semibold text-right">Farq</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map(({ i, raw, bad, diff }) => (
              <tr key={i.id}>
                <td className="py-2 pr-3">
                  <span className="block font-medium text-slate-900">{i.name}</span>
                  {i.category && <span className="block text-xs text-slate-500">{i.category}</span>}
                </td>
                <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap text-slate-700">
                  {fmtQty(i.qty)} <span className="text-slate-500">{i.unit}</span>
                  {packsText(i) && <span className="block text-xs text-slate-500">{packsText(i)}</span>}
                </td>
                <td className="py-2 px-3">
                  <input inputMode="decimal" value={raw} onChange={(e) => setCounted((c) => ({ ...c, [i.id]: e.target.value }))}
                    aria-label={`${i.name} — haqiqatda`} aria-invalid={bad || undefined}
                    className={cn(INPUT, 'tabular-nums text-right', bad && 'border-rose-400 bg-rose-50')} />
                </td>
                <td className={cn('py-2 pl-3 text-right tabular-nums whitespace-nowrap font-semibold',
                  diff == null || diff === 0 ? 'text-slate-400 font-normal' : diff > 0 ? 'text-emerald-700' : 'text-rose-700')}>
                  {diff == null ? '—' : diff === 0 ? 'mos' : `${diff > 0 ? '+' : '−'}${fmtQty(Math.abs(diff))}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <label className="block mt-3">
          <span className={LABEL}>Sabab</span>
          <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} className={INPUT} />
        </label>
        {err && <p role="alert" className="mt-3 rounded-lg bg-rose-50 text-rose-700 text-sm px-3 py-2">{err}</p>}
      </div>
      <div className="flex items-center justify-between gap-3 px-5 py-4 border-t border-slate-100">
        <p className="text-xs text-slate-600 tabular-nums">
          {filled.length ? `${filled.length} ta sanaldi · ${changed.length ? `${changed.length} tasida farq (${plus} ortiq, ${minus} kam)` : 'farq yöq'}` : 'Hali sanalmagan'}
        </p>
        <div className="flex gap-2">
          <button type="button" className={BTN_LIGHT} onClick={onClose}>Bekor qiliş</button>
          <button type="button" className={BTN_DARK} disabled={busy} onClick={() => void save()}>{busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />} Saqlaş</button>
        </div>
      </div>
    </ModalShell>
  )
}

// ── Xarid kerak: kam qolgan, tugagan yoki band qilinganiga yetmaydigan materiallar
/** Olish kerak = band + eng kam qoldiq − ombordagi (0 dan kam bo'lmaydi) */
export const toBuy = (i: WmsItem) => Math.max(0, Math.round((i.reserved + i.min_qty - i.qty) * 1000) / 1000)
export const needsBuying = (i: WmsItem) => !i.archived && (isLow(i) || freeQty(i) < 0 || i.qty < 0)

export function BuyTab({ items }: { items: WmsItem[] }) {
  const list = useMemo(() => items.filter(needsBuying).sort((a, b) => freeQty(a) - a.min_qty - (freeQty(b) - b.min_qty)), [items])
  return (
    <div className="mt-4 rounded-xl border border-slate-200 bg-white overflow-x-auto">
      {!list.length && <p className="p-6 text-sm text-slate-500">Hozir xarid kerak emas: hamma material eng kam qoldiqdan köp va band qilinganiga yetadi.</p>}
      {list.length > 0 && (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-100">
              <th scope="col" className="px-4 py-2.5 font-semibold">Material</th>
              <th scope="col" className="px-4 py-2.5 font-semibold text-right">Qoldiq</th>
              <th scope="col" className="px-4 py-2.5 font-semibold text-right max-md:hidden">Band</th>
              <th scope="col" className="px-4 py-2.5 font-semibold text-right max-md:hidden">Eng kam</th>
              <th scope="col" className="px-4 py-2.5 font-semibold text-right">Oliş kerak</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {list.map((i) => {
              const buy = toBuy(i)
              const packs = i.pack_size && buy > 0 ? Math.ceil(buy / i.pack_size) : 0
              return (
                <tr key={i.id}>
                  <td className="px-4 py-3">
                    <span className="block font-medium text-slate-900">{i.name}</span>
                    <span className="block text-xs text-slate-500">{[i.category, freeQty(i) < 0 ? 'buyurtmalarga yetmaydi' : i.qty <= 0 ? 'tugagan' : 'kam qoldi'].filter(Boolean).join(' · ')}</span>
                  </td>
                  <td className={cn('px-4 py-3 text-right tabular-nums whitespace-nowrap', i.qty <= 0 ? 'text-rose-700 font-semibold' : 'text-slate-700')}>{fmtQty(i.qty)} <span className="text-slate-500 font-normal">{i.unit}</span></td>
                  <td className="px-4 py-3 text-right tabular-nums text-slate-600 max-md:hidden">{i.reserved > 0 ? fmtQty(i.reserved) : '—'}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-slate-600 max-md:hidden">{i.min_qty > 0 ? fmtQty(i.min_qty) : '—'}</td>
                  <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap font-semibold text-slate-900">
                    {buy > 0 ? <>{fmtQty(buy)} <span className="text-slate-500 font-normal">{i.unit}</span></> : '—'}
                    {packs > 0 && <span className="block text-xs font-normal text-slate-500">≈ {fmtQty(packs)} {i.pack_name || 'öram'}</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </div>
  )
}

// ── Jurnal: hamma materiallar harakati
const KINDS = [['', 'Hammasi'], ['in', 'Kirim'], ['out', 'Çiqim'], ['adjust', 'Tuzatiş'], ['writeoff', 'Hisobdan çiqariş']] as const

export function JournalTab({ rev }: { rev: number }) {
  const [kind, setKind] = useState<string>('')
  const [rows, setRows] = useState<WmsJournalRow[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const load = useCallback(async () => {
    const r = await api<{ moves: WmsJournalRow[] }>(`/api/wms/moves${kind ? `?kind=${kind}` : ''}`)
    if (!r.ok) { setErr(r.error); return }
    setErr(null); setRows(r.data.moves)
  }, [kind])
  useEffect(() => { setRows(null); void load() }, [load, rev])

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-1.5">
        {KINDS.map(([k, label]) => <Chip key={k} on={kind === k} onClick={() => setKind(k)}>{label}</Chip>)}
        {rows && <span className="ml-auto text-xs text-slate-500 tabular-nums">{rows.length >= 500 ? 'oxirgi 500 ta yozuv' : `${rows.length} ta yozuv`}</span>}
        {rows && rows.length > 0 && <button type="button" className={BTN_LIGHT} onClick={() => exportJournal(rows)}><Download className="w-4 h-4" aria-hidden="true" /> Excel</button>}
      </div>
      {err && <p role="alert" className="mt-3 rounded-lg bg-rose-50 text-rose-700 text-sm px-4 py-3">{err}</p>}
      <div className="mt-3 rounded-xl border border-slate-200 bg-white overflow-x-auto">
        {!rows && !err && <p className="p-5 text-sm text-slate-400 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Yuklanmoqda…</p>}
        {rows && !rows.length && <p className="p-6 text-sm text-slate-500">Yozuv yöq.</p>}
        {rows && rows.length > 0 && (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                <th scope="col" className="px-4 py-2.5 font-semibold">Sana</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Tur</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Material</th>
                <th scope="col" className="px-4 py-2.5 font-semibold text-right">Miqdor</th>
                <th scope="col" className="px-4 py-2.5 font-semibold max-md:hidden">Kim · izoh</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((m) => (
                <tr key={m.id} className={cn((m.reversed || m.reverses) && 'opacity-55')}>
                  <td className="px-4 py-2.5 tabular-nums whitespace-nowrap text-slate-600">{fmtDate(m.happened_on)}</td>
                  <td className={cn('px-4 py-2.5 whitespace-nowrap text-xs font-semibold', m.kind === 'in' ? 'text-emerald-700' : isWriteoff(m) ? 'text-rose-700' : m.kind === 'out' ? 'text-slate-700' : 'text-amber-700')}>{moveLabel(m)}</td>
                  <td className="px-4 py-2.5 text-slate-900">
                    {m.item}
                    <span className="md:hidden block text-xs text-slate-500">{[m.employee_name, m.order_number, m.reason].filter(Boolean).join(' · ')}</span>
                  </td>
                  <td className={cn('px-4 py-2.5 text-right tabular-nums whitespace-nowrap font-semibold', m.reversed && 'line-through')}>
                    {m.qty > 0 ? '+' : '−'}{fmtQty(Math.abs(m.qty))} <span className="font-normal text-slate-500">{m.unit}</span>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-500 max-md:hidden">{[m.employee_name, m.order_number, m.reason, m.reversed ? 'bekor qilingan' : ''].filter(Boolean).join(' · ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
