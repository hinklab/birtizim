'use client'

// O'tkazmalar: naqd ↔ karta (2026-12-02). Pul kirmaydi ham, chiqmaydi ham — faqat qoldiq joyi o'zgaradi.
// Kassa tabida: tanlangan oy o'tkazmalari, "O'tkazma" tugmasi, tahrirlash va o'chirish.
// Kirim/chiqim, sof foyda va xarajatlar tarkibiga kirmaydi; karta/naqd qoldig'i va naqd kassa sanog'iga kiradi (server).

import { useCallback, useEffect, useState } from 'react'
import { ArrowLeftRight, Loader2, Lock, Pencil, Trash2, X } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { DateInput } from '@/components/ui/date-input'
import { alertDialog, confirmDialog } from '@/components/ui/app-dialog'
import { formatCurrency } from '@/lib/utils/format'
import { cn } from '@/lib/utils'

type Dir = 'cash_to_card' | 'card_to_cash'
export type Transfer = { id: string; date: string; direction: Dir; amount: number; note: string | null; created_at: string; by: string | null }

const DIR_LABEL: Record<Dir, string> = { cash_to_card: 'Naqd → karta', card_to_cash: 'Karta → naqd' }
const BTN = 'h-10 px-3.5 rounded-lg ring-1 ring-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 outline-none focus-visible:ring-2 focus-visible:ring-slate-400'
const BTN_PRIMARY = 'h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2'
// Matn maydonlari — ko'k fokus halqasisiz (neytral chegara)
const INPUT = 'w-full h-11 px-3.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-400 transition-colors'
const LABEL = 'block text-sm font-medium text-slate-800 mb-1.5'
const ROW_ACTION = 'p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-slate-400'
const ddmm = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`
const tashkentToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' })
const groupDigits = (n: number | '') => (n === '' ? '' : String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '))

async function api<T = any>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: 'no-store', ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) } })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
  return j as T
}

/** Oy o'tkazmalarini olish (Excel hisobot ham shu orqali) */
export async function fetchTransfers(month: string): Promise<Transfer[]> {
  const j = await api<{ transfers: Transfer[] }>(`/api/finance/transfer?month=${month}`)
  return j.transfers || []
}

export function TransfersPanel({ month, canChange, onChanged }: {
  /** 'YYYY-MM' */
  month: string
  /** Shu sanadagi yozuvni o'zgartirish mumkinmi (yopilgan oy — faqat admin) */
  canChange: (date: string) => boolean
  /** O'tkazma qo'shildi/o'zgardi/o'chdi — qoldiq va naqd kassa qayta hisoblanadi */
  onChanged: () => void
}) {
  const [list, setList] = useState<Transfer[] | null>(null)
  const [err, setErr] = useState('')
  const [edit, setEdit] = useState<Transfer | 'new' | null>(null)

  const load = useCallback(() => {
    api<{ transfers: Transfer[]; needsMigration?: boolean; error?: string }>(`/api/finance/transfer?month=${month}`)
      .then((j) => { setList(j.transfers || []); setErr(j.needsMigration ? j.error || '' : '') })
      .catch((e) => setErr(e?.message || 'Yuklanmadi'))
  }, [month])
  useEffect(() => { load() }, [load])

  async function remove(t: Transfer) {
    if (!(await confirmDialog({ title: `${DIR_LABEL[t.direction]} ${formatCurrency(t.amount)} öçirilsinmi?`, tone: 'danger', confirmLabel: 'Öçiriş', cancelLabel: 'Bekor qiliş' }))) return
    try {
      await api(`/api/finance/transfer?id=${t.id}`, { method: 'DELETE' })
      load()
      onChanged()
    } catch (e: any) {
      await alertDialog({ title: 'Öçirilmadi', message: e?.message || 'Xato', tone: 'error' })
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white overflow-hidden" aria-label="Ötkazmalar">
      <div className="px-6 py-4 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <ArrowLeftRight className="w-5 h-5 text-slate-500" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">Ötkazmalar</h2>
            <p className="mt-0.5 text-sm text-slate-500">Naqd ↔ karta: kirim ham, çiqim ham emas — faqat qoldiq joyi özgaradi</p>
          </div>
        </div>
        <button type="button" onClick={() => setEdit('new')} className={BTN} disabled={Boolean(err) && !list?.length}>
          <ArrowLeftRight className="w-4 h-4 text-slate-400" aria-hidden="true" />
          Ötkazma
        </button>
      </div>

      {err ? (
        <p className="px-6 py-4 text-sm text-rose-600">{err}</p>
      ) : !list ? (
        <p className="px-6 py-4 flex items-center gap-2 text-sm text-slate-500"><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Yuklanmoqda…</p>
      ) : list.length === 0 ? (
        <p className="px-6 py-4 text-sm text-slate-500">Bu oyda ötkazma yöq.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <tbody>
              {list.map((t) => (
                <tr key={t.id} className="border-t first:border-t-0 border-slate-100 hover:bg-slate-50">
                  <td className="px-6 py-2.5 tabular-nums text-slate-500 whitespace-nowrap">{ddmm(t.date)}</td>
                  <td className="px-4 py-2.5">
                    <span className="font-medium text-slate-900">{DIR_LABEL[t.direction]}</span>
                    {(t.note || t.by) && <span className="ml-2 text-slate-500">{[t.note, t.by].filter(Boolean).join(' — ')}</span>}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums font-medium text-slate-700 whitespace-nowrap">{formatCurrency(t.amount)}</td>
                  <td className="px-4 py-2.5 w-20 text-center whitespace-nowrap">
                    {canChange(t.date) ? (
                      <div className="flex items-center justify-center gap-0.5">
                        <button type="button" onClick={() => setEdit(t)} className={ROW_ACTION} title="Tahrirlaş" aria-label="Tahrirlaş"><Pencil className="w-3.5 h-3.5" /></button>
                        <button type="button" onClick={() => remove(t)} className={cn(ROW_ACTION, 'hover:text-rose-600 hover:bg-rose-50')} title="Öçiriş" aria-label="Öçiriş"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    ) : (
                      <span className="inline-flex p-1.5 text-slate-300" title="Oy yopilgan — faqat admin özgartiradi"><Lock className="w-3.5 h-3.5" aria-label="Oy yopilgan" /></span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {edit && (
        <TransferModal item={edit === 'new' ? null : edit} onClose={() => setEdit(null)}
          onDone={() => { setEdit(null); load(); onChanged() }} />
      )}
    </section>
  )
}

function TransferModal({ item, onClose, onDone }: { item: Transfer | null; onClose: () => void; onDone: () => void }) {
  const [direction, setDirection] = useState<Dir>(item?.direction || 'cash_to_card')
  const [date, setDate] = useState(item?.date || tashkentToday())
  const [amount, setAmount] = useState<number | ''>(item?.amount ?? '')
  const [note, setNote] = useState(item?.note || '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    if (!amount) { setError('Summani kiriting'); return }
    setSaving(true)
    setError('')
    try {
      await api('/api/finance/transfer', { method: 'POST', body: JSON.stringify({ id: item?.id ?? null, direction, date, amount, note }) })
      onDone()
    } catch (e: any) {
      setError(e?.message || 'Saqlanmadi')
      setSaving(false)
    }
  }

  return (
    <Modal isOpen onClose={saving ? () => {} : onClose} contentClassName="bg-white rounded-2xl w-full max-w-md shadow-2xl">
      <div className="p-5 border-b border-slate-100 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-slate-900">{item ? 'Ötkazmani tahrirlaş' : 'Yangi ötkazma'}</h3>
          <p className="mt-0.5 text-sm text-slate-500">Kirim va çiqim hisobiga kirmaydi</p>
        </div>
        <button type="button" onClick={onClose} disabled={saving} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100" aria-label="Yopiş">
          <X className="w-4 h-4" />
        </button>
      </div>
      <form className="p-5 space-y-4" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <div role="radiogroup" aria-label="Yönaliş" className="grid grid-cols-2 gap-2">
          {(['cash_to_card', 'card_to_cash'] as Dir[]).map((d) => (
            <button key={d} type="button" role="radio" aria-checked={direction === d} onClick={() => setDirection(d)}
              className={cn('h-11 rounded-lg border text-sm font-medium transition-colors',
                direction === d ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50')}>
              {DIR_LABEL[d]}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={LABEL} htmlFor="tr-date">Sana</label>
            <DateInput id="tr-date" value={date} onChange={setDate} />
          </div>
          <div>
            <label className={LABEL} htmlFor="tr-sum">Summa (söm)</label>
            <input id="tr-sum" inputMode="numeric" autoFocus className={cn(INPUT, 'tabular-nums')} placeholder="0"
              value={groupDigits(amount)}
              onChange={(e) => { const d = e.target.value.replace(/\D/g, '').slice(0, 13); setAmount(d ? Number(d) : '') }} />
          </div>
        </div>
        <div>
          <label className={LABEL} htmlFor="tr-note">Izoh <span className="font-normal text-slate-400">(ixtiyoriy)</span></label>
          <input id="tr-note" className={INPUT} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Masalan: bankomatdan yechildi" />
        </div>
        {error && <p className="text-sm text-rose-600" role="alert">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} disabled={saving} className={BTN}>Bekor qiliş</button>
          <button type="submit" disabled={saving} className={BTN_PRIMARY}>
            {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            Saqlaş
          </button>
        </div>
      </form>
    </Modal>
  )
}
