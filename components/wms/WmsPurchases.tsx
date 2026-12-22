'use client'

// Ombor 2-bosqich (2026-12-22, Trello «Ombor 2»): xarid oynasi, xaridlar ro'yxati va yetkazib beruvchilar.
// Xarid bitta amalda uch joyni yangilaydi: ombor kirimi, Moliya kassasi (to'langan qism) va Qarzlarimiz (qolgani).

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Loader2, Pencil, Plus, Trash2, Undo2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { SelectMenu } from '@/components/ui/select-menu'
import { DateInput } from '@/components/ui/date-input'
import { confirmDialog } from '@/components/ui/app-dialog'
import { fmtQty, fmtSum, parseNum, type WmsItem, type WmsPurchase, type WmsSupplier } from '@/lib/wms/shared'
import { api, BTN_DARK, BTN_LIGHT, fmtDate, INPUT, LABEL, ModalShell, todayIso } from '@/components/wms/ui'

const NEW_SUPPLIER = '__new__'

type Line = { key: number; item_id: string; qty: string; price: string; byPack: boolean }
let lineSeq = 0
const newLine = (): Line => ({ key: ++lineSeq, item_id: '', qty: '', price: '', byPack: false })

// ── Xarid oynasi
export function PurchaseModal({ items, onClose, onSaved }: { items: WmsItem[]; onClose: () => void; onSaved: () => void }) {
  const [suppliers, setSuppliers] = useState<WmsSupplier[] | null>(null)
  const [supplierId, setSupplierId] = useState('')
  const [newName, setNewName] = useState('')
  const [lines, setLines] = useState<Line[]>(() => [newLine()])
  const [date, setDate] = useState(todayIso)
  const [paid, setPaid] = useState('')        // böş — töliq tölangan
  const [paidTouched, setPaidTouched] = useState(false)
  const [method, setMethod] = useState<'cash' | 'card'>('cash')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])
  const patch = (key: number, p: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)))

  useEffect(() => {
    let off = false
    void api<{ suppliers: WmsSupplier[] }>('/api/wms/suppliers').then((r) => {
      if (off) return
      if (!r.ok) { setErr(r.error); setSuppliers([]); return }
      const list = r.data.suppliers.filter((s) => !s.archived)
      setSuppliers(list)
      if (!list.length) setSupplierId(NEW_SUPPLIER)
    })
    return () => { off = true }
  }, [])

  // Har qator: birlikdagi miqdor va bir birlik narxi (öramda kiritilgan bölsa — ötkaziladi)
  const parsed = lines.map((l) => {
    const item = byId.get(l.item_id)
    const n = parseNum(l.qty), p = parseNum(l.price)
    const mult = item && l.byPack && item.pack_size ? item.pack_size : 1
    return { l, item, qty: n != null ? n * mult : null, unitPrice: p != null ? p / mult : null, sum: n != null && p != null ? n * p : 0 }
  })
  const total = Math.round(parsed.reduce((s, x) => s + x.sum, 0))
  const paidNum = paidTouched ? Math.round(parseNum(paid) ?? 0) : total
  const debt = Math.max(0, total - paidNum)

  const save = async () => {
    const out: { item_id: string; qty: number; unit_price: number }[] = []
    for (const x of parsed) {
      if (!x.l.item_id && !x.l.qty && !x.l.price) continue
      if (!x.item) { setErr('Material tanlang'); return }
      if (x.qty == null || x.qty <= 0) { setErr(`«${x.item.name}»: miqdorni kiriting`); return }
      if (x.unitPrice == null || x.unitPrice < 0) { setErr(`«${x.item.name}»: narxini kiriting`); return }
      out.push({ item_id: x.item.id, qty: x.qty, unit_price: x.unitPrice })
    }
    if (!out.length) { setErr('Kamida bitta material kiriting'); return }
    if (paidNum < 0 || paidNum > total) { setErr('Tölangan summa jami summadan oşmasligi kerak'); return }
    setBusy(true); setErr(null)
    let sid = supplierId
    if (sid === NEW_SUPPLIER) {
      const r = await api<{ id: string }>('/api/wms/suppliers', { method: 'POST', body: JSON.stringify({ name: newName }) })
      if (!r.ok) { setBusy(false); setErr(r.error); return }
      sid = r.data.id
      // Xarid saqlanmay qolsa ham yangi yetkazib beruvçi qayta yaratilmasin
      setSuppliers((list) => [...(list || []), { id: sid, name: newName.trim(), phone: '', note: '', archived: false, purchases: 0, total: 0, debt: 0, last_on: null }])
      setSupplierId(sid)
    }
    if (!sid) { setBusy(false); setErr('Yetkazib beruvçini tanlang'); return }
    const r = await api('/api/wms/purchases', { method: 'POST', body: JSON.stringify({ supplier_id: sid, happened_on: date, lines: out, paid: paidNum, method, note }) })
    setBusy(false)
    if (!r.ok) { setErr(r.error); return }
    onSaved()
  }

  return (
    <ModalShell title="Xarid" onClose={onClose} wide>
      <div className="px-5 py-4 space-y-3 max-h-[70vh] overflow-y-auto">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <span className={LABEL}>Yetkazib beruvçi</span>
            {!suppliers ? <p className="h-10 flex items-center text-sm text-slate-400"><Loader2 className="w-4 h-4 animate-spin mr-2" aria-hidden="true" /> Yuklanmoqda…</p> : (
              <SelectMenu ariaLabel="Yetkazib beruvçi" value={supplierId} onChange={setSupplierId} className="w-full"
                options={[...(supplierId ? [] : [{ value: '', label: 'Tanlang…' }]), ...suppliers.map((s) => ({ value: s.id, label: s.name })), { value: NEW_SUPPLIER, label: '+ Yangi yetkazib beruvçi' }]} />
            )}
          </div>
          {supplierId === NEW_SUPPLIER ? (
            <label>
              <span className={LABEL}>Yangi yetkazib beruvçi nomi</span>
              <input autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={120} className={INPUT} placeholder="Masalan: Qoğoz bozori, Anvar aka" />
            </label>
          ) : (
            <div>
              <span className={LABEL}>Sana</span>
              <DateInput value={date} onChange={setDate} max={todayIso()} aria-label="Sana" className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm" />
            </div>
          )}
          {supplierId === NEW_SUPPLIER && (
            <div>
              <span className={LABEL}>Sana</span>
              <DateInput value={date} onChange={setDate} max={todayIso()} aria-label="Sana" className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm" />
            </div>
          )}
        </div>

        {parsed.map(({ l, item, sum }, idx) => {
          const used = new Set(lines.filter((x) => x.key !== l.key).map((x) => x.item_id))
          const unitLabel = item ? (l.byPack && item.pack_size ? item.pack_name || 'öram' : item.unit) : ''
          return (
            <div key={l.key} className="rounded-xl border border-slate-200 p-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] items-end">
              <div>
                <span className={LABEL}>Material {lines.length > 1 ? idx + 1 : ''}</span>
                <SelectMenu ariaLabel="Material" value={l.item_id} onChange={(v) => patch(l.key, { item_id: v, byPack: Boolean(byId.get(v)?.pack_size) })}
                  options={[{ value: '', label: 'Tanlang…' }, ...items.filter((i) => !used.has(i.id)).map((i) => ({ value: i.id, label: `${i.name} — ${fmtQty(i.qty)} ${i.unit}` }))]}
                  className="w-full" />
              </div>
              <button type="button" onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== l.key) : [newLine()]))}
                aria-label="Qatorni olib taşlaş" className="h-10 w-10 rounded-lg inline-flex items-center justify-center text-slate-500 hover:bg-slate-100 outline-none focus-visible:ring-2 focus-visible:ring-slate-400 max-sm:hidden">
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
              <div className="sm:col-span-2 grid gap-2 grid-cols-2 sm:grid-cols-3">
                <label>
                  <span className={LABEL}>Miqdor{unitLabel ? `, ${unitLabel}` : ''}</span>
                  <input inputMode="decimal" value={l.qty} onChange={(e) => patch(l.key, { qty: e.target.value })} className={cn(INPUT, 'tabular-nums')} placeholder="0" />
                </label>
                <label>
                  <span className={LABEL}>Narxi, söm{unitLabel ? ` / ${unitLabel}` : ''}</span>
                  <input inputMode="decimal" value={l.price} onChange={(e) => patch(l.key, { price: e.target.value })} className={cn(INPUT, 'tabular-nums')} placeholder="0" />
                </label>
                {item?.pack_size ? (
                  <div>
                    <span className={LABEL}>Qanday kiritiladi</span>
                    <div className="flex h-10 rounded-lg ring-1 ring-slate-200 overflow-hidden text-sm">
                      {[true, false].map((p) => (
                        <button key={String(p)} type="button" aria-pressed={l.byPack === p} onClick={() => patch(l.key, { byPack: p })}
                          className={cn('flex-1 px-2 font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-400', l.byPack === p ? 'bg-[#373435] text-white' : 'bg-white text-slate-700 hover:bg-slate-50')}>
                          {p ? item.pack_name || 'öram' : item.unit}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
              {sum > 0 && <p className="sm:col-span-2 text-xs text-slate-500 tabular-nums">Summa: {fmtSum(sum)}</p>}
            </div>
          )
        })}
        {lines.length < items.length && (
          <button type="button" onClick={() => setLines((ls) => [...ls, newLine()])} className="text-sm font-medium text-slate-700 hover:text-slate-900 inline-flex items-center gap-1.5 outline-none focus-visible:underline">
            <Plus className="w-4 h-4" aria-hidden="true" /> Yana material
          </button>
        )}

        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 grid gap-3 sm:grid-cols-3 items-end">
          <div>
            <span className={LABEL}>Jami</span>
            <p className="h-10 flex items-center text-lg font-semibold tabular-nums text-slate-900">{fmtSum(total)}</p>
          </div>
          <label>
            <span className={LABEL}>Hozir tölandi, söm</span>
            <input inputMode="decimal" value={paidTouched ? paid : total ? String(total) : ''} onChange={(e) => { setPaidTouched(true); setPaid(e.target.value) }}
              className={cn(INPUT, 'tabular-nums')} placeholder="0" />
          </label>
          <div>
            <span className={LABEL}>Tölov turi</span>
            <div className="flex h-10 rounded-lg ring-1 ring-slate-200 overflow-hidden text-sm bg-white">
              {(['cash', 'card'] as const).map((m) => (
                <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)}
                  className={cn('flex-1 px-2 font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-400', method === m ? 'bg-[#373435] text-white' : 'bg-white text-slate-700 hover:bg-slate-50')}>
                  {m === 'cash' ? 'Naqd' : 'Karta'}
                </button>
              ))}
            </div>
          </div>
          <p className="sm:col-span-3 text-xs text-slate-600 tabular-nums">
            {total <= 0 ? 'Material va narxni kiriting.'
              : debt > 0 ? `Kassadan ${fmtSum(paidNum)} çiqim yoziladi. Qolgan ${fmtSum(debt)} — Moliya → «Qarzlarimiz»ga tuşadi.`
                : `Kassadan ${fmtSum(paidNum)} çiqim yoziladi («Material» xarajati). Moliyaga alohida kiritiş kerak emas.`}
          </p>
        </div>
        <label className="block">
          <span className={LABEL}>Izoh</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className={INPUT} />
        </label>
        {err && <p role="alert" className="rounded-lg bg-rose-50 text-rose-700 text-sm px-3 py-2">{err}</p>}
      </div>
      <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-100">
        <button type="button" className={BTN_LIGHT} onClick={onClose}>Bekor qiliş</button>
        <button type="button" className={BTN_DARK} disabled={busy || total <= 0} onClick={() => void save()}>
          {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />} Xaridni saqlaş
        </button>
      </div>
    </ModalShell>
  )
}

// ── Xaridlar ro'yxati
export function PurchasesTab({ rev, onChanged }: { rev: number; onChanged: () => void }) {
  const [list, setList] = useState<WmsPurchase[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const load = useCallback(async () => {
    const r = await api<{ purchases: WmsPurchase[] }>('/api/wms/purchases')
    if (!r.ok) { setErr(r.error); return }
    setErr(null); setList(r.data.purchases)
  }, [])
  useEffect(() => { void load() }, [load, rev])

  const cancel = async (p: WmsPurchase) => {
    const ok = await confirmDialog({
      title: 'Xaridni bekor qilasizmi?', tone: 'warning', confirmLabel: 'Bekor qiliş',
      message: `${p.supplier}, ${fmtDate(p.happened_on)}, ${fmtSum(p.total)}. Ombor qoldiği qaytadi, kassadagi xarajat va qarz yozuvi öçiriladi. Xarid tarixda «bekor qilingan» bölib qoladi.`,
    })
    if (!ok) return
    const r = await api(`/api/wms/purchases/${p.id}/cancel`, { method: 'POST' })
    if (!r.ok) { setErr(r.error); return }
    onChanged()
  }

  return (
    <div className="mt-4">
      {err && <p role="alert" className="mb-3 rounded-lg bg-rose-50 text-rose-700 text-sm px-4 py-3">{err}</p>}
      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        {!list && !err && <p className="p-5 text-sm text-slate-400 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Yuklanmoqda…</p>}
        {list && !list.length && <p className="p-6 text-sm text-slate-500">Hali xarid yöq. Yuqoridagi «Xarid» tugmasi bilan birinçisini kiriting — ombor ham, Moliya ham özi yangilanadi.</p>}
        {list && list.length > 0 && (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                <th scope="col" className="px-4 py-2.5 font-semibold">Sana</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Yetkazib beruvçi va materiallar</th>
                <th scope="col" className="px-4 py-2.5 font-semibold text-right">Jami</th>
                <th scope="col" className="px-4 py-2.5 font-semibold text-right max-md:hidden">Tölangan</th>
                <th scope="col" className="px-4 py-2.5 font-semibold text-right">Qarz</th>
                <th scope="col" className="px-2 py-2.5"><span className="sr-only">Amal</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.map((p) => (
                <tr key={p.id} className={cn(p.cancelled && 'opacity-55')}>
                  <td className="px-4 py-3 tabular-nums whitespace-nowrap align-top text-slate-600">{fmtDate(p.happened_on)}</td>
                  <td className="px-4 py-3 align-top">
                    <span className={cn('block font-medium text-slate-900', p.cancelled && 'line-through')}>{p.supplier}</span>
                    <span className="block text-xs text-slate-500 tabular-nums">
                      {p.lines.map((l) => `${l.item} — ${fmtQty(l.qty)} ${l.unit}${l.unit_price != null ? ` × ${fmtQty(l.unit_price)}` : ''}`).join('; ')}
                    </span>
                    {(p.note || p.cancelled || p.employee_name) && (
                      <span className="block text-xs text-slate-500">{[p.cancelled ? 'bekor qilingan' : '', p.employee_name, p.note].filter(Boolean).join(' · ')}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap align-top font-semibold text-slate-900">{fmtQty(p.total)}</td>
                  <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap align-top text-slate-600 max-md:hidden">
                    {p.paid > 0 ? `${fmtQty(p.paid)} · ${p.method === 'card' ? 'karta' : 'naqd'}` : '—'}
                  </td>
                  <td className={cn('px-4 py-3 text-right tabular-nums whitespace-nowrap align-top', p.debt > 0 ? 'font-semibold text-amber-700' : 'text-slate-400')}>{p.debt > 0 ? fmtQty(p.debt) : '—'}</td>
                  <td className="px-2 py-2 align-top">
                    {!p.cancelled && (
                      <button type="button" onClick={() => void cancel(p)} title="Xaridni bekor qiliş" aria-label="Xaridni bekor qiliş"
                        className="h-9 w-9 rounded-lg inline-flex items-center justify-center text-slate-500 hover:bg-slate-100 outline-none focus-visible:ring-2 focus-visible:ring-slate-400">
                        <Undo2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

// ── Yetkazib beruvchilar
export function SuppliersTab({ rev, onChanged }: { rev: number; onChanged: () => void }) {
  const [list, setList] = useState<WmsSupplier[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [editing, setEditing] = useState<WmsSupplier | 'new' | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  const load = useCallback(async () => {
    const r = await api<{ suppliers: WmsSupplier[] }>('/api/wms/suppliers')
    if (!r.ok) { setErr(r.error); return }
    setErr(null); setList(r.data.suppliers)
  }, [])
  useEffect(() => { void load() }, [load, rev])

  const archive = async (s: WmsSupplier) => {
    const r = await api(`/api/wms/suppliers/${s.id}`, { method: 'PATCH', body: JSON.stringify({ archived: !s.archived }) })
    if (!r.ok) { setErr(r.error); return }
    onChanged()
  }
  const shown = (list || []).filter((s) => (showArchived ? s.archived : !s.archived))
  const archivedCount = (list || []).filter((s) => s.archived).length
  const debtTotal = (list || []).reduce((sum, s) => sum + s.debt, 0)

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-slate-600 tabular-nums">
          {debtTotal > 0 ? <>Yetkazib beruvçilarga qarzimiz: <b className="text-amber-700">{fmtSum(debtTotal)}</b> — Moliya → «Qarzlarimiz»da tölanadi.</> : 'Qarz yöq.'}
        </p>
        <div className="ml-auto flex items-center gap-2">
          {archivedCount > 0 && (
            <button type="button" aria-pressed={showArchived} onClick={() => setShowArchived((v) => !v)} className={BTN_LIGHT}>{showArchived ? 'Faollarni körsatiş' : `Arxiv · ${archivedCount}`}</button>
          )}
          <button type="button" className={BTN_LIGHT} onClick={() => setEditing('new')}><Plus className="w-4 h-4" aria-hidden="true" /> Yetkazib beruvçi qöşiş</button>
        </div>
      </div>
      {err && <p role="alert" className="mt-3 rounded-lg bg-rose-50 text-rose-700 text-sm px-4 py-3">{err}</p>}
      <div className="mt-3 rounded-xl border border-slate-200 bg-white overflow-x-auto">
        {!list && !err && <p className="p-5 text-sm text-slate-400 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Yuklanmoqda…</p>}
        {list && !shown.length && <p className="p-6 text-sm text-slate-500">{showArchived ? 'Arxiv böş.' : 'Hali yetkazib beruvçi yöq. Xarid kiritayotganda ham yangi nom yozib qöşsa böladi.'}</p>}
        {shown.length > 0 && (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                <th scope="col" className="px-4 py-2.5 font-semibold">Yetkazib beruvçi</th>
                <th scope="col" className="px-4 py-2.5 font-semibold text-right max-md:hidden">Xaridlar</th>
                <th scope="col" className="px-4 py-2.5 font-semibold text-right">Jami summa</th>
                <th scope="col" className="px-4 py-2.5 font-semibold text-right">Qarzimiz</th>
                <th scope="col" className="px-4 py-2.5 font-semibold text-right max-md:hidden">Oxirgi xarid</th>
                <th scope="col" className="px-2 py-2.5"><span className="sr-only">Amal</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shown.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-3">
                    <span className="block font-medium text-slate-900">{s.name}</span>
                    {(s.phone || s.note) && <span className="block text-xs text-slate-500">{[s.phone, s.note].filter(Boolean).join(' · ')}</span>}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-slate-600 max-md:hidden">{s.purchases || '—'}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-slate-900 whitespace-nowrap">{s.total > 0 ? fmtQty(s.total) : '—'}</td>
                  <td className={cn('px-4 py-3 text-right tabular-nums whitespace-nowrap', s.debt > 0 ? 'font-semibold text-amber-700' : 'text-slate-400')}>{s.debt > 0 ? fmtQty(s.debt) : '—'}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-slate-500 max-md:hidden">{s.last_on ? fmtDate(s.last_on) : '—'}</td>
                  <td className="px-2 py-2 whitespace-nowrap text-right">
                    <button type="button" onClick={() => setEditing(s)} title="Tahrirlaş" aria-label={`${s.name} — tahrirlaş`}
                      className="h-9 w-9 rounded-lg inline-flex items-center justify-center text-slate-500 hover:bg-slate-100 outline-none focus-visible:ring-2 focus-visible:ring-slate-400">
                      <Pencil className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button type="button" onClick={() => void archive(s)} className="h-9 px-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 outline-none focus-visible:ring-2 focus-visible:ring-slate-400">
                      {s.archived ? 'Qaytariş' : 'Arxivga'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {editing && <SupplierModal supplier={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged() }} />}
    </div>
  )
}

function SupplierModal({ supplier, onClose, onSaved }: { supplier: WmsSupplier | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(supplier?.name || '')
  const [phone, setPhone] = useState(supplier?.phone || '')
  const [note, setNote] = useState(supplier?.note || '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const save = async () => {
    setBusy(true); setErr(null)
    const body = JSON.stringify({ name, phone, note })
    const r = supplier ? await api(`/api/wms/suppliers/${supplier.id}`, { method: 'PATCH', body }) : await api('/api/wms/suppliers', { method: 'POST', body })
    setBusy(false)
    if (!r.ok) { setErr(r.error); return }
    onSaved()
  }
  return (
    <ModalShell title={supplier ? 'Yetkazib beruvçini tahrirlaş' : 'Yangi yetkazib beruvçi'} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void save() }}>
        <div className="px-5 py-4 grid gap-3">
          <label>
            <span className={LABEL}>Nomi</span>
            <input autoFocus required value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className={INPUT} />
          </label>
          <label>
            <span className={LABEL}>Telefon</span>
            <input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} className={cn(INPUT, 'tabular-nums')} placeholder="+998 90 123 45 67" />
          </label>
          <label>
            <span className={LABEL}>Izoh</span>
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} className={INPUT} placeholder="Nima olinadi, manzil…" />
          </label>
          {err && <p role="alert" className="rounded-lg bg-rose-50 text-rose-700 text-sm px-3 py-2">{err}</p>}
        </div>
        <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-100">
          <button type="button" className={BTN_LIGHT} onClick={onClose}>Bekor qiliş</button>
          <button type="submit" className={BTN_DARK} disabled={busy}>{busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />} Saqlaş</button>
        </div>
      </form>
    </ModalShell>
  )
}
