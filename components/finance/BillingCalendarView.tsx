'use client'

// Kunlik daromad kalendari — har kuni kassaga HAQIQATDA tushgan pul (kirimlar: karta va naqd).
// Buyurtmalar narxi (tushishi kerak bo'lgan pul) bu yerda emas — u "Kunlik savdo" bo'limida.

import { useMemo, useState } from 'react'
import { Banknote, CreditCard, X } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { cn } from '@/lib/utils'
import { formatCurrency } from '@/lib/utils/format'


export const MONTH_NAMES_UZ = [
  'Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun',
  'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'
]

/** Kassa kirimi (moliya sahifasidagi FinanceItem'ning kerakli qismi) */
export type CalendarIncome = {
  id: string
  date: string
  amount: number
  payment_method?: 'card' | 'cash'
  description: string
}

export function BillingCalendarView({ incomes, currentYear, currentMonth }: {
  incomes: CalendarIncome[]
  currentYear: number
  currentMonth: number
}) {
  const now = new Date()
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const weekDayNames = ['Duş', 'Seş', 'Çor', 'Pay', 'Jum', 'Şan', 'Yak']
  const prefix = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-`

  // Kun → shu kungi kirimlar
  const byDate = useMemo(() => {
    const map: Record<string, CalendarIncome[]> = {}
    for (const i of incomes) {
      if (!i.date?.startsWith(prefix)) continue
      ;(map[i.date] ||= []).push(i)
    }
    return map
  }, [incomes, prefix])

  const sums = (items: CalendarIncome[]) => {
    const card = items.filter((i) => i.payment_method !== 'cash').reduce((s, i) => s + i.amount, 0)
    const cash = items.filter((i) => i.payment_method === 'cash').reduce((s, i) => s + i.amount, 0)
    return { card, cash, total: card + cash }
  }

  const cells = useMemo(() => {
    const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate()
    const first = new Date(currentYear, currentMonth, 1).getDay()
    const offset = first === 0 ? 6 : first - 1 // dushanbadan boshlanadi
    const out: { day: number | null; date: string | null; items: CalendarIncome[] }[] = []
    for (let i = 0; i < offset; i++) out.push({ day: null, date: null, items: [] })
    for (let d = 1; d <= daysInMonth; d++) {
      const date = `${prefix}${String(d).padStart(2, '0')}`
      out.push({ day: d, date, items: byDate[date] || [] })
    }
    return out
  }, [currentYear, currentMonth, prefix, byDate])

  const monthItems = useMemo(() => Object.values(byDate).flat(), [byDate])
  const month = sums(monthItems)
  const selectedItems = selectedDate ? byDate[selectedDate] || [] : []
  const selected = sums(selectedItems)
  const fmtDay = (d: string) => d.split('-').reverse().join('.')

  return (
    <div className="space-y-4">
      {/* Oy bo'yicha qisqa jami — kartalar emas, bitta qator */}
      <p className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-slate-500">
        <span>{MONTH_NAMES_UZ[currentMonth]} tuşumi: <b className="font-semibold text-slate-900 tabular-nums">{formatCurrency(month.total)}</b></span>
        <span className="inline-flex items-center gap-1.5"><CreditCard className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />Karta: <span className="text-slate-700 tabular-nums">{formatCurrency(month.card)}</span></span>
        <span className="inline-flex items-center gap-1.5"><Banknote className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />Naqd: <span className="text-slate-700 tabular-nums">{formatCurrency(month.cash)}</span></span>
      </p>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/80">
          {weekDayNames.map((name) => (
            <div key={name} className="h-10 flex items-center justify-center text-xs font-medium text-slate-500">{name}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-px bg-slate-100">
          {cells.map((cell, idx) => {
            if (!cell.day || !cell.date) return <div key={idx} className="bg-slate-50/60 min-h-[clamp(72px,calc((100vh_-_470px)/6),105px)] p-2" />
            const s = sums(cell.items)
            const has = s.total > 0
            const isToday = cell.day === now.getDate() && currentMonth === now.getMonth() && currentYear === now.getFullYear()
            const content = (
              <>
                <span className="flex items-center justify-between gap-1">
                  <span className={cn('text-sm w-7 h-7 flex items-center justify-center rounded-full tabular-nums',
                    has ? 'text-slate-900 font-semibold' : 'text-slate-400', isToday && 'ring-1 ring-slate-400')}>
                    {cell.day}
                  </span>
                  {has && <span className="text-2xs text-slate-400 tabular-nums truncate">{cell.items.length} ta kirim</span>}
                </span>
                {has ? (
                  <span className="mt-2 block space-y-0.5 text-left">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 tabular-nums">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
                      <span className="truncate">{formatCurrency(s.total)}</span>
                    </span>
                    {s.card > 0 && <span className="block pl-3 text-2xs text-slate-500 tabular-nums truncate">karta {formatCurrency(s.card)}</span>}
                    {s.cash > 0 && <span className="block pl-3 text-2xs text-slate-500 tabular-nums truncate">naqd {formatCurrency(s.cash)}</span>}
                  </span>
                ) : <span className="mt-2 py-2 block" />}
              </>
            )
            return has ? (
              <button key={idx} type="button" onClick={() => setSelectedDate(cell.date)}
                aria-label={`${fmtDay(cell.date)}: ${formatCurrency(s.total)} tuşum, ${cell.items.length} ta kirim`}
                className="min-h-[clamp(72px,calc((100vh_-_470px)/6),105px)] p-2.5 flex flex-col justify-between bg-white hover:bg-slate-50 transition-colors cursor-pointer text-left">
                {content}
              </button>
            ) : (
              <div key={idx} className="min-h-[clamp(72px,calc((100vh_-_470px)/6),105px)] p-2.5 flex flex-col justify-between bg-white">{content}</div>
            )
          })}
        </div>
      </div>

      <Modal isOpen={!!selectedDate} onClose={() => setSelectedDate(null)} contentClassName="bg-white rounded-2xl max-w-2xl w-full flex flex-col shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-4 px-6 pt-6 pb-4">
          <div>
            <h3 className="text-lg font-semibold text-slate-900 tabular-nums">{selectedDate ? fmtDay(selectedDate) : ''} — kunlik tuşum</h3>
            <p className="mt-0.5 text-sm text-slate-500">Şu kuni kassaga tuşgan pul (kirimlar)</p>
          </div>
          <button type="button" onClick={() => setSelectedDate(null)} aria-label="Oynani yopiş"
            className="-mr-2 -mt-1 w-10 h-10 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="mx-6 mb-4 grid grid-cols-3 divide-x divide-slate-100 rounded-xl border border-slate-200">
          <div className="px-4 py-3">
            <p className="text-xs font-medium text-slate-500">Jami tuşum</p>
            <p className="mt-0.5 text-sm font-semibold text-emerald-700 tabular-nums">{formatCurrency(selected.total)}</p>
          </div>
          <div className="px-4 py-3">
            <p className="text-xs font-medium text-slate-500">Karta</p>
            <p className="mt-0.5 text-sm font-semibold text-slate-900 tabular-nums">{formatCurrency(selected.card)}</p>
          </div>
          <div className="px-4 py-3">
            <p className="text-xs font-medium text-slate-500">Naqd</p>
            <p className="mt-0.5 text-sm font-semibold text-slate-900 tabular-nums">{formatCurrency(selected.cash)}</p>
          </div>
        </div>
        <div className="flex-1 overflow-auto mx-6 mb-6 rounded-xl border border-slate-200 max-h-[50vh]">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50/80 border-b border-slate-200 text-xs font-medium text-slate-500">
              <tr className="h-10">
                <th scope="col" className="px-3 font-medium">№</th>
                <th scope="col" className="px-3 font-medium">Mijoz / izoh</th>
                <th scope="col" className="px-3 font-medium">Tölov turi</th>
                <th scope="col" className="px-3 font-medium text-right">Summa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {selectedItems.map((it, idx) => (
                <tr key={it.id}>
                  <td className="py-2.5 px-3 text-slate-400 tabular-nums">{idx + 1}</td>
                  <td className="py-2.5 px-3 font-medium text-slate-900 max-w-[calc(260*var(--px))] truncate">{it.description}</td>
                  <td className="py-2.5 px-3 text-slate-600">
                    <span className="inline-flex items-center gap-1.5">
                      {it.payment_method === 'cash'
                        ? <><Banknote className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />Naqd</>
                        : <><CreditCard className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />Karta</>}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right font-semibold text-slate-900 tabular-nums">{formatCurrency(it.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Modal>
    </div>
  )
}
