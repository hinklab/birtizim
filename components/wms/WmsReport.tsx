'use client'

// Ombor 5-bosqich (2026-12-22, Trello «Ombor 5»): «Hisobot» tabi — oy sarfi, tannarx, «necha kunga yetadi»,
// hisobdan chiqarilgani, yetkazib beruvchilar va narx o'zgarishi. Hisob-kitob serverda (lib/wms/reportCalc.ts).

import { useCallback, useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { MonthInput, monthTashkent } from '@/components/ui/month-input'
import { fmtQty, fmtSum, WRITEOFF_CAUSES } from '@/lib/wms/shared'
import type { WmsReport } from '@/lib/wms/reportCalc'
import { api, fmtDate } from '@/components/wms/ui'

const causeLabel = (c: string) => WRITEOFF_CAUSES.find((x) => x.value === c)?.label || c
const TH = 'px-4 py-2.5 font-semibold'
const HEAD = 'text-left text-xs font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-100'

function Tile({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'rose' | 'amber' }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={cn('mt-1 text-xl font-semibold tabular-nums tracking-tight', tone === 'rose' ? 'text-rose-700' : tone === 'amber' ? 'text-amber-700' : 'text-slate-900')}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-500 tabular-nums">{hint}</p>}
    </div>
  )
}
function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="mt-5">
      <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
      <div className="mt-2 rounded-xl border border-slate-200 bg-white overflow-x-auto">{children}</div>
    </section>
  )
}
const Empty = ({ children }: { children: React.ReactNode }) => <p className="p-5 text-sm text-slate-500">{children}</p>

export function ReportTab({ rev }: { rev: number }) {
  const [month, setMonth] = useState(monthTashkent)
  const [rep, setRep] = useState<WmsReport | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const load = useCallback(async () => {
    const r = await api<{ report: WmsReport }>(`/api/wms/report?month=${month}`)
    if (!r.ok) { setErr(r.error); return }
    setErr(null); setRep(r.data.report)
  }, [month])
  useEffect(() => { setRep(null); void load() }, [load, rev])

  const s = rep?.summary
  const maxCat = Math.max(1, ...(rep?.categories || []).map((c) => c.value))
  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-3">
        <MonthInput value={month} onChange={(m) => m && setMonth(m)} max={monthTashkent()} aria-label="Hisobot oyi"
          className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm" />
        <p className="text-xs text-slate-500">Qiymat — materialning örtaça kirim narxi bilan. Narxi yozilmagan material summaga qöşilmaydi.</p>
      </div>
      {err && <p role="alert" className="mt-3 rounded-lg bg-rose-50 text-rose-700 text-sm px-4 py-3">{err}</p>}
      {!rep && !err && <p className="mt-4 text-sm text-slate-400 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Hisoblanmoqda…</p>}
      {rep && s && (
        <>
          <div className="mt-4 grid gap-3 grid-cols-2 lg:grid-cols-4">
            <Tile label="Oy sarfi" value={fmtSum(s.consumed)} hint="işga berilgan material" />
            <Tile label="Xarid" value={fmtSum(s.purchases)} hint={s.purchases > s.purchasesPaid ? `tölangan ${fmtQty(s.purchasesPaid)} · qarzga ${fmtQty(s.purchases - s.purchasesPaid)}` : 'töliq tölangan'} />
            <Tile label="Hisobdan çiqarilgan" value={fmtSum(s.writtenOff)} tone={s.writtenOff > 0 ? 'rose' : undefined}
              hint={s.countDiff !== 0 ? `sanaş farqi ${s.countDiff > 0 ? '+' : '−'}${fmtQty(Math.abs(s.countDiff))} söm` : 'sanaşda farq yöq'} />
            <Tile label="Qoldiq qiymati (hozir)" value={fmtSum(s.stockValue)} hint={s.unpriced ? `${s.unpriced} ta material narxsiz` : undefined} tone={s.unpriced ? 'amber' : undefined} />
          </div>

          <Section title="Material sarfi va qoldiq" hint="«Yetadi» — oxirgi 30 kunning örtaça kunlik sarfi böyiça taxmin.">
            {!rep.items.length ? <Empty>Bu oyda sarf yöq.</Empty> : (
              <table className="w-full text-sm">
                <thead><tr className={HEAD}>
                  <th scope="col" className={TH}>Material</th>
                  <th scope="col" className={cn(TH, 'text-right')}>Sarf</th>
                  <th scope="col" className={cn(TH, 'text-right max-md:hidden')}>Hisobdan çiq.</th>
                  <th scope="col" className={cn(TH, 'text-right max-md:hidden')}>Summa</th>
                  <th scope="col" className={cn(TH, 'text-right')}>Qoldiq</th>
                  <th scope="col" className={cn(TH, 'text-right')}>Yetadi</th>
                </tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {rep.items.map((x) => (
                    <tr key={x.id}>
                      <td className="px-4 py-2.5"><span className="block font-medium text-slate-900">{x.name}</span>{x.category && <span className="block text-xs text-slate-500">{x.category}</span>}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">{x.used > 0 ? <>{fmtQty(x.used)} <span className="text-slate-500">{x.unit}</span></> : '—'}</td>
                      <td className={cn('px-4 py-2.5 text-right tabular-nums max-md:hidden', x.writtenOff > 0 ? 'text-rose-700' : 'text-slate-400')}>{x.writtenOff > 0 ? fmtQty(x.writtenOff) : '—'}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-slate-700 max-md:hidden">{x.priced ? (x.value > 0 ? fmtQty(x.value) : '—') : <span className="text-amber-700">narxsiz</span>}</td>
                      <td className={cn('px-4 py-2.5 text-right tabular-nums whitespace-nowrap', x.qty <= 0 ? 'text-rose-700 font-semibold' : 'text-slate-700')}>{fmtQty(x.qty)}</td>
                      <td className={cn('px-4 py-2.5 text-right tabular-nums whitespace-nowrap font-semibold', x.daysLeft == null ? 'text-slate-400 font-normal' : x.daysLeft <= 7 ? 'text-rose-700' : x.daysLeft <= 21 ? 'text-amber-700' : 'text-slate-900')}>
                        {x.daysLeft == null ? '—' : x.daysLeft > 365 ? '1 yildan köp' : `${x.daysLeft} kun`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Section>

          {rep.categories.length > 1 && (
            <Section title="Toifa böyiça sarf">
              <ul className="p-4 space-y-2.5">
                {rep.categories.map((c) => (
                  <li key={c.category} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 items-center text-sm">
                    <span className="text-slate-800 truncate">{c.category}</span>
                    <span className="tabular-nums font-medium text-slate-900">{fmtSum(c.value)}</span>
                    <span className="col-span-2 h-1.5 rounded-full bg-slate-100 overflow-hidden" aria-hidden="true">
                      <span className="block h-full rounded-full bg-[#373435]" style={{ width: `${Math.max(2, (c.value / maxCat) * 100)}%` }} />
                    </span>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <Section title="Buyurtma material tannarxi" hint="Şu oyda buyurtma raqami bilan çiqarilgan material (avtomatik sarf ham). «Ulush» — buyurtma narxining qança qismi materialga ketgani.">
            {!rep.orders.length ? <Empty>Bu oyda buyurtmaga boğlangan sarf yöq. Çiqimda buyurtma raqamini yozsangiz — şu yerda körinadi.</Empty> : (
              <table className="w-full text-sm">
                <thead><tr className={HEAD}>
                  <th scope="col" className={TH}>Buyurtma</th>
                  <th scope="col" className={cn(TH, 'text-right')}>Material</th>
                  <th scope="col" className={cn(TH, 'text-right max-md:hidden')}>Buyurtma narxi</th>
                  <th scope="col" className={cn(TH, 'text-right')}>Ulush</th>
                </tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {rep.orders.slice(0, 50).map((o) => (
                    <tr key={o.id}>
                      <td className="px-4 py-2.5"><span className="font-medium text-slate-900 tabular-nums">{o.order_number}</span>{o.title && <span className="block text-xs text-slate-500 truncate max-w-[calc(280*var(--px))]">{o.title}</span>}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-slate-900 whitespace-nowrap">{o.cost > 0 ? fmtQty(o.cost) : <span className="font-normal text-amber-700">narxsiz</span>}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-slate-600 max-md:hidden">{o.total_amount > 0 ? fmtQty(o.total_amount) : '—'}</td>
                      <td className={cn('px-4 py-2.5 text-right tabular-nums', o.share == null ? 'text-slate-400' : o.share >= 60 ? 'text-rose-700 font-semibold' : 'text-slate-700')}>{o.share == null ? '—' : `${fmtQty(o.share)}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Section>

          <div className="grid gap-x-4 lg:grid-cols-2">
            <Section title="Hisobdan çiqarilgan (sabab böyiça)">
              {!rep.writeoffs.length ? <Empty>Bu oyda hisobdan çiqariş yöq.</Empty> : (
                <table className="w-full text-sm"><tbody className="divide-y divide-slate-100">
                  {rep.writeoffs.map((w) => (
                    <tr key={w.cause}>
                      <td className="px-4 py-2.5 text-slate-900">{causeLabel(w.cause)}<span className="block text-xs text-slate-500 tabular-nums">{w.count} marta</span></td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-rose-700 whitespace-nowrap">{w.value > 0 ? fmtSum(w.value) : 'narxsiz'}</td>
                    </tr>
                  ))}
                </tbody></table>
              )}
            </Section>
            <Section title="Yetkazib beruvçilar (şu oy)">
              {!rep.suppliers.length ? <Empty>Bu oyda xarid yöq.</Empty> : (
                <table className="w-full text-sm"><tbody className="divide-y divide-slate-100">
                  {rep.suppliers.map((x) => (
                    <tr key={x.supplier}>
                      <td className="px-4 py-2.5 text-slate-900">{x.supplier}<span className="block text-xs text-slate-500 tabular-nums">{x.count} ta xarid{x.debt > 0 ? ` · qarz ${fmtQty(x.debt)}` : ''}</span></td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-slate-900 whitespace-nowrap">{fmtSum(x.total)}</td>
                    </tr>
                  ))}
                </tbody></table>
              )}
            </Section>
          </div>

          <Section title="Narx özgarişi" hint="Oxirgi kirim narxi oldingisiga nisbatan (bir birlik uçun).">
            {!rep.prices.length ? <Empty>Narxi özgargan material yöq.</Empty> : (
              <table className="w-full text-sm"><tbody className="divide-y divide-slate-100">
                {rep.prices.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2.5 text-slate-900">{p.name}<span className="block text-xs text-slate-500 tabular-nums">{fmtDate(p.last_on)}</span></td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-slate-600 whitespace-nowrap">{fmtQty(p.prev)} → <span className="font-semibold text-slate-900">{fmtQty(p.last)}</span> söm / {p.unit}</td>
                    <td className={cn('px-4 py-2.5 text-right tabular-nums font-semibold whitespace-nowrap', p.changePct > 0 ? 'text-rose-700' : 'text-emerald-700')}>{p.changePct > 0 ? '+' : '−'}{fmtQty(Math.abs(p.changePct))}%</td>
                  </tr>
                ))}
              </tbody></table>
            )}
          </Section>
        </>
      )}
    </div>
  )
}
