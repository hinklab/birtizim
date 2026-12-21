'use client'

// Moliya → "Qarzlarimiz": korxonaning boshqalarga qarzi. Qarz qo'shiladi (kimga, summa, muddat);
// "To'lash" — qaytarilgan pul kassada chiqim bo'lib yoziladi va qarz kamayadi. Server: /api/finance/our-debts

import { DateInput } from '@/components/ui/date-input'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Banknote, CalendarClock, ChevronDown, CreditCard, Landmark, Loader2, Plus, Trash2, X } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { alertDialog, confirmDialog } from '@/components/ui/app-dialog'
import { cn } from '@/lib/utils'
import { formatCurrency } from '@/lib/utils/format'

type Debt = {
  id: string
  creditor: string
  amount: number
  date: string
  dueDate: string | null
  note: string | null
  paid: number
  remaining: number
  payments: { id: string; amount: number; date: string; method: 'cash' | 'card' }[]
}

const money = (n: number) => formatCurrency(n)
const group = (n: number | '') => (n === '' || !n ? '' : String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '))
const digits = (v: string): number | '' => { const d = v.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 13); return d ? Number(d) : '' }
const today = () => { const d = new Date(Date.now() + 5 * 3600 * 1000); return d.toISOString().slice(0, 10) } // Toshkent
const fmtDay = (d: string | null) => (d ? d.split('-').reverse().join('.') : '—')
const daysTo = (d: string) => Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse(`${today()}T00:00:00Z`)) / 86_400_000)

const CARD = 'rounded-xl border border-slate-200 bg-white'
const INPUT = 'w-full h-11 px-3.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none transition-colors'
const LABEL = 'block text-sm font-medium text-slate-800 mb-1.5'
const BTN_PRIMARY = 'h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50'
const BTN_GHOST = 'h-10 px-4 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center gap-1.5 transition-colors'

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'rose' | 'emerald' }) {
  return (
    <div className={cn(CARD, 'p-5')}>
      <p className="flex items-center gap-2 text-sm text-slate-500">
        <span className={cn('w-2 h-2 rounded-full', tone === 'rose' ? 'bg-rose-500' : tone === 'emerald' ? 'bg-emerald-500' : 'bg-slate-400')} aria-hidden="true" />
        {label}
      </p>
      <p className={cn('mt-2 text-2xl font-semibold tracking-tight tabular-nums', tone === 'rose' ? 'text-rose-600' : 'text-slate-900')}>{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500 tabular-nums">{hint}</p>}
    </div>
  )
}

export function OurDebtsView() {
  const [debts, setDebts] = useState<Debt[] | null>(null)
  const [loadErr, setLoadErr] = useState('')
  const [needsMigration, setNeedsMigration] = useState(false)
  const [showClosed, setShowClosed] = useState(false)
  const [adding, setAdding] = useState(false)
  const [paying, setPaying] = useState<Debt | null>(null)

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/finance/our-debts', { cache: 'no-store' })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) {
        if (j?.needsMigration) { setNeedsMigration(true); setDebts([]); return }
        throw new Error(j?.error || 'Yuklab bölmadi')
      }
      setNeedsMigration(false)
      setLoadErr('')
      setDebts(j.debts || [])
    } catch (e: any) {
      setLoadErr(e?.message || 'Yuklab bölmadi')
      setDebts([])
    }
  }, [])
  useEffect(() => { void load() }, [load])

  const open = useMemo(() => (debts || []).filter((d) => d.remaining > 0).sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999')), [debts])
  const closed = useMemo(() => (debts || []).filter((d) => d.remaining <= 0), [debts])
  const totalRemaining = open.reduce((s, d) => s + d.remaining, 0)
  const totalPaid = (debts || []).reduce((s, d) => s + d.paid, 0)
  const creditors = new Set(open.map((d) => d.creditor.trim().toLowerCase())).size
  const overdue = open.filter((d) => d.dueDate && daysTo(d.dueDate) < 0)

  async function remove(d: Debt) {
    const ok = await confirmDialog({
      title: `"${d.creditor}" qarzi öçirilsinmi?`,
      message: d.paid > 0 ? 'Qarz yozuvi öçadi. Kassadagi tölov çiqimlari joyida qoladi (pul haqiqatda tölangan).' : 'Qarz yozuvi öçadi.',
      tone: 'danger', confirmLabel: 'Öçiriş', cancelLabel: 'Bekor qiliş',
    })
    if (!ok) return
    const r = await fetch(`/api/finance/our-debts?id=${d.id}`, { method: 'DELETE' })
    if (!r.ok) { const j = await r.json().catch(() => ({})); await alertDialog({ title: 'Öçirib bölmadi', message: j?.error, tone: 'error' }); return }
    void load()
  }

  if (!debts) return <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Yuklanmoqda…</p>

  return (
    <div className="space-y-3">
      {needsMigration && (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Bazada «Qarzlarimiz» jadvali hali yöq. Supabase SQL Editor&apos;da tayyor turgan so&apos;rovni <b>Run</b> qiling — şundan keyin bölim işlaydi.
        </p>
      )}
      {loadErr && <p role="alert" className="text-sm text-rose-600">{loadErr}</p>}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Stat label="Jami qarzimiz" value={money(totalRemaining)} hint={overdue.length ? `${overdue.length} tasining muddati ötgan` : 'Qaytarilişi kerak bölgan summa'} tone="rose" />
        <Stat label="Qaytarilgan" value={money(totalPaid)} hint="Kassadan tölangan (çiqim bölib yozilgan)" tone="emerald" />
        <Stat label="Kreditorlar" value={`${creditors} ta`} hint={`${open.length} ta ochiq qarz`} />
      </div>

      <section className={cn(CARD, 'overflow-hidden')}>
        <div className="px-5 py-4 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">Ochiq qarzlar</h2>
          <button type="button" onClick={() => setAdding(true)} disabled={needsMigration} className={BTN_PRIMARY}>
            <Plus className="w-4 h-4" aria-hidden="true" /> Yangi qarz
          </button>
        </div>
        {open.length === 0 ? (
          <div className="px-5 py-14 text-center">
            <Landmark className="w-8 h-8 mx-auto text-slate-300" aria-hidden="true" />
            <p className="mt-3 text-sm font-medium text-slate-700">Ochiq qarz yöq</p>
            <p className="mt-1 text-sm text-slate-500">Nasiyaga olingan mahsulot yoki qarz pulni «Yangi qarz» bilan qöşing.</p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {open.map((d) => <DebtRow key={d.id} d={d} onPay={() => setPaying(d)} onDelete={() => void remove(d)} />)}
          </ul>
        )}
      </section>

      {closed.length > 0 && (
        <section className={cn(CARD, 'overflow-hidden')}>
          <button type="button" onClick={() => setShowClosed((v) => !v)} aria-expanded={showClosed}
            className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left">
            <span className="text-base font-semibold text-slate-900">Yopilgan qarzlar <span className="text-sm font-normal text-slate-500">· {closed.length} ta</span></span>
            <ChevronDown className={cn('w-4 h-4 text-slate-400 transition-transform', showClosed && 'rotate-180')} aria-hidden="true" />
          </button>
          {showClosed && (
            <ul className="divide-y divide-slate-100 border-t border-slate-200">
              {closed.map((d) => <DebtRow key={d.id} d={d} onDelete={() => void remove(d)} />)}
            </ul>
          )}
        </section>
      )}

      {adding && <NewDebtModal onClose={() => setAdding(false)} onSaved={() => { setAdding(false); void load() }} />}
      {paying && <PayModal debt={paying} onClose={() => setPaying(null)} onSaved={() => { setPaying(null); void load() }} />}
    </div>
  )
}

function DebtRow({ d, onPay, onDelete }: { d: Debt; onPay?: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false)
  const pct = d.amount > 0 ? Math.min(100, Math.round((d.paid / d.amount) * 100)) : 0
  const left = d.dueDate ? daysTo(d.dueDate) : null
  return (
    <li>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="min-w-0 flex-1 flex items-center gap-3 text-left">
          <span className="w-10 h-10 shrink-0 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center" aria-hidden="true"><Landmark className="w-4 h-4" /></span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-slate-900 truncate">{d.creditor}</span>
            <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500">
              <span className="tabular-nums">{fmtDay(d.date)}</span>
              {d.dueDate && d.remaining > 0 && (
                <span className={cn('inline-flex items-center gap-1 tabular-nums', left! < 0 ? 'text-rose-600 font-medium' : left! <= 3 ? 'text-amber-700' : '')}>
                  <CalendarClock className="w-3 h-3" aria-hidden="true" />
                  {left! < 0 ? `muddati ${-left!} kun ötgan` : left === 0 ? 'bugun qaytariş kerak' : `${fmtDay(d.dueDate)} gaça · ${left} kun`}
                </span>
              )}
              {d.note && <span className="truncate max-w-[calc(260*var(--px))]">{d.note}</span>}
            </span>
            <span className="mt-1.5 block h-1.5 w-40 rounded-full bg-slate-100 overflow-hidden" aria-hidden="true">
              <span className="block h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
            </span>
          </span>
          <ChevronDown className={cn('w-4 h-4 shrink-0 text-slate-400 transition-transform', open && 'rotate-180')} aria-hidden="true" />
        </button>
        <div className="flex items-center gap-3 ml-auto">
          <span className="text-right">
            <span className={cn('block text-base font-semibold tabular-nums', d.remaining > 0 ? 'text-rose-600' : 'text-emerald-700')}>{d.remaining > 0 ? money(d.remaining) : 'Yopilgan'}</span>
            <span className="block text-xs text-slate-500 tabular-nums">jami {money(d.amount)}</span>
          </span>
          {onPay && (
            <button type="button" onClick={onPay} className="h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium transition-colors">Tölaş</button>
          )}
          <button type="button" onClick={onDelete} aria-label={`${d.creditor} qarzini öçiriş`} title="Öçiriş"
            className="w-9 h-9 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center transition-colors">
            <Trash2 className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
      {open && (
        <div className="px-5 pb-4">
          {d.payments.length === 0 ? (
            <p className="text-sm text-slate-500">Hali tölov qilinmagan.</p>
          ) : (
            <ul className="rounded-lg border border-slate-200 divide-y divide-slate-100">
              {d.payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span className="inline-flex items-center gap-1.5 text-slate-600 tabular-nums">
                    {p.method === 'cash' ? <Banknote className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" /> : <CreditCard className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />}
                    {fmtDay(p.date)} · {p.method === 'cash' ? 'Naqd' : 'Karta'}
                  </span>
                  <span className="font-medium text-slate-900 tabular-nums">{money(p.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </li>
  )
}

function ModalShell({ title, subtitle, onClose, children }: { title: string; subtitle?: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <Modal isOpen onClose={onClose} contentClassName="max-w-md">
      <div className="bg-white rounded-xl w-full overflow-hidden">
        <div className="px-5 py-3 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-slate-900">{title}</h3>
            {subtitle && <p className="mt-0.5 text-sm text-slate-500 truncate">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Yopiş" className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"><X className="w-5 h-5" /></button>
        </div>
        {children}
      </div>
    </Modal>
  )
}

function NewDebtModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [creditor, setCreditor] = useState('')
  const [amount, setAmount] = useState<number | ''>('')
  const [date, setDate] = useState(today())
  const [dueDate, setDueDate] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true); setErr('')
    const r = await fetch('/api/finance/our-debts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'create', creditor, amount, date, dueDate: dueDate || null, note }) })
    const j = await r.json().catch(() => ({}))
    setSaving(false)
    if (!r.ok) { setErr(j?.error || 'Saqlab bölmadi'); return }
    onSaved()
  }
  return (
    <ModalShell title="Yangi qarz" subtitle="Kimga va qancha qarzmiz" onClose={onClose}>
      <form onSubmit={save} className="p-6 space-y-4">
        <div>
          <label htmlFor="debt-creditor" className={LABEL}>Kimga</label>
          <input id="debt-creditor" value={creditor} onChange={(e) => setCreditor(e.target.value)} required autoFocus placeholder="Masalan: Qogʻoz yetkazib beruvçi" className={INPUT} />
        </div>
        <div>
          <label htmlFor="debt-amount" className={LABEL}>Summa (sömda)</label>
          <input id="debt-amount" inputMode="numeric" autoComplete="off" value={group(amount)} onChange={(e) => setAmount(digits(e.target.value))} required placeholder="Masalan: 5 000 000" className={cn(INPUT, 'tabular-nums font-medium')} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="debt-date" className={LABEL}>Sana</label>
            <DateInput id="debt-date" value={date} onChange={setDate} required className={cn(INPUT, 'tabular-nums')} />
          </div>
          <div>
            <label htmlFor="debt-due" className={LABEL}>Qaytariş muddati</label>
            <DateInput id="debt-due" value={dueDate} onChange={setDueDate} className={cn(INPUT, 'tabular-nums')} />
          </div>
        </div>
        <div>
          <label htmlFor="debt-note" className={LABEL}>Izoh</label>
          <input id="debt-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Nima uçun (ixtiyoriy)" className={INPUT} />
        </div>
        {err && <p role="alert" className="text-sm text-rose-600">{err}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={BTN_GHOST}>Bekor qiliş</button>
          <button type="submit" disabled={saving} className={BTN_PRIMARY}>{saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}Saqlaş</button>
        </div>
      </form>
    </ModalShell>
  )
}

function PayModal({ debt, onClose, onSaved }: { debt: Debt; onClose: () => void; onSaved: () => void }) {
  const [amount, setAmount] = useState<number | ''>(debt.remaining)
  const [method, setMethod] = useState<'cash' | 'card'>('cash')
  const [date, setDate] = useState(today())
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true); setErr('')
    const r = await fetch('/api/finance/our-debts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'pay', debtId: debt.id, amount, method, date }) })
    const j = await r.json().catch(() => ({}))
    setSaving(false)
    if (!r.ok) { setErr(j?.error || 'Saqlab bölmadi'); return }
    onSaved()
  }
  return (
    <ModalShell title="Qarzni tölaş" subtitle={`${debt.creditor} · qolgan ${money(debt.remaining)}`} onClose={onClose}>
      <form onSubmit={save} className="p-6 space-y-4">
        <div>
          <label htmlFor="pay-amount" className={LABEL}>Summa (sömda)</label>
          <input id="pay-amount" inputMode="numeric" autoComplete="off" autoFocus value={group(amount)} onChange={(e) => setAmount(digits(e.target.value))} required className={cn(INPUT, 'tabular-nums font-medium')} />
        </div>
        <div>
          <span className={LABEL}>Tölov turi</span>
          <div role="radiogroup" aria-label="Tölov turi" className="grid grid-cols-2 gap-2">
            {([{ key: 'cash', label: 'Naqd', icon: Banknote }, { key: 'card', label: 'Karta', icon: CreditCard }] as const).map((o) => (
              <button key={o.key} type="button" role="radio" aria-checked={method === o.key} onClick={() => setMethod(o.key)}
                className={cn('h-11 rounded-lg border text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors',
                  method === o.key ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50')}>
                <o.icon className="w-4 h-4" aria-hidden="true" /> {o.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label htmlFor="pay-date" className={LABEL}>Sana</label>
          <DateInput id="pay-date" value={date} onChange={setDate} required className={cn(INPUT, 'tabular-nums')} />
        </div>
        <p className="text-xs text-slate-500">Tölov kassada çiqim bölib yoziladi: «Qarz tölovi: {debt.creditor}».</p>
        {err && <p role="alert" className="text-sm text-rose-600">{err}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={BTN_GHOST}>Bekor qiliş</button>
          <button type="submit" disabled={saving} className={BTN_PRIMARY}>{saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}Tölaş</button>
        </div>
      </form>
    </ModalShell>
  )
}
