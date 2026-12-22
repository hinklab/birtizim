'use client'

// Ombor 6-bosqich (2026-12-22, Trello «Ombor 6»): tayyor mahsulot ro'yxati, Excel'ga chiqarish va
// Excel'dan ko'chirib boshlang'ich ro'yxatni yuklash.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { buildXlsx, downloadBlob, type Cell } from '@/lib/finance/xlsx'
import { fmtQty, fmtSum, freeQty, moveLabel, parseNum, WMS_UNITS, type WmsItem, type WmsJournalRow, type WmsReadyRow } from '@/lib/wms/shared'
import { api, BTN_DARK, BTN_LIGHT, fmtDate, ModalShell, todayIso } from '@/components/wms/ui'

// ── Excel'ga chiqarish
export function exportStock(items: WmsItem[]) {
  const rows: Cell[][] = [['Material', 'Toifa', 'Birlik', 'Qoldiq', 'Band', "Bo'sh", 'Eng kam', "O'rtacha narx", 'Qiymati', 'Oxirgi harakat']]
  for (const i of items) rows.push([i.name, i.category, i.unit, i.qty, i.reserved, freeQty(i), i.min_qty, i.avg_price ?? '', i.avg_price != null && i.qty > 0 ? Math.round(i.qty * i.avg_price) : '', i.last_move_at ? fmtDate(i.last_move_at) : ''])
  downloadBlob(buildXlsx([{ name: 'Qoldiq', rows, widths: [34, 18, 9, 12, 12, 12, 12, 14, 14, 14] }]), `ombor-qoldiq-${todayIso()}.xlsx`)
}
export function exportJournal(moves: WmsJournalRow[]) {
  const rows: Cell[][] = [['Sana', 'Tur', 'Material', 'Miqdor', 'Birlik', 'Narx', 'Buyurtma', 'Kim', 'Izoh', 'Holat']]
  for (const m of moves) rows.push([fmtDate(m.happened_on), moveLabel(m), m.item, m.qty, m.unit, m.unit_price ?? '', m.order_number || '', m.employee_name, m.reason, m.reversed ? 'bekor qilingan' : ''])
  downloadBlob(buildXlsx([{ name: 'Jurnal', rows, widths: [12, 16, 34, 12, 9, 12, 12, 22, 40, 14] }]), `ombor-jurnal-${todayIso()}.xlsx`)
}

// ── Tayyor mahsulot: «Tayyor» bosqichidagi, hali topshirilmagan buyurtmalar
export function ReadyTab() {
  const [rows, setRows] = useState<WmsReadyRow[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const load = useCallback(async () => {
    const r = await api<{ rows: WmsReadyRow[] }>('/api/wms/ready')
    if (!r.ok) { setErr(r.error); return }
    setErr(null); setRows(r.data.rows)
  }, [])
  useEffect(() => { void load() }, [load])
  const days = (iso: string) => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86_400_000))
  const total = (rows || []).reduce((s, r) => s + r.quantity, 0)
  const unpaid = (rows || []).reduce((s, r) => s + r.unpaid, 0)
  return (
    <div className="mt-4">
      <p className="text-sm text-slate-600 tabular-nums">
        {rows ? `${rows.length} ta buyurtma tayyor turibdi · jami ${fmtQty(total)} dona` : 'Tayyor, lekin hali topşirilmagan buyurtmalar'}
        {unpaid > 0 && <span className="text-amber-700"> · tölanmagan {fmtSum(unpaid)}</span>}
      </p>
      {err && <p role="alert" className="mt-3 rounded-lg bg-rose-50 text-rose-700 text-sm px-4 py-3">{err}</p>}
      <div className="mt-3 rounded-xl border border-slate-200 bg-white overflow-x-auto">
        {!rows && !err && <p className="p-5 text-sm text-slate-400 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Yuklanmoqda…</p>}
        {rows && !rows.length && <p className="p-6 text-sm text-slate-500">Tayyor turgan buyurtma yöq.</p>}
        {rows && rows.length > 0 && (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                <th scope="col" className="px-4 py-2.5 font-semibold">Buyurtma</th>
                <th scope="col" className="px-4 py-2.5 font-semibold max-md:hidden">Mijoz</th>
                <th scope="col" className="px-4 py-2.5 font-semibold text-right">Soni</th>
                <th scope="col" className="px-4 py-2.5 font-semibold text-right max-md:hidden">Tölanmagan</th>
                <th scope="col" className="px-4 py-2.5 font-semibold text-right">Kutmoqda</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => {
                const d = days(r.ready_at)
                return (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5">
                      <a href={`/dashboard?highlight=${r.id}`} className="font-medium text-slate-900 tabular-nums underline-offset-4 hover:underline outline-none focus-visible:underline">{r.order_number}</a>
                      <span className="block text-xs text-slate-500 truncate max-w-[calc(200*var(--px))]">{r.title}{r.client && <span className="md:hidden">{r.title ? ' · ' : ''}{r.client}</span>}</span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700 max-md:hidden">{r.client || '—'}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-slate-900">{fmtQty(r.quantity)}</td>
                    <td className={cn('px-4 py-2.5 text-right tabular-nums max-md:hidden', r.unpaid > 0 ? 'text-amber-700 font-semibold' : 'text-slate-400')}>{r.unpaid > 0 ? fmtQty(r.unpaid) : '—'}</td>
                    <td className={cn('px-4 py-2.5 text-right tabular-nums whitespace-nowrap font-semibold', d >= 7 ? 'text-rose-700' : d >= 3 ? 'text-amber-700' : 'text-slate-900')}>
                      {d === 0 ? 'bugun' : `${d} kun`}
                      <span className="block text-xs font-normal text-slate-500">{fmtDate(r.ready_at)} dan</span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

// ── Excel'dan ko'chirib yuklash
type ImportRow = { name: string; category: string; unit: string; qty: string; price: string; min_qty: string; pack_size: string; error: string | null }
const COLS = ['Nomi', 'Toifa', 'Birlik', 'Qoldiq', 'Narx', 'Eng kam', "O'ramda"] as const
const isHeader = (cells: string[]) => /^(nomi|nom|material|название|name)$/i.test((cells[0] || '').trim())

/** Excel'dan nusxalangan matn: har qator — material, ustunlar Tab bilan ajratilgan */
export function parsePasted(text: string): ImportRow[] {
  const out: ImportRow[] = []
  const seen = new Set<string>()
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    const c = line.split('\t').map((x) => x.trim())
    if (!out.length && isHeader(c)) continue
    const [name = '', category = '', unitRaw = '', qty = '', price = '', min_qty = '', pack_size = ''] = c
    const unit = unitRaw.toLowerCase()
    let error: string | null = null
    const num = (v: string, label: string, positive = false) => {
      if (!v) return
      const n = parseNum(v)
      if (n == null || n < 0 || (positive && n === 0)) error = error || `${label} notöğri`
    }
    if (name.length < 2) error = 'nomi yöq'
    else if (seen.has(name.toLowerCase())) error = 'takror'
    seen.add(name.toLowerCase())
    if (unit && !(WMS_UNITS as readonly string[]).includes(unit)) error = error || `birlik: ${WMS_UNITS.join(', ')}`
    num(qty, 'qoldiq'); num(price, 'narx'); num(min_qty, 'eng kam'); num(pack_size, 'öram', true)
    out.push({ name, category, unit: unit || 'dona', qty, price, min_qty, pack_size, error })
  }
  return out
}

export function ImportModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState<{ created: number; stocked: number; skipped: string[] } | null>(null)
  const rows = useMemo(() => parsePasted(text), [text])
  const bad = rows.filter((r) => r.error).length

  const template = () => downloadBlob(buildXlsx([{ name: 'Materiallar', widths: [34, 18, 9, 12, 12, 12, 12], rows: [
    [...COLS], ['Ilm A4 80 gr', "Ichki qog'oz", 'list', 12500, 60, 5000, 500], ['Muqova A3 250 gr', "Muqova qog'ozi", 'list', 800, 450, 200, ''], ['Termokley', 'Kley', 'kg', 12, 38000, 3, ''],
  ] }]), 'ombor-namuna.xlsx')

  const save = async () => {
    if (!rows.length) { setErr('Röyxatni Excel’dan nusxalab qöying'); return }
    if (bad) { setErr(`${bad} ta qatorda xato bor — tuzatib, qayta qöying`); return }
    setBusy(true); setErr(null)
    const r = await api<{ created: number; stocked: number; skipped: string[] }>('/api/wms/import', { method: 'POST', body: JSON.stringify({ rows }) })
    setBusy(false)
    if (!r.ok) { setErr(r.error); return }
    setDone(r.data)
  }

  return (
    <ModalShell title="Excel’dan yuklaş" onClose={done ? onSaved : onClose} wide>
      {done ? (
        <>
          <div className="px-5 py-5 space-y-2 text-sm text-slate-700">
            <p className="text-base font-semibold text-slate-900">Yuklandi</p>
            <p className="tabular-nums">Yangi material: {done.created} ta · qoldiq yozildi: {done.stocked} ta</p>
            {done.skipped.length > 0 && (
              <p className="rounded-lg bg-amber-50 text-amber-800 px-3 py-2">
                {done.skipped.length} ta materialning qoldiği yozilmadi — ularda allaqaçon harakat bor (ikki marta yozilib qolmasin): {done.skipped.slice(0, 8).join(', ')}{done.skipped.length > 8 ? ' …' : ''}. Kerak bölsa «Inventarizatsiya» bilan tuzating.
              </p>
            )}
          </div>
          <div className="flex justify-end px-5 py-4 border-t border-slate-100"><button type="button" className={BTN_DARK} onClick={onSaved}>Yopiş</button></div>
        </>
      ) : (
        <>
          <div className="px-5 py-4 space-y-3 max-h-[70vh] overflow-y-auto">
            <p className="text-sm text-slate-600">
              Excel’da ustunlarni şu tartibda tayyorlang: <b>{COLS.join(' · ')}</b>. Qatorlarni belgilab nusxalang (Ctrl+C) va pastga qöying (Ctrl+V). Faqat «Nomi» majburiy.
              {' '}<button type="button" onClick={template} className="font-medium text-slate-900 underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-slate-400 rounded">Namunani yuklab oliş</button>
            </p>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} aria-label="Excel’dan nusxalangan röyxat" spellCheck={false}
              placeholder={'Ilm A4 80 gr\tIchki qog\'oz\tlist\t12500\t60\t5000\t500'}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-mono text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-slate-400 placeholder:text-slate-400" />
            {rows.length > 0 && (
              <div className="rounded-xl border border-slate-200 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                    {COLS.map((c, i) => <th key={c} scope="col" className={cn('px-3 py-2 font-semibold', i >= 3 && 'text-right')}>{c}</th>)}
                  </tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.slice(0, 200).map((r, i) => (
                      <tr key={i} className={cn(r.error && 'bg-rose-50')}>
                        <td className="px-3 py-1.5 text-slate-900">{r.name || '—'}{r.error && <span className="block text-xs text-rose-700">{r.error}</span>}</td>
                        <td className="px-3 py-1.5 text-slate-600">{r.category}</td>
                        <td className="px-3 py-1.5 text-slate-600">{r.unit}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{r.qty}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{r.price}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{r.min_qty}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{r.pack_size}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-xs text-slate-500">Bor material qayta yaratilmaydi. Qoldiq faqat hali harakati yöq materialga yoziladi — röyxatni ikki marta yuklasangiz ham ikki baravar bölib qolmaydi.</p>
            {err && <p role="alert" className="rounded-lg bg-rose-50 text-rose-700 text-sm px-3 py-2">{err}</p>}
          </div>
          <div className="flex items-center justify-between gap-3 px-5 py-4 border-t border-slate-100">
            <p className="text-xs text-slate-600 tabular-nums">{rows.length ? `${rows.length} ta qator${bad ? ` · ${bad} tasida xato` : ''}` : ''}</p>
            <div className="flex gap-2">
              <button type="button" className={BTN_LIGHT} onClick={onClose}>Bekor qiliş</button>
              <button type="button" className={BTN_DARK} disabled={busy || !rows.length} onClick={() => void save()}>{busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />} Yuklaş</button>
            </div>
          </div>
        </>
      )}
    </ModalShell>
  )
}
