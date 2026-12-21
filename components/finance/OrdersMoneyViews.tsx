'use client'

// Moliya → "Qarzlar" va "Kunlik savdo" bo'limlari. Ikkalasi ham bekor qilinmagan buyurtmalardan hisoblanadi
// (finance/page.tsx bitta so'rov bilan beradi, realtime bilan yangilanadi):
//  • Qarzlar — qarzdor mijozlar (eng katta qarz tepada), har birining qarzli buyurtmalari va "To'lov qabul qilish";
//  • Kunlik savdo — tanlangan oyning har bir kuni alohida karta: o'sha kuni qabul qilingan buyurtmalar va jami.

import { useMemo, useState } from 'react'
import { ChevronDown, Clock, HandCoins, Package, Phone, Search, ShoppingBag, UserRound } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatCurrency, formatNumber } from '@/lib/utils/format'

export type MoneyOrder = {
  id: string
  order_number: string | null
  telegram_card_no: string | null
  order_name: string | null
  quantity: number | null
  total_amount: number | null
  remaining_amount: number | null
  remaining_paid: boolean | null
  created_at: string
  client_id: string | null
  client: { id: string; client_code: string | null; first_name: string | null; last_name: string | null; company_name: string | null; phone_primary: string | null } | null
  /** Kitob: soni va menejer kiritgan 1 dona narxi */
  order_items?: { quantity: number | null; unit_price: number | null }[] | null
}

const money = (n: number) => formatCurrency(n)
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr']
const WEEKDAYS = ['Yakşanba', 'Duşanba', 'Seşanba', 'Çorşanba', 'Payşanba', 'Juma', 'Şanba']

/** Bazadagi vaqt (UTC, ko'pincha zonasiz) → Toshkent kuni "YYYY-MM-DD" */
function tashkentDay(ts?: string | null): string {
  if (!ts) return ''
  const iso = /Z$|[+-]\d\d:?\d\d$/.test(ts) ? ts : `${ts}Z`
  const t = new Date(iso).getTime()
  return Number.isFinite(t) ? new Date(t + 5 * 3600 * 1000).toISOString().slice(0, 10) : ''
}
const daysSince = (ts: string) => Math.max(0, Math.floor((Date.now() - new Date(/Z$|[+-]\d\d:?\d\d$/.test(ts) ? ts : `${ts}Z`).getTime()) / 86_400_000))
/** Qarz oyi "YYYY-MM" (Toshkent vaqti bo'yicha buyurtma sanasi; qoldiq — uning sanasi) */
const monthOf = (o: MoneyOrder) => tashkentDay(o.created_at).slice(0, 7)
const monthLabel = (key: string) => { const [y, m] = key.split('-'); const n = MONTHS[Number(m) - 1] || key; return `${n[0].toUpperCase()}${n.slice(1)} ${y}` }
const orderLabel = (o: MoneyOrder) => o.telegram_card_no || o.order_number || 'Buyurtma'
const total = (o: MoneyOrder) => Math.max(0, Number(o.total_amount) || 0)
/** Kitob soni va 1 dona narxi: menejer kiritgan narx (order_items), bo'lmasa — umumiy summa ÷ soni */
function unitOf(o: MoneyOrder): { qty: number; unit: number } | null {
  const item = (o.order_items || []).find((i) => Number(i.quantity) > 0)
  const qty = Number(item?.quantity) || Number(o.quantity) || 0
  if (!qty) return null
  const unit = Number(item?.unit_price) > 0 ? Number(item!.unit_price) : total(o) / qty
  return { qty, unit }
}
const num = (n: number) => formatNumber(n)
/** Qolgan qarz: to'liq to'langan bo'lsa 0 */
const debtOf = (o: MoneyOrder) => (o.remaining_paid ? 0 : Math.max(0, Number(o.remaining_amount ?? o.total_amount) || 0))
const clientName = (c: MoneyOrder['client']) =>
  c ? (c.company_name || `${c.first_name || ''} ${c.last_name || ''}`.trim() || c.client_code || 'Mijoz') : 'Mijozsiz buyurtmalar'
const clientCode = (c: MoneyOrder['client']) => {
  const code = c?.client_code || ''
  return code ? (code.startsWith('#') ? code : `#${code}`) : ''
}
const initials = (name: string) => name.replace(/^#/, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '—'

const CARD = 'rounded-xl border border-slate-200 bg-white'

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'rose' | 'slate' | 'blue' }) {
  return (
    <div className={cn(CARD, 'p-5')}>
      <p className="flex items-center gap-2 text-sm text-slate-500">
        <span className={cn('w-2 h-2 rounded-full', tone === 'rose' ? 'bg-rose-500' : tone === 'blue' ? 'bg-blue-500' : 'bg-slate-400')} aria-hidden="true" />
        {label}
      </p>
      <p className={cn('mt-2 text-2xl font-semibold tracking-tight tabular-nums', tone === 'rose' ? 'text-rose-600' : 'text-slate-900')}>{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500 tabular-nums">{hint}</p>}
    </div>
  )
}

/* ── Qarzlar ─────────────────────────────────────────────────────────────────────────────── */

export function DebtsView({ orders, onPay }: {
  orders: MoneyOrder[]
  /** "To'lov qabul qilish" — kirim oynasi shu mijoz bilan ochiladi */
  onPay: (clientId: string, clientCode: string) => void
}) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<Set<string>>(new Set())
  // Oylar: joriy oy doim ochiq; avvalgi oylar yopiq — bosilsa ochiladi (Kunlik savdo kabi)
  const [openMonths, setOpenMonths] = useState<Set<string>>(new Set())
  const thisMonth = tashkentDay(new Date().toISOString()).slice(0, 7)

  // Qarz oyi — buyurtma sanasi (qoldiq — o'z sanasi). Har oy ichida mijozlar alohida qatorda.
  const months = useMemo(() => {
    type Row = { key: string; client: MoneyOrder['client']; clientId: string | null; orders: MoneyOrder[]; debt: number; oldest: string }
    const map = new Map<string, Map<string, Row>>()
    for (const o of orders) {
      const d = debtOf(o)
      if (d <= 0) continue
      const mk = monthOf(o)
      if (!map.has(mk)) map.set(mk, new Map())
      const rows = map.get(mk)!
      const key = o.client_id || 'none'
      const row = rows.get(key) || { key, client: o.client, clientId: o.client_id, orders: [], debt: 0, oldest: o.created_at }
      row.orders.push(o)
      row.debt += d
      if (o.created_at < row.oldest) row.oldest = o.created_at
      rows.set(key, row)
    }
    return Array.from(map.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([key, rows]) => {
        const debtors = Array.from(rows.values())
          .map((r) => ({ ...r, orders: r.orders.sort((a, b) => a.created_at.localeCompare(b.created_at)) }))
          .sort((a, b) => b.debt - a.debt)
        return { key, debtors, debt: debtors.reduce((s, r) => s + r.debt, 0), count: debtors.reduce((s, r) => s + r.orders.length, 0) }
      })
  }, [orders])

  const q = query.trim().toLowerCase().replace(/^#/, '')
  const match = (r: { client: MoneyOrder['client'] }) =>
    `${clientName(r.client)} ${clientCode(r.client)} ${r.client?.phone_primary || ''}`.toLowerCase().replace(/#/g, '').includes(q)
  const shownMonths = q
    ? months.map((m) => ({ ...m, debtors: m.debtors.filter(match) })).filter((m) => m.debtors.length)
    : months

  const totalDebt = months.reduce((s, m) => s + m.debt, 0)
  const debtOrders = months.reduce((s, m) => s + m.count, 0)
  const clientIds = new Set(months.flatMap((m) => m.debtors.filter((r) => r.clientId).map((r) => r.clientId!)))
  const hasNoClient = months.some((m) => m.debtors.some((r) => !r.clientId))
  const toggle = (k: string) => setOpen((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n })
  const toggleMonth = (k: string) => setOpenMonths((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n })

  const renderDebtor = (mk: string, r: (typeof months)[number]['debtors'][number]) => {
    const rowKey = `${mk}:${r.key}`
    const name = clientName(r.client)
    const code = clientCode(r.client)
    const isOpen = open.has(rowKey)
    const age = daysSince(r.oldest)
    return (
      <li key={rowKey}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
          <button
            type="button"
            onClick={() => toggle(rowKey)}
            aria-expanded={isOpen}
            aria-controls={`debt-${rowKey}`}
            className="min-w-0 flex-1 flex items-center gap-3 text-left outline-none"
          >
            <span className={cn('w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-sm font-semibold',
              r.clientId ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-500')} aria-hidden="true">
              {r.clientId ? initials(name) : <UserRound className="w-4 h-4" />}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-slate-900 truncate">{name}</span>
              <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500">
                {code && <span className="tabular-nums">{code}</span>}
                {r.client?.phone_primary && <span className="inline-flex items-center gap-1 tabular-nums"><Phone className="w-3 h-3" aria-hidden="true" />{r.client.phone_primary}</span>}
                <span>{r.orders.length} ta buyurtma</span>
                <span className={cn('inline-flex items-center gap-1', age >= 30 ? 'text-rose-600' : age >= 14 ? 'text-amber-700' : '')}>
                  <Clock className="w-3 h-3" aria-hidden="true" />eng eskisi {age} kun
                </span>
              </span>
            </span>
            <ChevronDown className={cn('w-4 h-4 shrink-0 text-slate-400 transition-transform', isOpen && 'rotate-180')} aria-hidden="true" />
          </button>
          <div className="flex items-center gap-3 ml-auto">
            <span className="text-right">
              <span className="block text-base font-semibold text-rose-600 tabular-nums">{money(r.debt)}</span>
              <span className="block text-xs text-slate-500">qarz</span>
            </span>
            {r.clientId && (
              <button
                type="button"
                onClick={() => onPay(r.clientId!, code)}
                className="h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                <HandCoins className="w-4 h-4" aria-hidden="true" /> Tölov qabul qiliş
              </button>
            )}
          </div>
        </div>
        {isOpen && (
          <div id={`debt-${rowKey}`} className="px-5 pb-4">
            <div className="rounded-lg border border-slate-200 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs font-medium text-slate-500">
                  <tr>
                    <th scope="col" className="text-left font-medium px-3 py-2">Buyurtma</th>
                    <th scope="col" className="text-left font-medium px-3 py-2">Sana</th>
                    <th scope="col" className="text-right font-medium px-3 py-2">Tölangan</th>
                    <th scope="col" className="text-right font-medium px-3 py-2">Soni × narxi</th>
                    <th scope="col" className="text-right font-medium px-3 py-2">Qarz</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {r.orders.map((o) => {
                    const d = debtOf(o)
                    return (
                      <tr key={o.id}>
                        <td className="px-3 py-2 min-w-[calc(180*var(--px))]">
                          <span className="font-semibold tabular-nums text-slate-900">{orderLabel(o)}</span>
                          {o.order_name && <span className="text-slate-600"> · {o.order_name}</span>}
                        </td>
                        <td className="px-3 py-2 text-slate-600 tabular-nums whitespace-nowrap">{tashkentDay(o.created_at).split('-').reverse().join('.')}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-emerald-700 whitespace-nowrap">{money(Math.max(0, total(o) - d))}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-500 whitespace-nowrap">
                          {(() => {
                            const u = unitOf(o)
                            return u ? <span title={`${u.qty} dona × ${num(u.unit)} söm`}>{u.qty} × {num(u.unit)}</span> : '—'
                          })()}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums font-semibold text-rose-600 whitespace-nowrap">{money(d)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </li>
    )
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Stat label="Jami qarz" value={money(totalDebt)} hint="Mijozlar hali tölamagan summa (barça oylar)" tone="rose" />
        <Stat label="Qarzdorlar" value={`${clientIds.size} ta mijoz`} hint={hasNoClient ? '+ mijozsiz buyurtmalar' : undefined} />
        <Stat label="Qarzli buyurtmalar" value={`${debtOrders} ta`} hint="Töliq yopilmagan buyurtmalar" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-slate-900">Qarzdorlar oylar böyiça</h2>
        <label className="relative w-full sm:w-72">
          <span className="sr-only">Qarzdorni qidiriş</span>
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ism, #heşteg yoki telefon"
            className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-400"
          />
        </label>
      </div>

      {shownMonths.length === 0 ? (
        <div className={cn(CARD, 'px-5 py-14 text-center')}>
          <HandCoins className="w-8 h-8 mx-auto text-slate-300" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium text-slate-700">{q ? 'Hech narsa topilmadi' : 'Qarzdor mijoz yöq'}</p>
          <p className="mt-1 text-sm text-slate-500">{q ? 'Boşqa ism yoki heşteg bilan qidirib köring.' : 'Barça buyurtmalar tölangan.'}</p>
        </div>
      ) : (
        <div className="space-y-2">
          {shownMonths.map((m) => {
            const isCurrent = m.key === thisMonth
            // Qidiruvda topilgan oylar ochiq ko'rinadi
            const isOpen = isCurrent || !!q || openMonths.has(m.key)
            const locked = isCurrent || !!q
            const clients = m.debtors.filter((r) => r.clientId).length
            return (
              <section key={m.key} aria-label={monthLabel(m.key)} className={cn(CARD, 'overflow-hidden')}>
                <div
                  {...(!locked ? {
                    role: 'button', tabIndex: 0, 'aria-expanded': isOpen, 'aria-controls': `dm-${m.key}-body`,
                    onClick: () => toggleMonth(m.key),
                    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleMonth(m.key) } },
                  } : {})}
                  className={cn('flex flex-wrap items-center justify-between gap-x-6 gap-y-1 pl-4 pr-5 py-3 bg-slate-50/80',
                    !locked && 'cursor-pointer select-none outline-none hover:bg-slate-100/80 focus-visible:bg-slate-100/80 transition-colors')}
                >
                  <div className="flex items-baseline gap-2 min-w-0">
                    <ChevronDown className={cn('w-4 h-4 self-center shrink-0 text-slate-400 transition-transform', isOpen ? '' : '-rotate-90', locked && 'invisible')} aria-hidden="true" />
                    <h3 className="text-base font-semibold text-slate-900 tabular-nums">{monthLabel(m.key)}</h3>
                    <span className="text-sm text-slate-500">{clients} mijoz · {m.count} ta buyurtma</span>
                    {isCurrent && <span className="ml-1 text-2xs font-semibold text-blue-700 bg-blue-50 rounded-md px-1.5 py-0.5">Bu oy</span>}
                  </div>
                  <span className="text-sm font-semibold text-rose-600 tabular-nums">qarz {money(m.debt)}</span>
                </div>
                {isOpen && (
                  <ul id={`dm-${m.key}-body`} className="divide-y divide-slate-100 border-t border-slate-200">
                    {m.debtors.map((r) => renderDebtor(m.key, r))}
                  </ul>
                )}
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}

/* ── Kunlik savdo ────────────────────────────────────────────────────────────────────────── */
// Yil → oy → kun bölib, yig'iladigan ro'yxat (2026-11-26): ötgan oylar va yillar yopiq.
// Joriy oy va bugun — doim oçiq, yopib bo'lmaydi.

type Totals = { count: number; copies: number; sum: number; debt: number }
type DayGroup = { key: string; day: string; orders: MoneyOrder[]; t: Totals }
type MonthGroup = { key: string; year: number; month: number; days: DayGroup[]; t: Totals }
type YearGroup = { key: string; year: number; months: MonthGroup[]; t: Totals }

function totalsOf(list: MoneyOrder[]): Totals {
  return {
    count: list.length,
    copies: list.reduce((s, o) => s + (Number(o.quantity) || 0), 0),
    sum: list.reduce((s, o) => s + total(o), 0),
    debt: list.reduce((s, o) => s + debtOf(o), 0),
  }
}
const addTotals = (a: Totals, b: Totals): Totals => ({ count: a.count + b.count, copies: a.copies + b.copies, sum: a.sum + b.sum, debt: a.debt + b.debt })
const ZERO: Totals = { count: 0, copies: 0, sum: 0, debt: 0 }
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

export function DailySalesView({ orders }: { orders: MoneyOrder[] }) {
  const today = tashkentDay(new Date().toISOString())
  const [ty, tm] = today.split('-').map(Number)
  const thisMonthKey = `m:${today.slice(0, 7)}`

  const years = useMemo<YearGroup[]>(() => {
    const byDay = new Map<string, MoneyOrder[]>()
    for (const o of orders) {
      const day = tashkentDay(o.created_at)
      const list = byDay.get(day) || []
      list.push(o)
      byDay.set(day, list)
    }
    const yMap = new Map<number, Map<number, DayGroup[]>>()
    for (const [day, list] of Array.from(byDay.entries()).sort((a, b) => b[0].localeCompare(a[0]))) {
      const [y, m] = day.split('-').map(Number)
      if (!yMap.has(y)) yMap.set(y, new Map())
      const mMap = yMap.get(y)!
      if (!mMap.has(m)) mMap.set(m, [])
      list.sort((a, b) => b.created_at.localeCompare(a.created_at))
      mMap.get(m)!.push({ key: `d:${day}`, day, orders: list, t: totalsOf(list) })
    }
    return Array.from(yMap.entries()).map(([year, mMap]) => {
      const months = Array.from(mMap.entries()).map(([m, days]) => ({
        key: `m:${year}-${String(m).padStart(2, '0')}`, year, month: m - 1, days,
        t: days.reduce((s, d) => addTotals(s, d.t), ZERO),
      }))
      return { key: `y:${year}`, year, months, t: months.reduce((s, m) => addTotals(s, m.t), ZERO) }
    })
  }, [orders])

  const thisMonth = years.find((y) => y.year === ty)?.months.find((m) => m.key === thisMonthKey)
  const monthDays = thisMonth?.days.length || 0
  const avg = thisMonth && monthDays ? thisMonth.t.sum / monthDays : 0

  // Joriy oy va bugun doim oçiq (yopib bo'lmaydi), qolganlari bosilsa oçiladi
  const [open, setOpen] = useState<Set<string>>(() => new Set())
  const toggle = (key: string) => setOpen((prev) => {
    const next = new Set(prev)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    return next
  })

  const renderDay = (d: DayGroup, indent: boolean) => {
    const [y, mo, dd] = d.day.split('-').map(Number)
    const wd = WEEKDAYS[new Date(Date.UTC(y, mo - 1, dd)).getUTCDay()]
    const isToday = d.day === today
    const isOpen = isToday || open.has(d.key)
    return (
      <div key={d.key}>
        <PeriodHeader level="row" indent={indent} id={d.key} t={d.t} open={isOpen} locked={isToday} onToggle={() => toggle(d.key)}
          title={`${dd}-${MONTHS[mo - 1]}`} sub={wd} badge={isToday ? 'Bugun' : undefined} />
        {isOpen && <div id={`${d.key}-body`} className={cn('pb-4 pr-5', indent ? 'pl-[calc(60*var(--px))]' : 'pl-10')}><DayTable orders={d.orders} /></div>}
      </div>
    )
  }

  const renderMonth = (m: MonthGroup, nested: boolean) => {
    const isCurrent = m.key === thisMonthKey
    const isOpen = isCurrent || open.has(m.key)
    const title = nested ? cap(MONTHS[m.month]) : `${cap(MONTHS[m.month])} ${m.year}`
    const body = isOpen && (
      <div id={`${m.key}-body`} className="divide-y divide-slate-100 border-t border-slate-200">
        {m.days.map((d) => renderDay(d, nested))}
      </div>
    )
    if (nested) {
      return (
        <div key={m.key}>
          <PeriodHeader level="row" id={m.key} t={m.t} open={isOpen} onToggle={() => toggle(m.key)} title={title} sub={`${m.days.length} kun`} />
          {body}
        </div>
      )
    }
    return (
      <section key={m.key} aria-label={title} className={cn(CARD, 'overflow-hidden')}>
        <PeriodHeader level="card" id={m.key} t={m.t} open={isOpen} locked={isCurrent} onToggle={() => toggle(m.key)} title={title}
          sub={`${m.days.length} kun`} badge={isCurrent ? 'Bu oy' : undefined} />
        {body}
      </section>
    )
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Stat label={`${cap(MONTHS[tm - 1])} savdosi`} value={money(thisMonth?.t.sum || 0)} hint={`${thisMonth?.t.count || 0} ta buyurtma`} tone="blue" />
        <Stat label="Savdo bölgan kunlar" value={`${monthDays} kun`} hint="Bu oyda kamida bitta buyurtma qabul qilingan" />
        <Stat label="Kunlik örtaça" value={money(avg)} hint="Bu oy, savdo bölgan kunlar böyiça" />
      </div>

      {years.length === 0 ? (
        <div className={cn(CARD, 'px-5 py-14 text-center')}>
          <ShoppingBag className="w-8 h-8 mx-auto text-slate-300" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium text-slate-700">Hali buyurtma yöq</p>
          <p className="mt-1 text-sm text-slate-500">Yangi buyurtma qabul qilinganda şu yerda kunma-kun körinadi.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {years.map((y) => {
            // Joriy yil oylari alohida kartalar; ötgan yillar — bitta yopiq karta, içida oylar
            if (y.year === ty) return y.months.map((m) => renderMonth(m, false))
            const isOpen = open.has(y.key)
            return (
              <section key={y.key} aria-label={`${y.year}-yil`} className={cn(CARD, 'overflow-hidden')}>
                <PeriodHeader level="card" id={y.key} t={y.t} open={isOpen} onToggle={() => toggle(y.key)} title={`${y.year}-yil`} sub={`${y.months.length} oy`} />
                {isOpen && (
                  <div id={`${y.key}-body`} className="divide-y divide-slate-100 border-t border-slate-200">
                    {y.months.map((m) => renderMonth(m, true))}
                  </div>
                )}
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** Yil / oy / kun sarlavhasi: bosilsa oçiladi-yopiladi. `locked` — yopib bo'lmaydi (joriy oy, bugun). */
function PeriodHeader({ level, indent, id, title, sub, badge, t, open, locked, onToggle }: {
  level: 'card' | 'row'; indent?: boolean; id: string; title: string; sub?: string; badge?: string
  t: Totals; open: boolean; locked?: boolean; onToggle: () => void
}) {
  const interactive = !locked
  return (
    <div
      {...(interactive ? {
        role: 'button', tabIndex: 0, 'aria-expanded': open, 'aria-controls': `${id}-body`,
        onClick: onToggle,
        onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle() } },
      } : {})}
      className={cn(
        'flex flex-wrap items-center justify-between gap-x-6 gap-y-1 pr-5',
        level === 'card' ? 'pl-4 py-3 bg-slate-50/80' : cn('py-2.5', indent ? 'pl-9' : 'pl-4'),
        interactive && 'cursor-pointer select-none outline-none hover:bg-slate-100/80 focus-visible:bg-slate-100/80 transition-colors',
      )}
    >
      <div className="flex items-baseline gap-2 min-w-0">
        <ChevronDown className={cn('w-4 h-4 self-center shrink-0 text-slate-400 transition-transform', open ? '' : '-rotate-90', locked && 'invisible')} aria-hidden="true" />
        <h3 className={cn('font-semibold text-slate-900 tabular-nums', level === 'card' ? 'text-base' : 'text-sm')}>{title}</h3>
        {sub && <span className="text-sm text-slate-500">{sub}</span>}
        {badge && <span className="ml-1 text-2xs font-semibold text-blue-700 bg-blue-50 rounded-md px-1.5 py-0.5">{badge}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
        <span className="text-slate-500">{t.count} ta buyurtma · {t.copies} nusxa</span>
        <span className="text-emerald-700 tabular-nums">tölangan {money(Math.max(0, t.sum - t.debt))}</span>
        {t.debt > 0 && <span className="font-semibold text-rose-600 tabular-nums">qarz {money(t.debt)}</span>}
      </div>
    </div>
  )
}

/* Qarzdorlar bilan bir xil uslub (2026-11-26): to'lansa summa Qarz ustunidan Tölangan ustuniga ötadi */
function DayTable({ orders }: { orders: MoneyOrder[] }) {
  return (
    <div className="rounded-lg border border-slate-200 overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-xs font-medium text-slate-500">
          <tr>
            <th scope="col" className="text-left font-medium px-3 py-2">Buyurtma</th>
            <th scope="col" className="text-left font-medium px-3 py-2">Mijoz</th>
            <th scope="col" className="text-right font-medium px-3 py-2">Tölangan</th>
            <th scope="col" className="text-right font-medium px-3 py-2">Soni × narxi</th>
            <th scope="col" className="text-right font-medium px-3 py-2">Qarz</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {orders.map((o) => {
            const debt = debtOf(o)
            const t = total(o)
            const code = clientCode(o.client)
            const u = unitOf(o)
            return (
              <tr key={o.id}>
                {/* Hashtag — eng muhim belgi, oldinda va to'liq; buyurtma raqami — mijoz yonida (egasi, 2026-11-28) */}
                <td className="px-3 py-2 min-w-[calc(200*var(--px))]">
                  <span className="font-semibold tabular-nums text-slate-900">{code || orderLabel(o)}</span>
                  <span className="text-slate-600"> · {o.order_name || 'Nomsiz buyurtma'}</span>
                </td>
                <td className="px-3 py-2 text-slate-600 max-w-[calc(260*var(--px))] truncate" title={`${o.client ? clientName(o.client) : 'Mijozsiz'} · ${orderLabel(o)}`}>
                  {o.client ? clientName(o.client) : 'Mijozsiz'}
                  {code && <span className="text-slate-400 tabular-nums"> · {orderLabel(o)}</span>}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-emerald-700 whitespace-nowrap">{money(Math.max(0, t - debt))}</td>
                <td className="px-3 py-2 text-right tabular-nums text-slate-500 whitespace-nowrap">
                  {u && t > 0 ? <span title={`${u.qty} dona × ${num(u.unit)} söm`}>{u.qty} × {num(u.unit)}</span> : `${Number(o.quantity) || 0} nusxa`}
                </td>
                <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">
                  {t <= 0
                    ? <span className="text-xs text-slate-400">narx yöq</span>
                    : <span className={debt > 0 ? 'font-semibold text-rose-600' : 'text-slate-400'}>{money(debt)}</span>}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
