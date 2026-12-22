'use client'

// Ombor 3-bosqich (2026-12-22, Trello «Ombor 3»): «Band» tabi — faol buyurtmalarga kerakli material.
// Kerak ikki manbadan keladi: qo'lda band qilingan (hamma kompaniya) va kitob hisoblagichi (bet va nusxadan, avtomatik).

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Loader2, Plus, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { SelectMenu } from '@/components/ui/select-menu'
import { confirmDialog } from '@/components/ui/app-dialog'
import { fmtQty, freeQty, parseNum, type WmsItem, type WmsNeedRow } from '@/lib/wms/shared'
import { api, BTN_DARK, BTN_LIGHT, Chip, INPUT, LABEL, ModalShell } from '@/components/wms/ui'

export function NeedsTab({ items, rev, onChanged }: { items: WmsItem[]; rev: number; onChanged: () => void }) {
  const [rows, setRows] = useState<WmsNeedRow[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [shortOnly, setShortOnly] = useState(false)
  const load = useCallback(async () => {
    const r = await api<{ rows: WmsNeedRow[] }>('/api/wms/needs')
    if (!r.ok) { setErr(r.error); return }
    setErr(null); setRows(r.data.rows)
  }, [])
  useEffect(() => { void load() }, [load, rev])

  // Yetmaydigan materiallar: band qilingani ombordagidan köp
  const shortItems = useMemo(() => new Set(items.filter((i) => freeQty(i) < 0).map((i) => i.id)), [items])
  const open = (rows || []).filter((r) => r.left > 0)
  const shown = shortOnly ? open.filter((r) => shortItems.has(r.item_id)) : (rows || [])
  const shortCount = open.filter((r) => shortItems.has(r.item_id)).length

  const remove = async (r: WmsNeedRow) => {
    if (!r.need_id) return
    const ok = await confirmDialog({ title: 'Bandni olib taşlaysizmi?', message: `${r.order_number}: ${r.item}. Ombor qoldiği özgarmaydi — faqat reja öçadi.`, confirmLabel: 'Olib taşlaş', tone: 'warning' })
    if (!ok) return
    const res = await api(`/api/wms/needs/${r.need_id}`, { method: 'DELETE' })
    if (!res.ok) { setErr(res.error); return }
    onChanged()
  }

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-slate-600 tabular-nums">
          {rows ? `${open.length} ta band` : 'Buyurtmalarga kerakli material'}
          {shortCount > 0 && <span className="text-rose-700"> · {shortCount} tasiga material yetmaydi</span>}
        </p>
        {shortCount > 0 && <Chip on={shortOnly} tone="amber" onClick={() => setShortOnly((v) => !v)}>Faqat yetmaydiganlar</Chip>}
        <button type="button" className={cn(BTN_LIGHT, 'ml-auto')} disabled={!items.length} onClick={() => setAdding(true)}>
          <Plus className="w-4 h-4" aria-hidden="true" /> Band qiliş
        </button>
      </div>
      {err && <p role="alert" className="mt-3 rounded-lg bg-rose-50 text-rose-700 text-sm px-4 py-3">{err}</p>}
      <div className="mt-3 rounded-xl border border-slate-200 bg-white overflow-x-auto">
        {!rows && !err && <p className="p-5 text-sm text-slate-400 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Yuklanmoqda…</p>}
        {rows && !shown.length && (
          <p className="p-6 text-sm text-slate-500">
            Hozir band qilingan material yöq. «Band qiliş» bilan buyurtmaga kerakli materialni yozsangiz, u «böş qoldiq»dan ayiriladi va yetmasa oldindan körinadi.
          </p>
        )}
        {shown.length > 0 && (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                <th scope="col" className="px-4 py-2.5 font-semibold">Buyurtma</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Material</th>
                <th scope="col" className="px-4 py-2.5 font-semibold text-right">Kerak</th>
                <th scope="col" className="px-4 py-2.5 font-semibold text-right max-md:hidden">Çiqarilgan</th>
                <th scope="col" className="px-4 py-2.5 font-semibold text-right">Band</th>
                <th scope="col" className="px-2 py-2.5"><span className="sr-only">Amal</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shown.map((r) => {
                const short = r.left > 0 && shortItems.has(r.item_id)
                return (
                  <tr key={r.key} className={cn(r.left <= 0 && 'opacity-55')}>
                    <td className="px-4 py-3 align-top">
                      <span className="block font-medium text-slate-900 tabular-nums">{r.order_number}</span>
                      {r.order_title && <span className="block text-xs text-slate-500 truncate max-w-[calc(260*var(--px))]">{r.order_title}</span>}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <span className="block text-slate-900">{r.item}</span>
                      <span className="block text-xs text-slate-500">{[r.source, r.note].filter(Boolean).join(' · ')}</span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap align-top text-slate-700">{fmtQty(r.need)} <span className="text-slate-500">{r.unit}</span></td>
                    <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap align-top text-slate-600 max-md:hidden">{r.issued > 0 ? fmtQty(r.issued) : '—'}</td>
                    <td className={cn('px-4 py-3 text-right tabular-nums whitespace-nowrap align-top font-semibold', short ? 'text-rose-700' : 'text-slate-900')}>
                      {r.left > 0 ? fmtQty(r.left) : 'berilgan'}
                      {short && <span className="block text-xs font-normal">yetmaydi</span>}
                    </td>
                    <td className="px-2 py-2 align-top">
                      {r.need_id && (
                        <button type="button" onClick={() => void remove(r)} title="Bandni olib taşlaş" aria-label="Bandni olib taşlaş"
                          className="h-9 w-9 rounded-lg inline-flex items-center justify-center text-slate-500 hover:bg-slate-100 outline-none focus-visible:ring-2 focus-visible:ring-slate-400">
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
      {adding && <NeedModal items={items} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); onChanged() }} />}
    </div>
  )
}

type Line = { key: number; item_id: string; qty: string }
let lineSeq = 0
const newLine = (): Line => ({ key: ++lineSeq, item_id: '', qty: '' })

function NeedModal({ items, onClose, onSaved }: { items: WmsItem[]; onClose: () => void; onSaved: () => void }) {
  const [orderNumber, setOrderNumber] = useState('')
  const [lines, setLines] = useState<Line[]>(() => [newLine()])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])
  const patch = (key: number, p: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)))

  const save = async () => {
    const out: { item_id: string; qty: number }[] = []
    for (const l of lines) {
      if (!l.item_id && !l.qty) continue
      const item = byId.get(l.item_id)
      if (!item) { setErr('Material tanlang'); return }
      const n = parseNum(l.qty)
      if (n == null || n <= 0) { setErr(`«${item.name}»: miqdorni kiriting`); return }
      out.push({ item_id: l.item_id, qty: n })
    }
    if (!orderNumber.trim()) { setErr('Buyurtma raqamini kiriting'); return }
    if (!out.length) { setErr('Kamida bitta material kiriting'); return }
    setBusy(true); setErr(null)
    const r = await api('/api/wms/needs', { method: 'POST', body: JSON.stringify({ order_number: orderNumber, lines: out, note }) })
    setBusy(false)
    if (!r.ok) { setErr(r.error); return }
    onSaved()
  }

  return (
    <ModalShell title="Buyurtmaga material band qiliş" onClose={onClose}>
      <div className="px-5 py-4 space-y-3 max-h-[70vh] overflow-y-auto">
        <label className="block">
          <span className={LABEL}>Buyurtma raqami</span>
          <input autoFocus value={orderNumber} onChange={(e) => setOrderNumber(e.target.value)} maxLength={40} className={INPUT} placeholder="ORD-123" />
        </label>
        {lines.map((l) => {
          const item = byId.get(l.item_id)
          const used = new Set(lines.filter((x) => x.key !== l.key).map((x) => x.item_id))
          return (
            <div key={l.key} className="grid gap-2 grid-cols-[minmax(0,1fr)_calc(110*var(--px))_auto] items-end">
              <div>
                <span className={LABEL}>Material</span>
                <SelectMenu ariaLabel="Material" value={l.item_id} onChange={(v) => patch(l.key, { item_id: v })} className="w-full"
                  options={[{ value: '', label: 'Tanlang…' }, ...items.filter((i) => !used.has(i.id)).map((i) => ({ value: i.id, label: `${i.name} — böş ${fmtQty(freeQty(i))} ${i.unit}` }))]} />
              </div>
              <label>
                <span className={LABEL}>Miqdor{item ? `, ${item.unit}` : ''}</span>
                <input inputMode="decimal" value={l.qty} onChange={(e) => patch(l.key, { qty: e.target.value })} className={cn(INPUT, 'tabular-nums')} placeholder="0" />
              </label>
              <button type="button" onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== l.key) : [newLine()]))}
                aria-label="Qatorni olib taşlaş" className="h-10 w-10 rounded-lg inline-flex items-center justify-center text-slate-500 hover:bg-slate-100 outline-none focus-visible:ring-2 focus-visible:ring-slate-400">
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )
        })}
        {lines.length < items.length && (
          <button type="button" onClick={() => setLines((ls) => [...ls, newLine()])} className="text-sm font-medium text-slate-700 hover:text-slate-900 inline-flex items-center gap-1.5 outline-none focus-visible:underline">
            <Plus className="w-4 h-4" aria-hidden="true" /> Yana material
          </button>
        )}
        <label className="block">
          <span className={LABEL}>Izoh</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className={INPUT} />
        </label>
        <p className="text-xs text-slate-500">Band — reja: ombor qoldiği özgarmaydi. Material berilganda «Çiqim»da şu buyurtma raqamini yozing — band özi kamayadi.</p>
        {err && <p role="alert" className="rounded-lg bg-rose-50 text-rose-700 text-sm px-3 py-2">{err}</p>}
      </div>
      <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-100">
        <button type="button" className={BTN_LIGHT} onClick={onClose}>Bekor qiliş</button>
        <button type="button" className={BTN_DARK} disabled={busy} onClick={() => void save()}>{busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />} Band qiliş</button>
      </div>
    </ModalShell>
  )
}
