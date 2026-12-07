'use client'

// Kirim oynasi: tanlangan mijozning to'lanmagan buyurtmalari va kirimni ularga taqsimlash.
// Standart — avtomatik (eng eski qarzdan boshlab); menejer istalgan qatorni qo'lda o'zgartira oladi.
// Ro'yxat boshida boshlang'ich qoldiq (oldingi oylardan qolgan qarz) bo'lishi mumkin — unga ham taqsimlanadi.

import { useEffect, useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Buyurtmaga { orderId } yoki boshlang'ich qoldiqqa { openingId } */
export type Allocation = { orderId?: string; openingId?: string; amount: number }
type DebtOrder = { id: string; kind?: 'order' | 'opening'; label: string; name: string; createdAt: string; total: number; debt: number; allocated: number }

const group = (n: number) => String(Math.max(0, Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
const digits = (v: string) => v.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 12)

/** Summani eng eski qarzdan boshlab taqsimlash */
function distribute(amount: number, orders: DebtOrder[]): Record<string, number> {
  let left = Math.max(0, Math.round(amount))
  const out: Record<string, number> = {}
  for (const o of orders) {
    const take = Math.min(left, o.debt)
    out[o.id] = take
    left -= take
  }
  return out
}

export function IncomeAllocations({ clientId, expenseId, amount, onChange }: {
  clientId: string
  /** tahrirlanayotgan kirim (yangi bo'lsa — yo'q) */
  expenseId?: string
  amount: number
  /** valid=false — saqlab bo'lmaydi (qarzdan yoki kirimdan ko'p taqsimlangan) */
  onChange: (allocations: Allocation[], valid: boolean) => void
}) {
  const [orders, setOrders] = useState<DebtOrder[] | null>(null)
  const [credit, setCredit] = useState(0)
  const [hidden, setHidden] = useState(false) // baza hali yangilanmagan — bo'lim ko'rsatilmaydi
  const [loadErr, setLoadErr] = useState('')
  // null — avtomatik taqsimot; aks holda qo'lda kiritilgan qiymatlar (raqamlar satri)
  const [manual, setManual] = useState<Record<string, string> | null>(null)

  useEffect(() => {
    let alive = true
    setOrders(null)
    setManual(null)
    setLoadErr('')
    setHidden(false)
    fetch(`/api/finance/income?clientId=${clientId}${expenseId ? `&expenseId=${expenseId}` : ''}`, { cache: 'no-store' })
      .then(async (r) => ({ ok: r.ok, j: await r.json().catch(() => ({})) }))
      .then(({ ok, j }) => {
        if (!alive) return
        if (!ok) {
          if (j?.needsMigration) { setHidden(true); setOrders([]); return }
          throw new Error(j?.error || 'Buyurtmalar yuklanmadi')
        }
        const list = (j.orders || []) as DebtOrder[]
        setOrders(list)
        setCredit(Number(j.credit) || 0)
        // Tahrirlash: avvalgi taqsimot saqlanadi
        if (list.some((o) => o.allocated > 0)) setManual(Object.fromEntries(list.map((o) => [o.id, o.allocated ? String(o.allocated) : ''])))
      })
      .catch((e) => { if (alive) { setLoadErr(e?.message || 'Buyurtmalar yuklanmadi'); setOrders([]) } })
    return () => { alive = false }
  }, [clientId, expenseId])

  const values = useMemo<Record<string, number>>(() => {
    if (!orders) return {}
    if (manual) return Object.fromEntries(orders.map((o) => [o.id, Number(manual[o.id] || 0)]))
    return distribute(amount, orders)
  }, [orders, manual, amount])

  const sum = Object.values(values).reduce((s, v) => s + v, 0)
  const overOrder = (orders || []).some((o) => (values[o.id] || 0) > o.debt)
  const overAmount = sum > Math.round(amount || 0)
  const valid = !overOrder && !overAmount

  useEffect(() => {
    if (!orders) return
    onChange(orders.map((o) => (o.kind === 'opening' ? { openingId: o.id, amount: values[o.id] || 0 } : { orderId: o.id, amount: values[o.id] || 0 })).filter((a) => a.amount > 0), valid)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, values, valid])

  if (hidden) return null
  if (!orders) return <p className="flex items-center gap-2 text-xs text-slate-500"><Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> Mijoz buyurtmalari yuklanmoqda…</p>
  if (loadErr) return <p role="alert" className="text-xs text-rose-600">{loadErr}</p>

  const totalDebt = orders.reduce((s, o) => s + o.debt, 0)
  const unallocated = Math.max(0, Math.round(amount || 0) - sum)

  if (orders.length === 0) {
    return (
      <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
        Bu mijozda tölanmagan buyurtma yöq — kirim mijoz avansi sifatida yoziladi.
        {credit > 0 && <> Hozirgi avansi: <b className="font-semibold tabular-nums">{group(credit)} söm</b>.</>}
      </p>
    )
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <p className="text-sm font-medium text-slate-800">
          Buyurtmalarga taqsimlaş
          <span className="ml-1.5 font-normal text-xs text-slate-500 tabular-nums">jami qarz {group(totalDebt)} söm</span>
        </p>
        {manual && (
          <button type="button" onClick={() => setManual(null)} className="text-xs font-medium text-blue-700 hover:underline">
            Avto taqsimlaş
          </button>
        )}
      </div>
      <ul className="rounded-lg border border-slate-200 divide-y divide-slate-100 max-h-56 overflow-y-auto">
        {orders.map((o) => {
          const v = values[o.id] || 0
          const bad = v > o.debt
          return (
            <li key={o.id} className="flex items-center gap-3 px-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-slate-900 truncate">
                  <span className={cn('font-semibold tabular-nums', o.kind === 'opening' && 'text-amber-800')}>{o.label}</span>
                  {o.name ? <span className="text-slate-600"> · {o.name}</span> : null}
                </span>
                <span className={cn('block text-xs tabular-nums', bad ? 'text-rose-600' : 'text-slate-500')}>
                  qarz {group(o.debt)} söm{v > 0 && v >= o.debt && !bad ? ' · töliq yopiladi' : ''}{bad ? ' · qarzdan köp' : ''}
                </span>
              </span>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                aria-label={`${o.label}: şu buyurtmaga tölov`}
                aria-invalid={bad}
                value={manual ? (manual[o.id] ? group(Number(manual[o.id])) : '') : (v ? group(v) : '')}
                placeholder="0"
                onChange={(e) => {
                  // Birinchi qo'lda o'zgartirishda joriy (avto) qiymatlar asos qilib olinadi
                  const base = manual ?? Object.fromEntries(orders.map((x) => [x.id, values[x.id] ? String(values[x.id]) : '']))
                  setManual({ ...base, [o.id]: digits(e.target.value) })
                }}
                className={cn('w-32 h-9 px-2.5 rounded-lg border bg-white text-sm text-right tabular-nums text-slate-900 outline-none focus:ring-2',
                  bad ? 'border-rose-300 focus:ring-rose-100' : 'border-slate-200 focus:border-blue-500 focus:ring-blue-100')}
              />
            </li>
          )
        })}
      </ul>
      <p className={cn('mt-1.5 text-xs tabular-nums', overAmount || overOrder ? 'text-rose-600' : 'text-slate-500')} aria-live="polite">
        {overOrder
          ? 'Belgilangan buyurtmada qarzdan köp summa yozilgan — kamaytiring.'
          : overAmount
          ? `Taqsimlangan ${group(sum)} söm — kirimdan köp. Summani kamaytiring.`
          : unallocated > 0 && amount > 0
            ? `Taqsimlandi ${group(sum)} söm · ${group(unallocated)} söm taqsimlanmadi — mijoz avansi bölib qoladi`
            : `Taqsimlandi ${group(sum)} söm`}
        {!manual && amount > 0 && valid ? ' (avto: eng eski qarzdan)' : ''}
      </p>
    </div>
  )
}
