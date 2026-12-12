'use client'

// Moliya 2-bosqich (2026-12-01): oyni qulflash va kunni yopish (naqd kassa sanog'i).
//  • MonthLockControl — oy sarlavhasi yonida: "Oy yopilgan" belgisi, "Oyni yopish" (admin, hisobçi), "Qayta ochish" (admin)
//  • CashClosingPanel — Kassa tabida: oxirgi sanoqdan beri naqd oqim, kutilayotgan qoldiq, "Kunni yopish" va oy sanoqlari

import { useCallback, useEffect, useState } from 'react'
import { Banknote, Loader2, Lock, LockOpen, X } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { DateInput } from '@/components/ui/date-input'
import { alertDialog, confirmDialog } from '@/components/ui/app-dialog'
import { formatCurrency } from '@/lib/utils/format'
import { cn } from '@/lib/utils'

const BTN = 'h-10 px-3.5 rounded-lg ring-1 ring-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 outline-none focus-visible:ring-2 focus-visible:ring-slate-400'
const BTN_PRIMARY = 'h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2'
// Matn maydonlari — ko'k fokus halqasisiz (neytral chegara)
const INPUT = 'w-full h-11 px-3.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-400 transition-colors'
const LABEL = 'block text-sm font-medium text-slate-800 mb-1.5'

const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr']
const monthTitle = (key: string) => `${MONTHS[Number(key.slice(5, 7)) - 1] || ''} ${key.slice(0, 4)}`
const ddmm = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`
const tashkentToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' })
const groupDigits = (n: number | '') => (n === '' ? '' : String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '))

async function api<T = any>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: 'no-store', ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) } })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
  return j as T
}

// ---------- Oy qulfi ----------

export type MonthLock = { month: string; lockedAt: string; by: string | null }

/** Qulflangan oylar ro'yxati (Moliya sahifasi bir marta oladi, o'zgarganda qayta) */
export function useMonthLocks() {
  const [locks, setLocks] = useState<MonthLock[]>([])
  const reload = useCallback(() => {
    api<{ locks: MonthLock[] }>('/api/finance/month-lock').then((j) => setLocks(j.locks || [])).catch(() => {})
  }, [])
  useEffect(() => { reload() }, [reload])
  return { locks, reload }
}

export function MonthLockControl({ month, locks, role, onChange }: {
  /** 'YYYY-MM' */
  month: string
  locks: MonthLock[]
  role: string
  onChange: () => void
}) {
  const [busy, setBusy] = useState(false)
  const lock = locks.find((l) => l.month === month)
  const canLock = role === 'admin' || role === 'accountant'
  const canUnlock = role === 'admin'

  async function toggle(next: boolean) {
    const ok = await confirmDialog(next
      ? { title: `${monthTitle(month)} yopilsinmi?`, message: "Yopilgan oyning kirim va çiqimlarini faqat admin özgartira oladi (qöşiş, tahrirlaş, öçiriş).", confirmLabel: 'Oyni yopiş', tone: 'warning' }
      : { title: `${monthTitle(month)} qayta oçilsinmi?`, message: 'Menejer va hisobçi bu oy yozuvlarini yana özgartira oladi.', confirmLabel: 'Qayta oçiş', tone: 'warning' })
    if (!ok) return
    setBusy(true)
    try {
      await api('/api/finance/month-lock', { method: 'POST', body: JSON.stringify({ month, lock: next }) })
      onChange()
    } catch (e: any) {
      await alertDialog({ title: 'Bajarilmadi', message: e?.message || 'Xato', tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  if (lock) {
    return (
      <div className="flex items-center gap-2">
        <span className="h-10 inline-flex items-center gap-1.5 px-3 rounded-lg bg-slate-100 text-sm font-medium text-slate-700"
          title={`${lock.by ? `${lock.by}, ` : ''}${new Date(lock.lockedAt).toLocaleString('ru-RU', { timeZone: 'Asia/Tashkent' })}`}>
          <Lock className="w-4 h-4 text-slate-500" aria-hidden="true" />
          Oy yopilgan
        </span>
        {canUnlock && (
          <button type="button" onClick={() => toggle(false)} disabled={busy} className={BTN}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <LockOpen className="w-4 h-4 text-slate-400" aria-hidden="true" />}
            Qayta oçiş
          </button>
        )}
      </div>
    )
  }
  if (!canLock) return null
  return (
    <button type="button" onClick={() => toggle(true)} disabled={busy} className={BTN} title="Oy hisobotini yakunlaş: keyin bu oy yozuvlarini faqat admin özgartiradi">
      {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Lock className="w-4 h-4 text-slate-400" aria-hidden="true" />}
      <span className="max-sm:sr-only">Oyni yopiş</span>
    </button>
  )
}

// ---------- Kunni yopish ----------

type Closing = { date: string; counted: number; expected: number | null; diff: number | null; note: string | null; by: string | null; closedAt: string }
type NowState = { today: string; lastDate: string | null; lastCounted: number | null; flow: number | null; expected: number | null } | null

function Diff({ v }: { v: number | null }) {
  if (v == null) return <span className="text-slate-400">—</span>
  if (v === 0) return <span className="text-emerald-600">Farq yöq</span>
  return <span className={v > 0 ? 'text-amber-600' : 'text-rose-600'}>{v > 0 ? '+' : '−'}{formatCurrency(Math.abs(v))}</span>
}

export function CashClosingPanel({ month, refreshKey }: {
  /** 'YYYY-MM' — ro'yxat shu oy bo'yicha */
  month: string
  /** Kassa yozuvlari o'zgarganda oshadi — kutilayotgan qoldiq qayta hisoblanadi */
  refreshKey?: number
}) {
  const [closings, setClosings] = useState<Closing[] | null>(null)
  const [now, setNow] = useState<NowState>(null)
  const [err, setErr] = useState('')
  const [open, setOpen] = useState(false)

  const load = useCallback(() => {
    api<{ closings: Closing[]; now: NowState; error?: string; needsMigration?: boolean }>(`/api/finance/cash-closing?month=${month}`)
      .then((j) => { setClosings(j.closings || []); setNow(j.now); setErr(j.needsMigration ? j.error || '' : '') })
      .catch((e) => setErr(e?.message || 'Yuklanmadi'))
  }, [month])
  useEffect(() => { load() }, [load, refreshKey])

  const today = now?.today || tashkentToday()
  const closedToday = closings?.some((c) => c.date === today)

  return (
    <section className="rounded-xl border border-slate-200 bg-white overflow-hidden" aria-label="Naqd kassa">
      <div className="px-6 py-4 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Banknote className="w-5 h-5 text-slate-500" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">Naqd kassa</h2>
            <p className="mt-0.5 text-sm text-slate-500">Kun oxirida kassadagi naqd pulni sanab kiriting — tizim kutilgan qoldiq bilan soliştiradi</p>
          </div>
        </div>
        <button type="button" onClick={() => setOpen(true)} className={BTN_PRIMARY} disabled={Boolean(err) && !closings}>
          {closedToday ? 'Bugungi sanoqni yangilaş' : 'Kunni yopiş'}
        </button>
      </div>

      {err ? (
        <p className="px-6 py-4 text-sm text-rose-600">{err}</p>
      ) : (
        <div className="px-6 py-4 grid gap-4 sm:grid-cols-3">
          <div>
            <p className="text-xs text-slate-500">Oxirgi sanoq</p>
            <p className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">{now?.lastCounted != null ? formatCurrency(now.lastCounted) : '—'}</p>
            <p className="text-xs text-slate-500">{now?.lastDate ? ddmm(now.lastDate) : 'Hali sanalmagan — birinçi sanoq boşlanğiç qoldiq böladi'}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Shundan beri naqd (kirim − çiqim)</p>
            <p className={cn('mt-1 text-lg font-semibold tabular-nums', (now?.flow || 0) < 0 ? 'text-rose-600' : 'text-slate-900')}>
              {now?.flow != null ? `${now.flow > 0 ? '+' : now.flow < 0 ? '−' : ''}${formatCurrency(Math.abs(now.flow))}` : '—'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Hozir kassada bölişi kerak</p>
            <p className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">{now?.expected != null ? formatCurrency(now.expected) : '—'}</p>
          </div>
        </div>
      )}

      {closings && closings.length > 0 && (
        <div className="border-t border-slate-100 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-slate-500">
              <tr className="text-left">
                <th className="px-6 h-9 font-medium">Sana</th>
                <th className="px-4 h-9 font-medium text-right">Sanalgan</th>
                <th className="px-4 h-9 font-medium text-right">Kutilgan</th>
                <th className="px-4 h-9 font-medium text-right">Farq</th>
                <th className="px-4 h-9 font-medium">Kim / izoh</th>
              </tr>
            </thead>
            <tbody>
              {closings.map((c) => (
                <tr key={c.date} className="border-t border-slate-100">
                  <td className="px-6 py-2 tabular-nums text-slate-700">{ddmm(c.date)}</td>
                  <td className="px-4 py-2 text-right tabular-nums font-medium text-slate-900">{formatCurrency(c.counted)}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-slate-600">{c.expected != null ? formatCurrency(c.expected) : 'boşlanğiç'}</td>
                  <td className="px-4 py-2 text-right tabular-nums font-medium"><Diff v={c.diff} /></td>
                  <td className="px-4 py-2 text-slate-500">{[c.by, c.note].filter(Boolean).join(' — ') || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {open && <CloseDayModal today={today} lastDate={now?.lastDate || null} onClose={() => setOpen(false)} onDone={() => { setOpen(false); load() }} />}
    </section>
  )
}

function CloseDayModal({ today, lastDate, onClose, onDone }: { today: string; lastDate: string | null; onClose: () => void; onDone: () => void }) {
  const [date, setDate] = useState(today)
  const [counted, setCounted] = useState<number | ''>('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    if (counted === '') { setError('Kassadagi naqd summani kiriting'); return }
    setSaving(true)
    setError('')
    try {
      const j = await api<{ expected: number | null; diff: number | null }>('/api/finance/cash-closing', { method: 'POST', body: JSON.stringify({ date, counted, note }) })
      if (j.diff) {
        await alertDialog({
          title: j.diff > 0 ? 'Kassada ortiqça pul bor' : 'Kassada pul kam',
          message: `Kutilgan: ${formatCurrency(j.expected || 0)}, sanalgan: ${formatCurrency(Number(counted))}. Farq: ${j.diff > 0 ? '+' : '−'}${formatCurrency(Math.abs(j.diff))}. Yozilmagan kirim yoki çiqim bormi — tekşiring.`,
          tone: 'warning',
        })
      }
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
          <h3 className="text-lg font-semibold text-slate-900">Kunni yopiş</h3>
          <p className="mt-0.5 text-sm text-slate-500">Kassadagi naqd pulni sanab, summani kiriting</p>
        </div>
        <button type="button" onClick={onClose} disabled={saving} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100" aria-label="Yopiş">
          <X className="w-4 h-4" />
        </button>
      </div>
      <form className="p-5 space-y-4" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <div>
          <label className={LABEL} htmlFor="close-date">Sana</label>
          <DateInput id="close-date" value={date} onChange={setDate} min={lastDate || undefined} max={today} />
        </div>
        <div>
          <label className={LABEL} htmlFor="close-sum">Kassada naqd (söm)</label>
          <input id="close-sum" inputMode="numeric" autoFocus className={cn(INPUT, 'tabular-nums')} placeholder="0"
            value={groupDigits(counted)}
            onChange={(e) => { const d = e.target.value.replace(/\D/g, '').slice(0, 13); setCounted(d ? Number(d) : '') }} />
        </div>
        <div>
          <label className={LABEL} htmlFor="close-note">Izoh <span className="font-normal text-slate-400">(ixtiyoriy)</span></label>
          <input id="close-note" className={INPUT} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Masalan: 200 000 söm seyfga olindi" />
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
