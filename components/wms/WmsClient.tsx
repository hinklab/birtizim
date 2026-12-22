'use client'

// Ombor (WMS) 1-bosqich (2026-12-22, Trello «Ombor 1»): materiallar ro'yxati qoldig'i bilan, kirim / chiqim oynasi,
// material kartasi (tarix, sanash, tahrir). Qoldiq qo'lda yozilmaydi — har harakat alohida yozuv (lib/wms).

import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, ClipboardCheck, Download, Loader2, Pencil, Plus, Search, ShoppingCart, Trash2, Undo2, Upload, Warehouse } from 'lucide-react'
import { cn } from '@/lib/utils'
import { SelectMenu } from '@/components/ui/select-menu'
import { DateInput } from '@/components/ui/date-input'
import { confirmDialog } from '@/components/ui/app-dialog'
import { hasFeature } from '@/lib/company/features'
import { fmtQty, fmtSum, freeQty, isLow, isWriteoff, MOVE_LABEL, moveLabel, packsText, parseNum, WMS_UNITS, WRITEOFF_CAUSES, type WmsItem, type WmsMove } from '@/lib/wms/shared'
import { api, BTN_DARK, BTN_LIGHT, Chip, fmtDate, INPUT, LABEL, ModalShell, todayIso } from '@/components/wms/ui'
import { PurchaseModal, PurchasesTab, SuppliersTab } from '@/components/wms/WmsPurchases'
import { NeedsTab } from '@/components/wms/WmsNeeds'
import { BuyTab, InventoryModal, JournalTab, needsBuying } from '@/components/wms/WmsControl'
import { ReportTab } from '@/components/wms/WmsReport'
import { exportStock, ImportModal, ReadyTab } from '@/components/wms/WmsExtras'
import { SPEC_KEY_OPTIONS } from '@/lib/wms/bookNeeds'

type MoveKind = 'in' | 'out'

export function WmsClient() {
  const [items, setItems] = useState<WmsItem[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<string | null>(null)
  const [lowOnly, setLowOnly] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const [moveKind, setMoveKind] = useState<MoveKind | null>(null)
  const [editing, setEditing] = useState<WmsItem | 'new' | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [seeding, setSeeding] = useState(false)
  const [tab, setTab] = useState<'stock' | 'needs' | 'buy' | 'purchases' | 'suppliers' | 'journal' | 'report' | 'ready'>('stock')
  const [importing, setImporting] = useState(false)
  // Xarid pulga tegadi — faqat Moliyaga kirishi bor xodimda (omborchida yo'q)
  const [canBuy, setCanBuy] = useState(false)
  const [counting, setCounting] = useState(false)
  const [buying, setBuying] = useState(false)
  // Xarid yoki yetkazib beruvçi özgarganda — ikkala röyxat qayta öqiladi
  const [purchaseRev, setPurchaseRev] = useState(0)

  const load = useCallback(async () => {
    const r = await api<{ items: WmsItem[]; canBuy?: boolean }>('/api/wms')
    if (!r.ok) { setErr(r.error); return }
    setErr(null)
    setItems(r.data.items)
    setCanBuy(Boolean(r.data.canBuy))
  }, [])
  useEffect(() => { void load() }, [load])

  const active = useMemo(() => (items || []).filter((i) => !i.archived), [items])
  const categories = useMemo(() => Array.from(new Set(active.map((i) => i.category).filter(Boolean))).sort((a, b) => a.localeCompare(b)), [active])
  const lowCount = useMemo(() => active.filter(isLow).length, [active])
  // Yetmaydi: faol buyurtmalarga band qilingani ombordagidan köp (yoki qoldiq minusda)
  const buyCount = useMemo(() => active.filter(needsBuying).length, [active])
  const shortCount = useMemo(() => active.filter((i) => freeQty(i) < 0).length, [active])
  const totalValue = useMemo(() => active.reduce((s, i) => s + (i.avg_price != null && i.qty > 0 ? i.qty * i.avg_price : 0), 0), [active])
  const archivedCount = (items || []).length - active.length

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (items || []).filter((i) => (showArchived ? i.archived : !i.archived)
      && (!category || i.category === category)
      && (!lowOnly || isLow(i))
      && (!q || i.name.toLowerCase().includes(q) || i.category.toLowerCase().includes(q)))
  }, [items, query, category, lowOnly, showArchived])

  const opened = openId ? (items || []).find((i) => i.id === openId) || null : null

  const seed = async () => {
    setSeeding(true)
    const r = await api<{ added: number }>('/api/wms/seed', { method: 'POST' })
    setSeeding(false)
    if (!r.ok) { setErr(r.error); return }
    await load()
  }

  return (
    <div className="px-4 sm:px-6 pt-5 pb-24">
      <header className="flex items-end justify-between gap-4 max-sm:flex-wrap">
        <div className="flex items-center gap-3.5">
          <span className="max-lg:hidden w-11 h-11 rounded-xl bg-[#373435] text-white flex items-center justify-center" aria-hidden="true">
            <Warehouse className="w-5 h-5" />
          </span>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Ombor</h1>
            <p className="mt-0.5 text-sm text-slate-500 tabular-nums">
              {items ? `${active.length} ta material` : 'Materiallar va qoldiq'}
              {shortCount > 0 && <span className="text-rose-700"> · {shortCount} tasi yetmaydi</span>}
              {lowCount > 0 && <span className="text-amber-700"> · {lowCount} tasi kam qoldi</span>}
              {totalValue > 0 && <span> · qoldiq qiymati {fmtSum(totalValue)}</span>}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 max-sm:w-full">
          <button type="button" className={cn(BTN_LIGHT, 'max-sm:flex-1')} disabled={!active.length} onClick={() => setMoveKind('out')}>
            <ArrowUpFromLine className="w-4 h-4" aria-hidden="true" /> Çiqim
          </button>
          <button type="button" className={cn(BTN_LIGHT, 'max-sm:flex-1')} disabled={!active.length} onClick={() => setMoveKind('in')}>
            <ArrowDownToLine className="w-4 h-4" aria-hidden="true" /> Kirim
          </button>
          {canBuy && (
            <button type="button" className={cn(BTN_DARK, 'max-sm:flex-1')} disabled={!active.length} onClick={() => setBuying(true)}>
              <ShoppingCart className="w-4 h-4" aria-hidden="true" /> Xarid
            </button>
          )}
        </div>
      </header>

      {err && (
        <p role="alert" className="mt-4 rounded-lg bg-rose-50 text-rose-700 text-sm px-4 py-3 flex items-center justify-between gap-3">
          <span>{err}</span>
          <button type="button" onClick={() => void load()} className="font-semibold underline underline-offset-2">Qayta uriniş</button>
        </p>
      )}

      <div role="tablist" aria-label="Ombor bölimlari" className="mt-4 flex gap-1 border-b border-slate-200 overflow-x-auto overflow-y-hidden">
        {([['stock', 'Qoldiq'], ['needs', 'Band'], ['buy', buyCount ? `Xarid kerak · ${buyCount}` : 'Xarid kerak'], ['purchases', 'Xaridlar'], ['suppliers', 'Yetkazib beruvçilar'], ['ready', 'Tayyor mahsulot'], ['journal', 'Jurnal'], ['report', 'Hisobot']] as const).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={cn('h-10 px-3 -mb-px text-sm font-medium border-b-2 transition-colors outline-none focus-visible:bg-slate-100 rounded-t-lg whitespace-nowrap tabular-nums',
              tab === k ? 'border-[#373435] text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800')}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'needs' && <NeedsTab items={active} rev={purchaseRev} onChanged={() => { setPurchaseRev((v) => v + 1); void load() }} />}
      {tab === 'buy' && <BuyTab items={active} />}
      {tab === 'journal' && <JournalTab rev={purchaseRev} />}
      {tab === 'report' && <ReportTab rev={purchaseRev} />}
      {tab === 'ready' && <ReadyTab />}
      {tab === 'purchases' && <PurchasesTab rev={purchaseRev} onChanged={() => { setPurchaseRev((v) => v + 1); void load() }} />}
      {tab === 'suppliers' && <SuppliersTab rev={purchaseRev} onChanged={() => setPurchaseRev((v) => v + 1)} />}

      {tab === 'stock' && (<>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <label className="relative flex-1 min-w-[calc(200*var(--px))] max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Material yoki toifa" aria-label="Qidiruv" className={cn(INPUT, 'pl-9')} />
        </label>
        <div className="flex flex-wrap items-center gap-1.5">
          <Chip on={!category} onClick={() => setCategory(null)}>Hammasi</Chip>
          {categories.map((c) => <Chip key={c} on={category === c} onClick={() => setCategory(category === c ? null : c)}>{c}</Chip>)}
          {lowCount > 0 && <Chip on={lowOnly} tone="amber" onClick={() => setLowOnly((v) => !v)}>Kam qolgan · {lowCount}</Chip>}
          {archivedCount > 0 && <Chip on={showArchived} onClick={() => setShowArchived((v) => !v)}>Arxiv · {archivedCount}</Chip>}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button type="button" className={cn(BTN_LIGHT, 'px-3')} disabled={!shown.length} onClick={() => exportStock(shown)} title="Röyxatni Excel’ga çiqariş" aria-label="Röyxatni Excel’ga çiqariş">
            <Download className="w-4 h-4" aria-hidden="true" /><span className="max-sm:hidden">Excel</span>
          </button>
          <button type="button" className={cn(BTN_LIGHT, 'px-3')} onClick={() => setImporting(true)} title="Excel’dan yuklaş" aria-label="Excel’dan yuklaş">
            <Upload className="w-4 h-4" aria-hidden="true" /><span className="max-sm:hidden">Yuklaş</span>
          </button>
          <button type="button" className={BTN_LIGHT} disabled={!active.length} onClick={() => setCounting(true)}>
            <ClipboardCheck className="w-4 h-4" aria-hidden="true" /> Inventarizatsiya
          </button>
          <button type="button" className={BTN_LIGHT} onClick={() => setEditing('new')}>
            <Plus className="w-4 h-4" aria-hidden="true" /> Material qöşiş
          </button>
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-slate-200 bg-white overflow-x-auto">
        {!items && !err && <p className="p-5 text-sm text-slate-400 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Yuklanmoqda…</p>}
        {items && !items.length && (
          <div className="p-8 text-center">
            <p className="text-base font-semibold text-slate-900">Omborda hali material yöq</p>
            <p className="mt-1 text-sm text-slate-500">Avval materiallarni qöşing, keyin sanab «Kirim» bilan boşlanğiç qoldiqni kiriting.</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button type="button" className={BTN_DARK} onClick={() => setEditing('new')}><Plus className="w-4 h-4" aria-hidden="true" /> Material qöşiş</button>
              <button type="button" className={BTN_LIGHT} onClick={() => setImporting(true)}><Upload className="w-4 h-4" aria-hidden="true" /> Excel’dan yuklaş</button>
              {hasFeature('mes_books') && (
                <button type="button" className={BTN_LIGHT} disabled={seeding} onClick={() => void seed()}>
                  {seeding && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />} Buyurtma formasidagi qoğozlarni qöşiş
                </button>
              )}
            </div>
          </div>
        )}
        {items && items.length > 0 && !shown.length && <p className="p-5 text-sm text-slate-500">Hech narsa topilmadi.</p>}
        {shown.length > 0 && (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                <th scope="col" className="px-4 py-2.5 font-semibold">Material</th>
                <th scope="col" className="px-4 py-2.5 font-semibold text-right">Qoldiq</th>
                <th scope="col" className="px-4 py-2.5 font-semibold text-right max-md:hidden">Eng kam</th>
                <th scope="col" className="px-4 py-2.5 font-semibold text-right max-lg:hidden">Örtaça narx</th>
                <th scope="col" className="px-4 py-2.5 font-semibold text-right max-lg:hidden">Qiymati</th>
                <th scope="col" className="px-4 py-2.5 font-semibold text-right max-md:hidden">Oxirgi harakat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shown.map((i) => {
                const low = isLow(i)
                const packs = packsText(i)
                return (
                  <tr key={i.id} tabIndex={0} role="button" aria-label={`${i.name} — kartani oçiş`}
                    onClick={() => setOpenId(i.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpenId(i.id) } }}
                    className="cursor-pointer hover:bg-slate-50 outline-none focus-visible:bg-slate-50">
                    <td className="px-4 py-3">
                      <span className="block font-medium text-slate-900">{i.name}</span>
                      {i.category && <span className="block text-xs text-slate-500">{i.category}</span>}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                      <span className={cn('inline-flex items-center gap-1.5 font-semibold', i.qty <= 0 ? 'text-rose-700' : low ? 'text-amber-700' : 'text-slate-900')}>
                        {(low || i.qty <= 0) && <AlertTriangle className="w-3.5 h-3.5" aria-label={i.qty < 0 ? 'Minus qoldiq — sanab tuzatiş kerak' : i.qty === 0 ? 'Tugagan' : 'Kam qoldi'} />}
                        {fmtQty(i.qty)} <span className="font-normal text-slate-500">{i.unit}</span>
                      </span>
                      {packs && <span className="block text-xs text-slate-500">{packs}</span>}
                      {i.reserved > 0 && (
                        <span className={cn('block text-xs', freeQty(i) < 0 ? 'text-rose-700 font-medium' : 'text-slate-500')}>
                          band {fmtQty(i.reserved)} · {freeQty(i) < 0 ? `yetmaydi ${fmtQty(-freeQty(i))}` : `böş ${fmtQty(freeQty(i))}`}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-600 max-md:hidden">{i.min_qty > 0 ? fmtQty(i.min_qty) : '—'}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-600 max-lg:hidden">{i.avg_price != null ? fmtQty(Math.round(i.avg_price * 100) / 100) : '—'}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-600 max-lg:hidden">{i.avg_price != null && i.qty > 0 ? fmtSum(i.qty * i.avg_price) : '—'}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-500 max-md:hidden">{i.last_move_at ? fmtDate(i.last_move_at) : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      </>)}

      {counting && <InventoryModal items={shown.length ? shown.filter((i) => !i.archived) : active} onClose={() => setCounting(false)} onSaved={() => { setCounting(false); setPurchaseRev((v) => v + 1); void load() }} />}
      {importing && <ImportModal onClose={() => setImporting(false)} onSaved={() => { setImporting(false); setPurchaseRev((v) => v + 1); void load() }} />}
      {buying && (
        <PurchaseModal items={active} onClose={() => setBuying(false)}
          onSaved={() => { setBuying(false); setPurchaseRev((v) => v + 1); setTab('purchases'); void load() }} />
      )}
      {moveKind && (
        <MoveModal kind={moveKind} items={active} onClose={() => setMoveKind(null)} onSaved={() => { setMoveKind(null); setPurchaseRev((v) => v + 1); void load() }} />
      )}
      {editing && (
        <ItemModal item={editing === 'new' ? null : editing} categories={categories} onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); void load() }} />
      )}
      {opened && !editing && (
        <ItemCard item={opened} onClose={() => setOpenId(null)} onChanged={load} onEdit={() => setEditing(opened)} />
      )}
    </div>
  )
}

// ── Kirim / chiqim: bir nechta material birdan
type Line = { key: number; item_id: string; qty: string; price: string; byPack: boolean }
let lineSeq = 0
const newLine = (): Line => ({ key: ++lineSeq, item_id: '', qty: '', price: '', byPack: false })

function MoveModal({ kind, items, onClose, onSaved }: { kind: MoveKind; items: WmsItem[]; onClose: () => void; onSaved: () => void }) {
  const [lines, setLines] = useState<Line[]>(() => [newLine()])
  const [date, setDate] = useState(todayIso)
  const [reason, setReason] = useState('')
  const [orderNumber, setOrderNumber] = useState('')
  // Çiqim ikki xil: işga berildi (oddiy) yoki hisobdan çiqariş (buzilgan, brak, yöqolgan — sabab majburiy)
  const [writeoff, setWriteoff] = useState(false)
  const [cause, setCause] = useState<string>('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])
  // Tez kiritiş: oxirgi işlatilgan materiallar röyxat tepasida
  const recent = useMemo(() => [...items].sort((a, b) => (b.last_move_at || '').localeCompare(a.last_move_at || '') || a.name.localeCompare(b.name)), [items])
  const patch = (key: number, p: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)))

  const save = async () => {
    if (writeoff && !cause) { setErr('Hisobdan çiqariş sababini tanlang'); return }
    const out: { item_id: string; qty: number; unit_price?: number }[] = []
    for (const l of lines) {
      if (!l.item_id && !l.qty) continue
      const item = byId.get(l.item_id)
      if (!item) { setErr('Material tanlang'); return }
      const n = parseNum(l.qty)
      if (n == null || n <= 0) { setErr(`«${item.name}»: miqdorni kiriting`); return }
      const mult = l.byPack && item.pack_size ? item.pack_size : 1
      const price = kind === 'in' && l.price ? parseNum(l.price) : null
      if (kind === 'in' && l.price && (price == null || price < 0)) { setErr(`«${item.name}»: narx notöğri`); return }
      // Narx öram uçun kiritilgan bölsa — bir birlik narxiga ötkaziladi
      out.push({ item_id: l.item_id, qty: n * mult, ...(price != null ? { unit_price: Math.round((price / mult) * 100) / 100 } : {}) })
    }
    if (!out.length) { setErr('Kamida bitta material kiriting'); return }
    setBusy(true); setErr(null)
    const r = await api('/api/wms/moves', { method: 'POST', body: JSON.stringify({ kind: writeoff ? 'writeoff' : kind, cause, lines: out, reason, happened_on: date, order_number: orderNumber }) })
    setBusy(false)
    if (!r.ok) { setErr(r.error); return }
    onSaved()
  }

  return (
    <ModalShell title={kind === 'in' ? 'Kirim' : 'Çiqim'} onClose={onClose} wide>
      <div className="px-5 py-4 space-y-3 max-h-[70vh] overflow-y-auto">
        {kind === 'out' && (
          <div className="grid gap-3 sm:grid-cols-2 items-end">
            <div>
              <span className={LABEL}>Çiqim turi</span>
              <div className="flex h-10 rounded-lg ring-1 ring-slate-200 overflow-hidden text-sm">
                {[false, true].map((w) => (
                  <button key={String(w)} type="button" aria-pressed={writeoff === w} onClick={() => setWriteoff(w)}
                    className={cn('flex-1 px-2 font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-400', writeoff === w ? 'bg-[#373435] text-white' : 'bg-white text-slate-700 hover:bg-slate-50')}>
                    {w ? 'Hisobdan çiqariş' : 'Işga berildi'}
                  </button>
                ))}
              </div>
            </div>
            {writeoff && (
              <div>
                <span className={LABEL}>Sababi</span>
                <SelectMenu ariaLabel="Hisobdan çiqariş sababi" value={cause} onChange={setCause} className="w-full"
                  options={[...(cause ? [] : [{ value: '', label: 'Tanlang…' }]), ...WRITEOFF_CAUSES.map((c) => ({ value: c.value as string, label: c.label }))]} />
              </div>
            )}
          </div>
        )}
        {lines.map((l, idx) => {
          const item = byId.get(l.item_id)
          const used = new Set(lines.filter((x) => x.key !== l.key).map((x) => x.item_id))
          const unitLabel = item ? (l.byPack && item.pack_size ? item.pack_name || 'öram' : item.unit) : ''
          return (
            <div key={l.key} className="rounded-xl border border-slate-200 p-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] items-end">
              <div>
                <span className={LABEL}>Material {lines.length > 1 ? idx + 1 : ''}</span>
                <SelectMenu ariaLabel="Material" value={l.item_id} onChange={(v) => patch(l.key, { item_id: v, byPack: Boolean(byId.get(v)?.pack_size) })}
                  options={[{ value: '', label: 'Tanlang…' }, ...recent.filter((i) => !used.has(i.id)).map((i) => ({ value: i.id, label: `${i.name} — ${fmtQty(i.qty)} ${i.unit}` }))]}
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
                {kind === 'in' && (
                  <label>
                    <span className={LABEL}>Narxi, söm{unitLabel ? ` / ${unitLabel}` : ''}</span>
                    <input inputMode="decimal" value={l.price} onChange={(e) => patch(l.key, { price: e.target.value })} className={cn(INPUT, 'tabular-nums')} placeholder="ixtiyoriy" />
                  </label>
                )}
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
              {item && l.byPack && item.pack_size && parseNum(l.qty) ? (
                <p className="sm:col-span-2 text-xs text-slate-500 tabular-nums">= {fmtQty((parseNum(l.qty) || 0) * item.pack_size)} {item.unit}</p>
              ) : null}
            </div>
          )
        })}
        {lines.length < items.length && (
          <button type="button" onClick={() => setLines((ls) => [...ls, newLine()])} className="text-sm font-medium text-slate-700 hover:text-slate-900 inline-flex items-center gap-1.5 outline-none focus-visible:underline">
            <Plus className="w-4 h-4" aria-hidden="true" /> Yana material
          </button>
        )}
        <div className="grid gap-3 sm:grid-cols-2 pt-1">
          <div>
            <span className={LABEL}>Sana</span>
            <DateInput value={date} onChange={setDate} max={todayIso()} aria-label="Sana" className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm" />
          </div>
          {kind === 'out' && (
            <label>
              <span className={LABEL}>Buyurtma raqami (ixtiyoriy)</span>
              <input value={orderNumber} onChange={(e) => setOrderNumber(e.target.value)} className={INPUT} placeholder="ORD-123" />
            </label>
          )}
          <label className={kind === 'in' ? '' : 'sm:col-span-2'}>
            <span className={LABEL}>Izoh {kind === 'in' ? '(kimdan olindi)' : '(nimaga ketdi)'}</span>
            <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} className={INPUT} />
          </label>
        </div>
        {err && <p role="alert" className="rounded-lg bg-rose-50 text-rose-700 text-sm px-3 py-2">{err}</p>}
      </div>
      <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-100">
        <button type="button" className={BTN_LIGHT} onClick={onClose}>Bekor qiliş</button>
        <button type="button" className={BTN_DARK} disabled={busy} onClick={() => void save()}>
          {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />} {kind === 'in' ? 'Kirimni saqlaş' : writeoff ? 'Hisobdan çiqariş' : 'Çiqimni saqlaş'}
        </button>
      </div>
    </ModalShell>
  )
}

// ── Material qo'shish / tahrirlash
function ItemModal({ item, categories, onClose, onSaved }: { item: WmsItem | null; categories: string[]; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(item?.name || '')
  const [category, setCategory] = useState(item?.category || '')
  const [unit, setUnit] = useState(item?.unit || 'list')
  const [packName, setPackName] = useState(item?.pack_name || 'paçka')
  const [packSize, setPackSize] = useState(item?.pack_size ? String(item.pack_size) : '')
  const [minQty, setMinQty] = useState(item?.min_qty ? String(item.min_qty) : '')
  const [note, setNote] = useState(item?.note || '')
  const [specKey, setSpecKey] = useState(item?.spec_key || '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const save = async () => {
    setBusy(true); setErr(null)
    const body = JSON.stringify({ name, category, unit, pack_name: packName, pack_size: packSize, min_qty: minQty, note, spec_key: specKey || null })
    const r = item ? await api(`/api/wms/items/${item.id}`, { method: 'PATCH', body }) : await api('/api/wms/items', { method: 'POST', body })
    setBusy(false)
    if (!r.ok) { setErr(r.error); return }
    onSaved()
  }

  return (
    <ModalShell title={item ? 'Materialni tahrirlaş' : 'Yangi material'} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void save() }}>
        <div className="px-5 py-4 grid gap-3 sm:grid-cols-2">
          <label className="sm:col-span-2">
            <span className={LABEL}>Nomi</span>
            <input autoFocus required value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className={INPUT} placeholder="Ilm A4 80 gr" />
          </label>
          <label>
            <span className={LABEL}>Toifa</span>
            <input value={category} onChange={(e) => setCategory(e.target.value)} maxLength={60} list="wms-categories" className={INPUT} placeholder="Qoğoz" />
            <datalist id="wms-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
          </label>
          <div>
            <span className={LABEL}>Hisob birligi</span>
            <SelectMenu ariaLabel="Hisob birligi" value={unit} onChange={setUnit} options={WMS_UNITS.map((u) => ({ value: u as string, label: u }))} className="w-full" />
          </div>
          <label>
            <span className={LABEL}>Öram nomi</span>
            <input value={packName} onChange={(e) => setPackName(e.target.value)} maxLength={30} className={INPUT} placeholder="paçka" />
          </label>
          <label>
            <span className={LABEL}>Bitta öramda, {unit}</span>
            <input inputMode="decimal" value={packSize} onChange={(e) => setPackSize(e.target.value)} className={cn(INPUT, 'tabular-nums')} placeholder="500 (ixtiyoriy)" />
          </label>
          <label className="sm:col-span-2">
            <span className={LABEL}>Eng kam qoldiq, {unit}</span>
            <input inputMode="decimal" value={minQty} onChange={(e) => setMinQty(e.target.value)} className={cn(INPUT, 'tabular-nums')} placeholder="Şundan kam qolsa ogohlantiradi" />
          </label>
          {hasFeature('mes_books') && (
            <div className="sm:col-span-2">
              <span className={LABEL}>Buyurtma formasidagi qoğoz (avtomatik sarf uçun)</span>
              <SelectMenu ariaLabel="Buyurtma formasidagi qoğoz" value={specKey} onChange={setSpecKey} className="w-full"
                options={[{ value: '', label: 'Boğlanmagan' }, ...SPEC_KEY_OPTIONS]} />
              <p className="mt-1 text-xs text-slate-500">Boğlansa: şu qoğozli buyurtma bosilganda («Bajarildi») sarf ombordan özi çiqadi.</p>
            </div>
          )}
          <label className="sm:col-span-2">
            <span className={LABEL}>Izoh</span>
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} className={INPUT} />
          </label>
          {err && <p role="alert" className="sm:col-span-2 rounded-lg bg-rose-50 text-rose-700 text-sm px-3 py-2">{err}</p>}
        </div>
        <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-100">
          <button type="button" className={BTN_LIGHT} onClick={onClose}>Bekor qiliş</button>
          <button type="submit" className={BTN_DARK} disabled={busy}>{busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />} Saqlaş</button>
        </div>
      </form>
    </ModalShell>
  )
}

// ── Material kartasi: qoldiq, sanash, tarix
function ItemCard({ item, onClose, onChanged, onEdit }: { item: WmsItem; onClose: () => void; onChanged: () => Promise<void>; onEdit: () => void }) {
  const [moves, setMoves] = useState<WmsMove[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [counting, setCounting] = useState(false)
  const [counted, setCounted] = useState('')
  const [countReason, setCountReason] = useState('Sanaş')
  const [busy, setBusy] = useState(false)

  const loadMoves = useCallback(async () => {
    const r = await api<{ moves: WmsMove[] }>(`/api/wms/items/${item.id}/moves`)
    if (!r.ok) { setErr(r.error); return }
    setMoves(r.data.moves)
  }, [item.id])
  useEffect(() => { void loadMoves() }, [loadMoves])
  const refresh = async () => { await Promise.all([loadMoves(), onChanged()]) }

  const saveCount = async () => {
    const n = parseNum(counted)
    if (n == null || n < 0) { setErr('Sanalgan sonni kiriting'); return }
    setBusy(true); setErr(null)
    const r = await api('/api/wms/moves', { method: 'POST', body: JSON.stringify({ kind: 'count', lines: [{ item_id: item.id, qty: n }], reason: countReason }) })
    setBusy(false)
    if (!r.ok) { setErr(r.error); return }
    setCounting(false); setCounted('')
    await refresh()
  }
  const reverse = async (m: WmsMove) => {
    const ok = await confirmDialog({ title: 'Yozuvni bekor qilasizmi?', message: `${MOVE_LABEL[m.kind]} ${fmtQty(Math.abs(m.qty))} ${item.unit} (${fmtDate(m.happened_on)}). Yozuv tarixda qoladi, qoldiq esa qaytadi.`, confirmLabel: 'Bekor qiliş', tone: 'warning' })
    if (!ok) return
    const r = await api(`/api/wms/moves/${m.id}/reverse`, { method: 'POST' })
    if (!r.ok) { setErr(r.error); return }
    setErr(null)
    await refresh()
  }
  const archive = async () => {
    if (!item.archived) {
      const ok = await confirmDialog({ title: 'Arxivga ötkazasizmi?', message: `«${item.name}» röyxatda körinmaydi. Tarixi saqlanadi, keyin qaytarsa böladi.`, confirmLabel: 'Arxivga', tone: 'warning' })
      if (!ok) return
    }
    const r = await api(`/api/wms/items/${item.id}`, { method: 'PATCH', body: JSON.stringify({ archived: !item.archived }) })
    if (!r.ok) { setErr(r.error); return }
    await onChanged()
    if (!item.archived) onClose()
  }

  const low = isLow(item)
  const packs = packsText(item)
  const diff = parseNum(counted) != null ? (parseNum(counted) as number) - item.qty : null

  return (
    <ModalShell title={item.name} onClose={onClose} wide>
      <div className="px-5 py-4 max-h-[75vh] overflow-y-auto">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs text-slate-500">{item.category || 'Toifasiz'}{item.archived ? ' · arxivda' : ''}</p>
            <p className={cn('mt-1 text-3xl font-semibold tabular-nums tracking-tight', item.qty <= 0 ? 'text-rose-700' : low ? 'text-amber-700' : 'text-slate-900')}>
              {fmtQty(item.qty)} <span className="text-base font-normal text-slate-500">{item.unit}</span>
            </p>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              {[packs, item.reserved > 0 ? `band ${fmtQty(item.reserved)} · ${freeQty(item) < 0 ? `yetmaydi ${fmtQty(-freeQty(item))}` : `böş ${fmtQty(freeQty(item))}`}` : '', item.min_qty > 0 ? `eng kam ${fmtQty(item.min_qty)} ${item.unit}` : '', item.avg_price != null ? `örtaça narx ${fmtQty(Math.round(item.avg_price * 100) / 100)} söm` : ''].filter(Boolean).join(' · ')}
            </p>
            {item.note && <p className="mt-1 text-sm text-slate-600">{item.note}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {!item.archived && <button type="button" className={BTN_LIGHT} onClick={() => { setCounting((v) => !v); setCounted(''); setErr(null) }}>Sanaş</button>}
            <button type="button" className={BTN_LIGHT} onClick={onEdit}><Pencil className="w-4 h-4" aria-hidden="true" /> Tahrirlaş</button>
            <button type="button" className={BTN_LIGHT} onClick={() => void archive()}>{item.archived ? 'Arxivdan qaytariş' : 'Arxivga'}</button>
          </div>
        </div>

        {counting && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto] items-end">
            <label>
              <span className={LABEL}>Haqiqatda bor, {item.unit}</span>
              <input autoFocus inputMode="decimal" value={counted} onChange={(e) => setCounted(e.target.value)} className={cn(INPUT, 'tabular-nums')} />
            </label>
            <label>
              <span className={LABEL}>Sabab</span>
              <input value={countReason} onChange={(e) => setCountReason(e.target.value)} maxLength={300} className={INPUT} />
            </label>
            <button type="button" className={BTN_DARK} disabled={busy} onClick={() => void saveCount()}>{busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />} Saqlaş</button>
            {diff != null && (
              <p className="sm:col-span-3 text-xs tabular-nums text-slate-600">
                {diff === 0 ? 'Farq yöq — hech narsa yozilmaydi.' : `Farq: ${diff > 0 ? '+' : '−'}${fmtQty(Math.abs(diff))} ${item.unit} — «Tuzatiş» bölib yoziladi.`}
              </p>
            )}
          </div>
        )}

        {err && <p role="alert" className="mt-3 rounded-lg bg-rose-50 text-rose-700 text-sm px-3 py-2">{err}</p>}

        <h3 className="mt-5 mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Harakatlar tarixi</h3>
        {!moves && !err && <p className="text-sm text-slate-400 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Yuklanmoqda…</p>}
        {moves && !moves.length && <p className="text-sm text-slate-500">Hali harakat yöq.</p>}
        {moves && moves.length > 0 && (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {moves.map((m) => (
              <li key={m.id} className={cn('flex items-center gap-3 px-3 py-2.5 text-sm', (m.reversed || m.reverses) && 'opacity-60')}>
                <span className={cn('w-[calc(96*var(--px))] shrink-0 text-xs font-semibold', m.kind === 'in' ? 'text-emerald-700' : isWriteoff(m) ? 'text-rose-700' : m.kind === 'out' ? 'text-slate-700' : 'text-amber-700')}>{moveLabel(m)}</span>
                <span className="min-w-0 flex-1">
                  <span className={cn('font-semibold tabular-nums', m.reversed && 'line-through')}>{m.qty > 0 ? '+' : '−'}{fmtQty(Math.abs(m.qty))} {item.unit}</span>
                  {m.unit_price != null && <span className="text-slate-500 tabular-nums"> · {fmtQty(m.unit_price)} söm</span>}
                  <span className="block text-xs text-slate-500 truncate">
                    {[fmtDate(m.happened_on), m.employee_name, m.order_number, m.reason, m.reversed ? 'bekor qilingan' : ''].filter(Boolean).join(' · ')}
                  </span>
                </span>
                {!m.reversed && !m.reverses && !item.archived && (
                  <button type="button" onClick={() => void reverse(m)} title="Yozuvni bekor qiliş" aria-label="Yozuvni bekor qiliş"
                    className="h-9 w-9 shrink-0 rounded-lg inline-flex items-center justify-center text-slate-500 hover:bg-slate-100 outline-none focus-visible:ring-2 focus-visible:ring-slate-400">
                    <Undo2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </ModalShell>
  )
}
