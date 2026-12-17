'use client'

// VIP bo'limidan tezkor to'lov (kirim): summa, karta/naqd, sana. Kirim Moliyaga yoziladi va mijozning
// to'lanmagan buyurtmalariga eng eskisidan boshlab taqsimlanadi (qo'lda o'zgartirsa ham bo'ladi).
// Saqlash — Moliyadagi kirim bilan bir xil yo'l: POST /api/finance/income (admin va menejer).

import { useRef, useState } from 'react'
import { Loader2, X } from 'lucide-react'
import { requestIdFor } from '@/lib/utils/requestId'
import { Modal } from '@/components/ui/modal'
import { DateInput } from '@/components/ui/date-input'
import { IncomeAllocations, type Allocation } from '@/components/finance/IncomeAllocations'
import { cn } from '@/lib/utils'

const group = (n: number) => String(Math.max(0, Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
const digits = (v: string) => v.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 12)
/** Toshkent vaqti bo'yicha bugungi sana (YYYY-MM-DD) */
const todayTashkent = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10)

export function VipPaymentModal({ clientId, clientName, clientCode, debt, onClose, onSaved }: {
  clientId: string
  clientName: string
  /** Kirim izohi uchun (#Ism0123) — Moliyada mijoz shu bilan topiladi */
  clientCode?: string | null
  /** Mijozning hozirgi qarzi — summa maydoniga taklif sifatida */
  debt: number
  onClose: () => void
  onSaved: (amount: number) => void
}) {
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState<'card' | 'cash'>('card')
  const [date, setDate] = useState(todayTashkent())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const allocRef = useRef<{ list: Allocation[]; valid: boolean }>({ list: [], valid: true })
  const requestRef = useRef<{ key: string; id: string } | null>(null) // takroriy yuborişdan himoya (Tizim 4)
  const num = Number(amount) || 0

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (num <= 0) { setError('Noldan katta summa kiriting'); return }
    if (!date) { setError('Sanani tanlang'); return }
    if (!allocRef.current.valid) { setError('Buyurtmalarga taqsimlangan summani tekşiring (qarzdan yoki kirimdan köp)'); return }
    setError('')
    setSaving(true)
    try {
      const income = { clientId, amount: num, method, date, description: clientCode || clientName, allocations: allocRef.current.list }
      const res = await fetch('/api/finance/income', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...income, requestId: requestIdFor(requestRef, income) }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json?.error || `Saqlanmadi (HTTP ${res.status})`)
      requestRef.current = null
      onSaved(num)
    } catch (err: any) {
      setError(err?.message || 'Saqlanmadi')
      setSaving(false)
    }
  }

  return (
    <Modal
      isOpen
      onClose={saving ? () => {} : onClose}
      contentClassName="bg-white rounded-2xl w-full max-w-lg shadow-2xl max-h-[92dvh] flex flex-col overflow-hidden"
    >
      <form onSubmit={submit} noValidate className="flex flex-col min-h-0">
        <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-slate-900">Tölov qabul qiliş</h2>
            <p className="mt-0.5 text-sm text-slate-500 truncate">
              {clientName}{clientCode && clientCode !== clientName ? <span className="text-slate-400"> · {clientCode}</span> : null}
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Yopiş"
            className="h-9 w-9 -mr-2 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900">
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-6 pb-4 space-y-4">
          <div>
            <label htmlFor="vip-pay-amount" className="block text-sm font-medium text-slate-800">Summa</label>
            <div className="mt-1.5 relative">
              <input
                id="vip-pay-amount"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                autoFocus
                value={amount ? group(num) : ''}
                onChange={(e) => setAmount(digits(e.target.value))}
                placeholder="0"
                className="w-full h-11 pl-3 pr-14 rounded-lg border border-slate-200 bg-white text-base font-semibold tabular-nums text-slate-900 outline-none focus:border-slate-400"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400" aria-hidden="true">söm</span>
            </div>
            {debt > 0 && (
              <button type="button" onClick={() => setAmount(String(Math.round(debt)))}
                className="mt-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 underline decoration-dotted underline-offset-2">
                Butun qarzni yopiş: {group(debt)} söm
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-end gap-4">
            <div role="group" aria-label="Tölov turi">
              <span className="block text-sm font-medium text-slate-800">Tölov turi</span>
              <div className="mt-1.5 inline-flex rounded-lg border border-slate-200 p-0.5">
                {(['card', 'cash'] as const).map((m) => (
                  <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)}
                    className={cn('h-9 px-4 rounded-md text-sm font-medium transition-colors',
                      method === m ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100')}>
                    {m === 'card' ? 'Karta' : 'Naqd'}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label htmlFor="vip-pay-date" className="block text-sm font-medium text-slate-800">Sana</label>
              <DateInput id="vip-pay-date" value={date} onChange={setDate}
                className="mt-1.5 h-10 pl-3 pr-1 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 focus-within:border-slate-400" />
            </div>
          </div>

          <IncomeAllocations
            clientId={clientId}
            amount={num}
            onChange={(list, valid) => { allocRef.current = { list, valid } }}
          />

          {error && <p role="alert" className="text-sm font-medium text-rose-600">{error}</p>}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 px-6 py-4">
          <button type="button" onClick={onClose} disabled={saving}
            className="h-10 px-4 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100">
            Bekor qiliş
          </button>
          <button type="submit" disabled={saving}
            className="h-10 px-5 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-60">
            {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            Saqlaş{num > 0 ? ` · ${group(num)} söm` : ''}
          </button>
        </div>
      </form>
    </Modal>
  )
}
