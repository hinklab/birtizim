'use client'

// Hisob qoldig'i (2026-12-01) — Moliya sahifasi tepasida, faqat Asoschi/admin va hisobçi ko'radi.
//  • Hozir: karta, naqd, dollar — oy boshidagi qoldiq + shu oy kirimi − chiqimi
//  • "Oydan oyga": har oy boshida / kirim / chiqim / oxirida (oy oxiri keyingi oy boshiga o'tadi)
//  • "Qoldiqni kiritish": oy boshidagi qoldiqni qo'lda yozish (masalan, noyabrdan o'tgan summa)

import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronDown, CreditCard, Banknote, DollarSign, Loader2, Pencil, X } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { MonthInput } from '@/components/ui/month-input'
import { cn } from '@/lib/utils'

type Sums = { card: number; cash: number }
type Bal = Sums & { usd: number }
/** transfer — shu oydagi o'tkazmalar: naqdga (+) / naqddan kartaga (−) */
type MonthRow = { month: string; manual: boolean; note: string | null; opening: Bal; income: Sums; expense: Sums; transfer?: number; closing: Bal }
const moved = (n: number | undefined, sign: 1 | -1) => (n ? ` · ⇄ ${n * sign > 0 ? '+' : '−'}${som(Math.abs(n))}` : '')

const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr']
const monthTitle = (key: string) => { const n = MONTHS[Number(key.slice(5, 7)) - 1] || ''; return `${n.charAt(0).toUpperCase()}${n.slice(1)} ${key.slice(0, 4)}` }
const som = (n: number) => `${n < 0 ? '−' : ''}${String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} söm`
const usd = (n: number) => `$${(Math.round(n * 100) / 100).toLocaleString('en-US')}`
const digits = (v: string) => v.replace(/[^\d]/g, '').replace(/^0+(?=\d)/, '').slice(0, 13)
const group = (v: string) => v.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')

const CARD = 'rounded-xl border border-slate-200 bg-white'
const BTN = 'h-9 px-3 rounded-lg ring-1 ring-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 inline-flex items-center gap-1.5 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-slate-400'
const BTN_PRIMARY = 'h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2'
const INPUT = 'w-full h-11 px-3.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 tabular-nums placeholder:text-slate-400 outline-none focus:border-slate-400 transition-colors'
const LABEL = 'block text-sm font-medium text-slate-800 mb-1.5'

/** refreshKey — kassa yozuvlari o'zgarganda qayta yuklash uchun */
export function BalancePanel({ refreshKey }: { refreshKey: number }) {
  const [months, setMonths] = useState<MonthRow[] | null>(null)
  const [current, setCurrent] = useState<Bal | null>(null)
  const [hidden, setHidden] = useState(false)
  const [err, setErr] = useState('')
  const [showMonths, setShowMonths] = useState(false)
  const [edit, setEdit] = useState<{ month: string; card: string; cash: string; usd: string; note: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveErr, setSaveErr] = useState('')

  const load = useCallback(() => {
    fetch('/api/finance/balances', { cache: 'no-store' })
      .then(async (r) => ({ ok: r.ok, j: await r.json().catch(() => ({})) }))
      .then(({ ok, j }) => {
        if (!ok) throw new Error(j?.error || 'Qoldiq yuklanmadi')
        if (j.needsMigration) { setHidden(true); return }
        setMonths(j.months || [])
        setCurrent(j.current || null)
        setErr('')
      })
      .catch((e) => setErr(e?.message || 'Qoldiq yuklanmadi'))
  }, [])
  // Birinchi yuklash — darhol. Keyin faqat kassa yozuvlari haqiqatan o'zgarganda: refreshKey kassa ro'yxati
  // yuklanmaguncha -1 keladi, -1 → birinchi qiymatga o'tish qayta so'rov emas (oldin har ochilishda 2 marta so'ralardi)
  const lastKey = useRef<number | null>(null)
  useEffect(() => {
    const prev = lastKey.current
    lastKey.current = refreshKey
    if (prev === null || (prev !== -1 && prev !== refreshKey)) load()
  }, [load, refreshKey])

  if (hidden) return null

  const thisMonth = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' }).slice(0, 7)
  const cur = months?.find((m) => m.month === thisMonth) || months?.[0]
  const openEdit = (m?: MonthRow) => {
    const month = m?.month || thisMonth
    const b = m?.opening
    setSaveErr('')
    setEdit({ month, card: b ? String(Math.max(0, b.card)) : '', cash: b ? String(Math.max(0, b.cash)) : '', usd: b ? String(b.usd) : '', note: m?.note || '' })
  }
  const save = async () => {
    if (!edit) return
    setSaving(true); setSaveErr('')
    try {
      const r = await fetch('/api/finance/balances', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ month: edit.month, card: Number(edit.card || 0), cash: Number(edit.cash || 0), usd: Number(edit.usd || 0), note: edit.note }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || 'Saqlanmadi')
      setEdit(null)
      load()
    } catch (e: any) { setSaveErr(e?.message || 'Saqlanmadi') } finally { setSaving(false) }
  }

  const tile = (label: string, icon: React.ReactNode, value: string, hint: string) => (
    <div className={cn(CARD, 'p-5')}>
      <p className="flex items-center gap-2 text-sm text-slate-500">{icon}{label}</p>
      <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-slate-900">{value}</p>
      <p className="mt-1 text-xs text-slate-500 tabular-nums">{hint}</p>
    </div>
  )

  return (
    <section aria-label="Hisob qoldiği" className="mt-3">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
        <h2 className="text-base font-semibold text-slate-900">Hisob qoldiği <span className="ml-1 text-xs font-normal text-slate-500">faqat Asoschi, admin va hisobçi köradi</span></h2>
        <div className="flex items-center gap-2">
          {months && months.length > 0 && (
            <button type="button" className={BTN} onClick={() => setShowMonths((v) => !v)} aria-expanded={showMonths}>
              <ChevronDown className={cn('w-4 h-4 text-slate-400 transition-transform', showMonths ? '' : '-rotate-90')} aria-hidden="true" /> Oydan oyga
            </button>
          )}
          <button type="button" className={BTN} onClick={() => openEdit(cur)}>
            <Pencil className="w-4 h-4 text-slate-400" aria-hidden="true" /> Oy boşidagi qoldiq
          </button>
        </div>
      </div>

      {err ? (
        <p role="alert" className="text-sm text-rose-600">{err}</p>
      ) : !months ? (
        <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Yuklanmoqda…</p>
      ) : !current || !cur ? (
        <div className={cn(CARD, 'px-5 py-6 text-sm text-slate-600')}>
          Oy boşidagi qoldiq hali kiritilmagan. "Oy boşidagi qoldiq" tugmasi orqali karta, naqd va dollar summasini kiriting — keyin har kun kirim-çiqim böyiça özi hisoblanadi.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {tile('Karta', <CreditCard className="w-4 h-4 text-slate-400" aria-hidden="true" />, som(current.card),
            `${monthTitle(cur.month)} boşida ${som(cur.opening.card)} · +${som(cur.income.card)} / −${som(cur.expense.card)}${moved(cur.transfer, -1)}`)}
          {tile('Naqd', <Banknote className="w-4 h-4 text-slate-400" aria-hidden="true" />, som(current.cash),
            `${monthTitle(cur.month)} boşida ${som(cur.opening.cash)} · +${som(cur.income.cash)} / −${som(cur.expense.cash)}${moved(cur.transfer, 1)}`)}
          {tile('Dollar', <DollarSign className="w-4 h-4 text-slate-400" aria-hidden="true" />, usd(current.usd), 'Qölda kiritiladi (oy boşida)')}
        </div>
      )}

      {showMonths && months && months.length > 0 && (
        <div className={cn(CARD, 'mt-3 overflow-x-auto')}>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs font-medium text-slate-500">
              <tr>
                <th scope="col" className="text-left font-medium px-4 py-2">Oy</th>
                <th scope="col" className="text-right font-medium px-4 py-2">Boşida (karta / naqd / $)</th>
                <th scope="col" className="text-right font-medium px-4 py-2">Kirim</th>
                <th scope="col" className="text-right font-medium px-4 py-2">Çiqim</th>
                <th scope="col" className="text-right font-medium px-4 py-2">Oxirida → keyingi oyga</th>
                <th scope="col" className="px-2 py-2"><span className="sr-only">Tahrirlaş</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {months.map((m) => (
                <tr key={m.month}>
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    <span className="font-semibold text-slate-900">{monthTitle(m.month)}</span>
                    <span className="block text-xs text-slate-500">{m.manual ? 'boşi qölda kiritilgan' : 'boşi — ötgan oy oxiri'}</span>
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap text-slate-700">{som(m.opening.card)} / {som(m.opening.cash)} / {usd(m.opening.usd)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap text-emerald-700">+{som(m.income.card + m.income.cash)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap text-rose-600">−{som(m.expense.card + m.expense.cash)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap font-semibold text-slate-900">{som(m.closing.card)} / {som(m.closing.cash)} / {usd(m.closing.usd)}</td>
                  <td className="px-2 py-2.5 text-right">
                    <button type="button" onClick={() => openEdit(m)} className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100" aria-label={`${monthTitle(m.month)} boşidagi qoldiqni özgartiriş`}>
                      <Pencil className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal isOpen={!!edit} onClose={() => !saving && setEdit(null)} contentClassName="bg-white rounded-2xl w-full max-w-md shadow-2xl">
        {edit && (
          <form onSubmit={(e) => { e.preventDefault(); save() }} className="p-6">
            <div className="flex items-start justify-between gap-3 mb-5">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">Oy boşidagi qoldiq</h3>
                <p className="mt-0.5 text-sm text-slate-500">Ötgan oydan ötgan summa. Keyingi oylar özi hisoblanadi.</p>
              </div>
              <button type="button" onClick={() => setEdit(null)} className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100" aria-label="Yopiş"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-4">
              <div>
                <label htmlFor="bal-month" className={LABEL}>Oy</label>
                <MonthInput id="bal-month" className={INPUT} value={edit.month} onChange={(v) => setEdit({ ...edit, month: v })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="bal-card" className={LABEL}>Karta, söm</label>
                  <input id="bal-card" inputMode="numeric" autoComplete="off" className={INPUT} value={group(edit.card)} onChange={(e) => setEdit({ ...edit, card: digits(e.target.value) })} placeholder="0" />
                </div>
                <div>
                  <label htmlFor="bal-cash" className={LABEL}>Naqd, söm</label>
                  <input id="bal-cash" inputMode="numeric" autoComplete="off" className={INPUT} value={group(edit.cash)} onChange={(e) => setEdit({ ...edit, cash: digits(e.target.value) })} placeholder="0" />
                </div>
              </div>
              <div>
                <label htmlFor="bal-usd" className={LABEL}>Dollar, $</label>
                <input id="bal-usd" inputMode="decimal" autoComplete="off" className={INPUT} value={edit.usd} onChange={(e) => setEdit({ ...edit, usd: e.target.value.replace(/[^\d.]/g, '').slice(0, 12) })} placeholder="0" />
              </div>
              <div>
                <label htmlFor="bal-note" className={LABEL}>Izoh <span className="font-normal text-slate-400">(ixtiyoriy)</span></label>
                <input id="bal-note" className={INPUT} value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value.slice(0, 500) })} placeholder="Masalan: noyabrdan ötgan" />
              </div>
              {saveErr && <p role="alert" className="text-sm text-rose-600">{saveErr}</p>}
              <button type="submit" disabled={saving || !/^\d{4}-\d{2}$/.test(edit.month)} className={cn(BTN_PRIMARY, 'w-full')}>
                {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />} Saqlaş
              </button>
            </div>
          </form>
        )}
      </Modal>
    </section>
  )
}
