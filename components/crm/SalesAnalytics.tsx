'use client'

// CRM → Analitika: savdo paneli (2026-12-12). Oylik reja bajarilishi, bitimlar, voronka (Lid → Taklif → Bitim),
// 6 oylik reja-fakt va menejerlar reytingi. Faqat CRM lidlaridan hisoblanadi — lib/crm/salesAnalytics.ts.
// Reja shu sahifada kiritiladi (admin): kompaniya rejasi va har menejer rejasi, mln so'mda.

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ChevronLeft, ChevronRight, Pencil, Settings, X } from 'lucide-react'
import { LoadError } from '@/components/ui/load-error'
import { cn } from '@/lib/utils'
import type { ManagerStat, SalesAnalyticsData } from '@/lib/crm/salesAnalytics'
import { m } from 'motion/react'
import { EmployeeCalls } from '@/components/crm/LeadCalls'
import { Modal } from '@/components/ui/modal'
import { MotionProvider } from '@/components/motion/MotionProvider'
import { ENTER_T, EXIT_T, SPLIT_HEAD_H, useSplitClose } from '@/components/crm/SplitWindow'
import { PenaltyItem, type ControlRow, type Penalty } from '@/components/crm/ControlReport'
import { formatNumber } from '@/lib/utils/format'

const MONTHS = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr']
const SHORT = ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'Iyn', 'Iyl', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek']
const monthName = (m: string) => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`
const nowMonth = () => new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 7)
function shift(m: string, d: number) {
  const [y, mo] = m.split('-').map(Number)
  return new Date(Date.UTC(y, mo - 1 + d, 1)).toISOString().slice(0, 7)
}

/** So'm → "62,3" (mln) */
const mln = (n: number) => (n / 1e6).toLocaleString('ru-RU', { maximumFractionDigits: n && Math.abs(n) < 1e7 ? 2 : 1 })
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0)
const pctText = (v: number) => `${v.toLocaleString('ru-RU', { maximumFractionDigits: 1 })}%`
/** "120" yoki "120,5" (mln) → so'm; bo'sh — 0; noto'g'ri — NaN */
function parseMln(s: string) {
  const t = s.replace(/\s/g, '').replace(',', '.')
  if (!t) return 0
  const n = Number(t)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 1e6) : NaN
}
const som = (n: number) => `${formatNumber(n)} söm`
function minutesText(m: number | null) {
  if (m === null) return '—'
  if (m < 60) return `${m} daq.`
  const h = Math.floor(m / 60)
  if (h < 24) return m % 60 ? `${h} s ${m % 60} daq.` : `${h} soat`
  return `${Math.round(h / 24)} kun`
}
const COLS = [
  { label: 'Menejer' }, { label: 'Reja, mln' }, { label: 'Fakt, mln' }, { label: 'Lid' }, { label: 'Taklif' }, { label: 'Bitim' },
  { label: 'Bajarilish' }, { label: 'Konversiya' },
  { label: 'Javob', title: 'Lid tuşgandan birinçi natijagaça (mediana)' },
  { label: 'Qöng‘iroq', title: 'Şu oydagi qöng‘iroqlar (Moi zvonki)' },
  { label: 'Kechikkan', title: 'Hozir kechikkan majburiyatlar' },
  { label: 'Jarima', title: 'Şu oydagi jarimalar (bekor qilinganlarsiz)' },
] as { label: string; title?: string }[]
/** Bajarilish rangi: 100% va yuqori — yashil, 80–100 — sariq, past — qizil */
const tone = (p: number) => (p >= 100 ? 'good' : p >= 80 ? 'mid' : 'low') as 'good' | 'mid' | 'low'

export function SalesAnalytics() {
  const [month, setMonth] = useState(nowMonth)
  const [data, setData] = useState<SalesAnalyticsData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saveError, setSaveError] = useState<string | null>(null)
  // Xodim (yoki jamoa qatori) ustiga bosilgan — o'ngdan yon panel ochiladi: kunlik reja, qo'ng'iroqlar, jarimalar
  const [who, setWho] = useState<ManagerStat | null>(null)
  // Nazorat (Nazorat sahifasidan ko'chdi, 2026-12-12): majburiyat, qoidabuzarlik, jarimalar — /api/crm/control
  const [control, setControl] = useState<{ rows: ControlRow[]; penalties: Penalty[]; penaltiesOn?: boolean } | null>(null)
  const loadControl = useCallback(async (m: string) => {
    try {
      const r = await fetch(`/api/crm/control?month=${m}`, { cache: 'no-store' })
      if (r.ok) setControl(await r.json())
    } catch { /* nazorat bloki ko'rinmaydi, qolgani ishlaydi */ }
  }, [])
  useEffect(() => { setControl(null); void loadControl(month) }, [month, loadControl])

  const load = useCallback(async (m: string, quiet = false) => {
    if (!quiet) setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/crm/analytics?month=${m}`, { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Analitika yuklanmadi')
      setData(json)
    } catch (e: any) {
      setError(e.message || 'Analitika yuklanmadi')
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => { void load(month) }, [month, load])

  const savePlan = async (body: Record<string, unknown>) => {
    setSaveError(null)
    const res = await fetch('/api/crm/analytics', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ month, ...body }),
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) { setSaveError(json.error || 'Reja saqlanmadi'); return false }
    await load(month, true)
    return true
  }

  const isNow = month >= nowMonth()
  // Rejani faqat admin o'zgartiradi; call center rahbari Analitikani ko'radi, xolos (server ham shunday tekshiradi)
  const canEdit = Boolean((data as (SalesAnalyticsData & { canEdit?: boolean }) | null)?.canEdit)

  return (
    // Butun ekran kengligida (2026-12-12): ma'lumot tepada, aylantirish kam. Telefon ko'rinishi keyin alohida sozlanadi
    <div className="px-4 sm:px-6 py-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link href="/leads" aria-label="Lidlar" className="h-9 w-9 rounded-lg border border-slate-200 bg-white inline-flex items-center justify-center text-slate-500 hover:text-slate-900">
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Analitika</h1>
        </div>
        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5">
          <button type="button" onClick={() => setMonth((m) => shift(m, -1))} aria-label="Oldingi oy"
            className="h-9 w-9 rounded-md inline-flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-50">
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <span className="min-w-[8.5rem] text-center text-sm font-medium text-slate-900 tabular-nums" aria-live="polite">
            {month === nowMonth() ? 'Joriy oy' : monthName(month)}
          </span>
          <button type="button" onClick={() => setMonth((m) => shift(m, 1))} disabled={isNow} aria-label="Keyingi oy"
            className="h-9 w-9 rounded-md inline-flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-50 disabled:opacity-30 disabled:pointer-events-none">
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {error && <LoadError className="mt-6" message={error} stale={Boolean(data)} onRetry={() => load(month)} />}
      {saveError && <p role="alert" className="mt-4 text-sm text-rose-600">{saveError}</p>}
      {!data && loading && <p className="mt-10 text-sm text-slate-500">Yuklanmoqda…</p>}

      {data && (
        <div className={cn('mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-4 transition-opacity', loading && 'opacity-50')}>
          <PlanCard data={data} canEdit={canEdit} onSave={(total) => savePlan({ total })} />
          <Figures data={data} />
          <Funnel data={data} />
          <History data={data} />
          <Managers data={data} control={control?.rows || []} canEdit={canEdit} penaltiesOn={control?.penaltiesOn !== false} className="lg:col-span-2 xl:col-span-4"
            onSave={(employeeId, amount) => savePlan({ employeeId, amount })}
            selected={who ? who.id ?? 'none' : null} onOpen={(r) => setWho((w) => ((w?.id ?? 'none') === (r.id ?? 'none') ? null : r))} />
          {control && <ControlStats rows={control.rows} penaltiesOn={control.penaltiesOn !== false} current={month === nowMonth()} canEdit={canEdit} />}
          <OpenStages data={data} />
          <LostReasons data={data} />
          <Sources data={data} />
        </div>
      )}
      {who && data && (
        <EmployeeDrawer key={who.id ?? 'none'} row={data.managers.find((m) => (m.id ?? 'none') === (who.id ?? 'none')) || who} data={data} month={month}
          penaltiesOn={control?.penaltiesOn !== false} canEdit={canEdit}
          penalties={(control?.penalties || []).filter((p) => who.members.includes(p.employee_id))}
          onClose={() => setWho(null)} onChanged={() => void loadControl(month)} />
      )}
    </div>
  )
}

function Card({ title, children, className, action }: { title: string; children: React.ReactNode; className?: string; action?: React.ReactNode }) {
  return (
    <section className={cn('rounded-xl border border-slate-200 bg-white p-5', className)}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold tracking-tight text-slate-900">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

const BAR = { good: 'bg-emerald-500', mid: 'bg-amber-400', low: 'bg-rose-500' } as const

function PlanCard({ data, canEdit, onSave }: { data: SalesAnalyticsData; canEdit: boolean; onSave: (total: number | null) => Promise<boolean> }) {
  const [edit, setEdit] = useState(false)
  const [val, setVal] = useState('')
  const [busy, setBusy] = useState(false)
  const p = pct(data.fact, data.plan)
  const left = Math.max(0, data.plan - data.fact)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const n = parseMln(val)
    if (Number.isNaN(n)) return
    setBusy(true)
    if (await onSave(n || null)) setEdit(false)
    setBusy(false)
  }

  return (
    <Card title="Oylik reja bajarilishi"
      action={canEdit && !edit && (
        <button type="button" onClick={() => { setVal(data.planIsTotal ? String(data.plan / 1e6) : ''); setEdit(true) }}
          className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900">
          <Pencil className="w-3.5 h-3.5" aria-hidden="true" /> Reja
        </button>
      )}>
      {edit ? (
        <form onSubmit={submit} className="mt-4 space-y-2">
          <label className="block text-sm text-slate-600" htmlFor="plan-total">Kompaniya rejasi, mln söm</label>
          <div className="flex gap-2">
            <input id="plan-total" autoFocus inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} placeholder="masalan, 520"
              className="h-10 w-40 rounded-lg border border-slate-200 bg-white px-3 text-sm tabular-nums" />
            <button type="submit" disabled={busy || Number.isNaN(parseMln(val))} className="h-10 px-4 rounded-lg bg-slate-900 text-white text-sm font-medium disabled:opacity-50">Saqlaş</button>
            <button type="button" onClick={() => setEdit(false)} className="h-10 px-3 rounded-lg text-sm text-slate-600 hover:text-slate-900">Bekor</button>
          </div>
          <p className="text-xs text-slate-500">Böş qoldirsangiz — menejerlar rejalari yiğindisi olinadi.</p>
        </form>
      ) : data.plan > 0 ? (
        <>
          <p className="mt-3 text-5xl font-bold tracking-tight tabular-nums text-slate-900">
            {Math.round(p)}<span className="text-2xl font-semibold text-slate-400">%</span>
          </p>
          <div className="mt-4 h-2.5 rounded-full bg-slate-100" role="progressbar" aria-valuenow={Math.round(p)} aria-valuemin={0} aria-valuemax={100} aria-label="Reja bajarilishi">
            <div className={cn('h-full rounded-full', BAR[tone(p)])} style={{ width: `${Math.min(100, p)}%` }} />
          </div>
          <div className="mt-3 flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm text-slate-500">
            <span>Fakt: <b className="font-semibold text-slate-900 tabular-nums">{mln(data.fact)}</b> mln söm</span>
            <span>Reja: <b className="font-semibold text-slate-900 tabular-nums">{mln(data.plan)}</b> mln söm</span>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {left > 0 ? <>Qolgan: <b className="font-semibold text-slate-900 tabular-nums">{mln(left)}</b> mln söm</> : <>Reja bajarildi</>}
            {!data.planIsTotal && <span className="text-slate-400"> · menejerlar rejalari yiğindisi</span>}
          </p>
        </>
      ) : (
        <div className="mt-3">
          <p className="text-3xl font-bold tracking-tight tabular-nums text-slate-900">{mln(data.fact)} <span className="text-base font-medium text-slate-500">mln söm fakt</span></p>
          <p className="mt-2 text-sm text-slate-500">Bu oyga reja kiritilmagan. «Reja» tugmasi yoki pastdagi jadval orqali kiriting.</p>
        </div>
      )}
    </Card>
  )
}

function Figures({ data }: { data: SalesAnalyticsData }) {
  const items = [
    { value: String(data.deals), label: 'Yopilgan bitimlar' },
    { value: data.deals + data.directDeals ? mln(data.fact / (data.deals + data.directDeals)) : '—', label: 'Örtaça çek, mln söm' },
    { value: pctText(pct(data.deals, data.leads)), label: 'Lid → bitim konversiyasi' },
    { value: String(data.leads), label: 'Jami lidlar' },
  ]
  return (
    <section aria-label="Asosiy körsatkiçlar" className="rounded-xl border border-slate-200 bg-white p-5">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-5 h-full content-center">
        {items.map((i) => (
          <div key={i.label} className="border-l-2 border-amber-400 pl-3">
            <dd className="text-2xl font-semibold tracking-tight tabular-nums text-slate-900">{i.value}</dd>
            <dt className="mt-0.5 text-sm text-slate-500">{i.label}</dt>
          </div>
        ))}
      </dl>
    </section>
  )
}

function Funnel({ data }: { data: SalesAnalyticsData }) {
  const steps = [
    { label: 'Lid', count: data.leads, bar: 'bg-slate-900' },
    { label: 'Taklif berildi', count: data.offers, bar: 'bg-slate-600' },
    { label: 'Bitim', count: data.deals, bar: 'bg-amber-400' },
  ]
  const top = Math.max(1, ...steps.map((s) => s.count))
  return (
    <Card title="Savdo voronkasi">
      <ol className="mt-4 space-y-4">
        {steps.map((s, i) => (
          <li key={s.label}>
            <div className="flex items-baseline justify-between text-sm">
              <span className="text-slate-700">{s.label}</span>
              <span className="font-semibold tabular-nums text-slate-900">{s.count}</span>
            </div>
            <div className="mt-1.5 h-6 rounded-md bg-slate-100" aria-hidden="true">
              <div className={cn('h-full rounded-md', s.bar)} style={{ width: `${s.count ? Math.max(2, (s.count / top) * 100) : 0}%` }} />
            </div>
            {i > 0 && <p className="mt-1 text-xs text-slate-500">oldingi bosqiçdan: {pctText(pct(s.count, steps[i - 1].count))}</p>}
          </li>
        ))}
      </ol>
      <p className="mt-4 text-xs text-slate-400">Taklif — lid kamida bir marta «Öylayapti» yoki undan keyingi bosqiçga ötgan.</p>
    </Card>
  )
}

function History({ data }: { data: SalesAnalyticsData }) {
  // Ma'lumot yo'q bo'lsa — 0–4 mln shkala (0,01 lik bo'laklar chiqmasin)
  const max = Math.max(4e6, ...data.history.flatMap((h) => [h.plan, h.fact]))
  // Shkala: 4 bo'lak, yaxlit mln
  const stepRaw = max / 4 / 1e6
  const mag = Math.pow(10, Math.floor(Math.log10(Math.max(stepRaw, 0.01))))
  const step = Math.ceil(stepRaw / mag) * mag * 1e6
  const scale = step * 4
  const ticks = [4, 3, 2, 1, 0].map((k) => k * step)
  return (
    <Card title="Reja va fakt: oxirgi 6 oy (mln söm)">
      <div className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
        <div className="flex flex-col justify-between h-44 text-2xs text-slate-400 tabular-nums text-right -mt-1.5 pb-0">
          {ticks.map((t) => <span key={t} className="leading-3">{mln(t)}</span>)}
        </div>
        <div className="relative h-44">
          {ticks.map((t) => (
            <div key={t} className="absolute inset-x-0 border-t border-slate-100" style={{ bottom: `${(t / scale) * 100}%` }} aria-hidden="true" />
          ))}
          <div className="absolute inset-0 flex items-end">
            {data.history.map((h) => {
              const t = h.plan > 0 ? tone(pct(h.fact, h.plan)) : null
              return (
                <div key={h.month} className="flex-1 min-w-0 flex items-end justify-center gap-[3px] h-full" title={`${monthName(h.month)}: reja ${mln(h.plan)}, fakt ${mln(h.fact)} mln söm`}>
                  <div className="w-[30%] max-w-5 rounded-t bg-slate-200" style={{ height: `${(h.plan / scale) * 100}%` }} />
                  <div className={cn('w-[30%] max-w-5 rounded-t', t === 'good' ? 'bg-emerald-500' : 'bg-amber-400')} style={{ height: `${(h.fact / scale) * 100}%` }} />
                </div>
              )
            })}
          </div>
        </div>
        <span />
        <div className="mt-1.5 flex text-xs text-slate-500">
          {data.history.map((h) => <span key={h.month} className="flex-1 min-w-0 text-center">{SHORT[Number(h.month.slice(5)) - 1]}</span>)}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-sm bg-slate-200" /> reja</span>
        <span className="inline-flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> reja bajarilgan</span>
        <span className="inline-flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-sm bg-amber-400" /> bajarilmagan</span>
      </div>
    </Card>
  )
}

const PILL = {
  good: 'bg-emerald-50 text-emerald-700',
  mid: 'bg-amber-50 text-amber-700',
  low: 'bg-rose-50 text-rose-700',
} as const

/** Qator a'zolarining nazorat ko'rsatkichlari yig'indisi (jamoa qatori — bir nechta xodim) */
function controlOf(r: ManagerStat, control: ControlRow[]): ControlRow | undefined {
  const xs = control.filter((x) => r.members.includes(x.employee_id))
  if (!xs.length) return undefined
  return xs.reduce((a, x) => ({ ...a, overdue: a.overdue + x.overdue, amount: a.amount + x.amount, test_amount: a.test_amount + x.test_amount }),
    { ...xs[0], overdue: 0, amount: 0, test_amount: 0 })
}

function Managers({ data, control, penaltiesOn, canEdit, className, onSave, selected, onOpen }: {
  data: SalesAnalyticsData; control: ControlRow[]; penaltiesOn: boolean; canEdit: boolean; className?: string; onSave: (id: string, amount: number) => Promise<boolean>
  selected: string | null; onOpen: (r: ManagerStat) => void
}) {
  const cols = penaltiesOn ? COLS : COLS.filter((c) => c.label !== 'Jarima')
  return (
    <Card title="Menejerlar reytingi" className={className}>
      {data.managers.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">Bu oyda menejer va lid yöq.</p>
      ) : (
        <div className="mt-3 -mx-5 overflow-x-auto">
          <table className="w-full min-w-[66rem] text-sm">
            <thead>
              <tr className="text-slate-500">
                {cols.map((h, i) => (
                  <th key={h.label} scope="col" title={h.title} className={cn('pb-2 font-medium', i === 0 ? 'text-left pl-5 pr-3' : 'text-right px-3', i === cols.length - 1 && 'pr-5')}>{h.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.managers.map((r) => <ManagerRow key={r.id ?? 'none'} r={r} c={controlOf(r, control)} penaltiesOn={penaltiesOn} canEdit={canEdit} onSave={onSave} open={selected === (r.id ?? 'none')} onOpen={() => onOpen(r)} />)}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-slate-400">Fakt — lidlardan yozilgan buyurtmalar (bekor qilinganlarsiz); «Eski mijozlar» qatoriga lidsiz buyurtmalar ham, buyurtmadagi menejer böyiça («+ N»). {canEdit ? 'Rejani katakka yozing — darhol saqlanadi. ' : ''}Ismni bossangiz — kunlik reja, qöng‘iroqlar{penaltiesOn ? ' va jarimalar' : ''} oçiladi. Javob — lid tuşgandan birinçi natijagaça (mediana).</p>
    </Card>
  )
}

function ManagerRow({ r, c, penaltiesOn, canEdit, onSave, open, onOpen }: { r: ManagerStat; c?: ControlRow; penaltiesOn: boolean; canEdit: boolean; onSave: (id: string, amount: number) => Promise<boolean>; open: boolean; onOpen: () => void }) {
  const shown = r.plan ? String(r.plan / 1e6).replace('.', ',') : ''
  const [val, setVal] = useState(shown)
  const [busy, setBusy] = useState(false)
  useEffect(() => { setVal(shown) }, [shown])
  const p = pct(r.fact, r.plan)
  const bad = Number.isNaN(parseMln(val))

  const commit = async () => {
    if (!r.id || val === shown || bad) return
    setBusy(true)
    if (!(await onSave(r.id, parseMln(val)))) setVal(shown)
    setBusy(false)
  }

  return (
    <tr className={cn('border-t border-slate-100', open && 'bg-slate-50')}>
      <th scope="row" className="py-2 pl-5 pr-3 text-left font-medium text-slate-900 whitespace-nowrap">
        <button type="button" onClick={onOpen} aria-expanded={open} aria-haspopup="dialog"
          className="group inline-flex items-center gap-2 rounded-md text-left hover:text-slate-600">
          <span>
            <span className="block">{r.name}</span>
            {(r.note || r.kind === 'test') && (
              <span className="block text-xs font-normal text-slate-500">
                {r.note}{r.kind === 'test' && <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-px text-[length:calc(11*var(--px))] font-semibold text-amber-800">sinov</span>}
              </span>
            )}
          </span>
          <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-slate-600" aria-hidden="true" />
        </button>
      </th>
      <td className="py-2 px-3 text-right">
        {!canEdit ? (
          <span className="tabular-nums text-slate-900">{r.plan ? mln(r.plan) : '—'}</span>
        ) : r.id ? (
          <input value={val} onChange={(e) => setVal(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
            inputMode="decimal" placeholder="—" aria-label={`${r.name} rejasi, mln söm`} disabled={busy} aria-invalid={bad}
            className={cn('h-9 w-20 rounded-lg border bg-white px-2 text-right tabular-nums', bad ? 'border-rose-400' : 'border-slate-200')} />
        ) : <span className="text-slate-400">—</span>}
      </td>
      <td className="py-2 px-3 text-right tabular-nums text-slate-900">{r.fact ? mln(r.fact) : '—'}</td>
      <td className="py-2 px-3 text-right tabular-nums text-slate-900">{r.leads}</td>
      <td className="py-2 px-3 text-right tabular-nums text-slate-900">{r.offers}</td>
      <td className="py-2 px-3 text-right tabular-nums text-slate-900" title={r.orders ? `Lidlardan: ${r.deals}, eski mijozlar buyurtmasi: ${r.orders}` : undefined}>
        {r.deals}{r.orders ? <span className="text-slate-500"> + {r.orders}</span> : null}
      </td>
      <td className="py-2 px-3 text-right">
        {r.plan > 0 ? <span className={cn('inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums', PILL[tone(p)])}>{Math.round(p)}%</span> : <span className="text-slate-400">—</span>}
      </td>
      <td className="py-2 px-3 text-right tabular-nums text-slate-700">{r.leads ? pctText(pct(r.deals, r.leads)) : '—'}</td>
      <td className="py-2 px-3 text-right tabular-nums text-slate-700">{minutesText(r.replyMin)}</td>
      <td className="py-2 px-3 text-right tabular-nums text-slate-700">{r.calls || '—'}</td>
      <td className={cn('py-2 px-3 text-right tabular-nums', !penaltiesOn && 'pr-5')}>{c?.overdue ? <span className="font-semibold text-rose-700">{c.overdue}</span> : <span className="text-slate-400">{c ? 0 : '—'}</span>}</td>
      {penaltiesOn && <td className="py-2 pl-3 pr-5 text-right tabular-nums">
        {c && (c.amount || c.test_amount) ? (
          <span className={c.amount ? 'font-semibold text-rose-700' : 'text-slate-600'} title={c.test_amount ? `Sinov (ushlanmaydi): ${som(c.test_amount)}` : undefined}>
            {som(c.amount || c.test_amount)}{!c.amount && <span className="text-xs text-slate-400"> sinov</span>}
          </span>
        ) : <span className="text-slate-400">—</span>}
      </td>}
    </tr>
  )
}

function ControlStats({ rows, current, penaltiesOn, canEdit, className }: { rows: ControlRow[]; current: boolean; penaltiesOn: boolean; canEdit: boolean; className?: string }) {
  const t = rows.reduce((a, r) => ({ overdue: a.overdue + r.overdue, violations: a.violations + r.violations, amount: a.amount + r.amount, test: a.test + r.test_amount, reminders: a.reminders + r.reminders, escalations: a.escalations + r.escalations }),
    { overdue: 0, violations: 0, amount: 0, test: 0, reminders: 0, escalations: 0 })
  // Jarima öçiq bo'lsa — faqat eslatma va kechikiş (2026-12-12)
  const items = !penaltiesOn ? [
    { label: current ? 'Hozir kechikkan majburiyat' : 'Hozir kechikkan (joriy holat)', value: String(t.overdue), tone: t.overdue ? 'text-rose-700' : 'text-slate-900' },
    { label: 'Eslatmalar (oy)', value: String(t.reminders), tone: 'text-slate-900' },
    { label: 'Adminga ötgan kechikiş', value: String(t.escalations), tone: t.escalations ? 'text-amber-700' : 'text-slate-900' },
  ] : [
    { label: current ? 'Hozir kechikkan majburiyat' : 'Hozir kechikkan (joriy holat)', value: String(t.overdue), tone: t.overdue ? 'text-rose-700' : 'text-slate-900' },
    { label: 'Qoidabuzarlik kunlari', value: String(t.violations), tone: t.violations ? 'text-amber-700' : 'text-slate-900' },
    { label: 'Jarima (haqiqiy)', value: som(t.amount), tone: t.amount ? 'text-rose-700' : 'text-slate-900' },
    { label: 'Jarima (sinov — ushlanmaydi)', value: som(t.test), tone: 'text-slate-900' },
  ]
  return (
    <Card title="Nazorat" className={className}
      action={canEdit && <Link href="/settings?tab=crm#jarima" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900"><Settings className="w-3.5 h-3.5" aria-hidden="true" />Qoidalar</Link>}>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-5">
        {items.map((i) => (
          <div key={i.label} className="border-l-2 border-slate-200 pl-3">
            <dd className={cn('text-2xl font-semibold tracking-tight tabular-nums', i.tone)}>{i.value}</dd>
            <dt className="mt-0.5 text-sm text-slate-500">{i.label}</dt>
          </div>
        ))}
      </dl>
    </Card>
  )
}

function OpenStages({ data }: { data: SalesAnalyticsData }) {
  const top = Math.max(1, ...data.openStages.map((s) => s.count))
  const total = data.openStages.reduce((n, s) => n + s.count, 0)
  return (
    <Card title="Hozir oçiq lidlar" action={<span className="text-sm text-slate-500 tabular-nums">{total} ta{data.openSum ? ` · ${mln(data.openSum)} mln` : ''}</span>}>
      {total === 0 ? <p className="mt-3 text-sm text-slate-500">Oçiq lid yöq.</p> : (
        <ul className="mt-4 space-y-3">
          {data.openStages.map((s) => (
            <li key={s.key}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="text-slate-700">{s.label}</span>
                <span className="tabular-nums text-slate-900"><b className="font-semibold">{s.count}</b>{s.sum ? <span className="text-slate-500"> · {mln(s.sum)} mln</span> : null}</span>
              </div>
              <div className="mt-1.5 h-2 rounded-full bg-slate-100" aria-hidden="true">
                <div className="h-full rounded-full bg-slate-700" style={{ width: `${s.count ? Math.max(2, (s.count / top) * 100) : 0}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-xs text-slate-400">Oyga qaramay, hozirgi holat. Summa — lidda yozilgan taxminiy summa.</p>
    </Card>
  )
}

function LostReasons({ data }: { data: SalesAnalyticsData }) {
  const total = data.lostReasons.reduce((n, r) => n + r.count, 0)
  return (
    <Card title="Bekor böliş sabablari" action={total ? <span className="text-sm text-slate-500 tabular-nums">{total} ta</span> : undefined}>
      {total === 0 ? <p className="mt-3 text-sm text-slate-500">Bu oyda kelgan lidlardan bekor bölgani yöq.</p> : (
        <ul className="mt-4 space-y-2.5">
          {data.lostReasons.map((r) => (
            <li key={r.label} className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 text-slate-700">{r.label}</span>
              <span className="shrink-0 tabular-nums text-slate-900"><b className="font-semibold">{r.count}</b> <span className="text-slate-500">· {pctText(pct(r.count, total))}</span></span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function Sources({ data, className }: { data: SalesAnalyticsData; className?: string }) {
  return (
    <Card title="Manbalar" className={className}>
      {data.sources.length === 0 ? <p className="mt-3 text-sm text-slate-500">Bu oyda lid yöq.</p> : (
        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className="text-slate-500">
              {['Manba', 'Lid', 'Taklif', 'Bitim', 'Fakt'].map((h, i) => (
                <th key={h} scope="col" className={cn('pb-2 font-medium', i === 0 ? 'text-left pr-2' : 'text-right pl-2')}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.sources.map((r) => (
              <tr key={r.name} className="border-t border-slate-100">
                <th scope="row" className="py-2 pr-2 text-left font-medium text-slate-900">{r.name}</th>
                <td className="py-2 pl-2 text-right tabular-nums text-slate-900">{r.leads}</td>
                <td className="py-2 pl-2 text-right tabular-nums text-slate-900">{r.offers}</td>
                <td className="py-2 pl-2 text-right tabular-nums text-slate-900" title={r.leads ? `Konversiya ${pctText(pct(r.deals, r.leads))}` : undefined}>{r.deals}</td>
                <td className="py-2 pl-2 text-right tabular-nums text-slate-900">{r.fact ? mln(r.fact) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="mt-3 text-xs text-slate-400">Lid va taklif — şu oyda kelganlar; bitim va fakt — şu oyda yopilgan bitimlar, lid manbasi böyiça.</p>
    </Card>
  )
}

/**
 * Yon panel (o'ngdan, 2026-12-12): xodim yoki jamoa qatori — kunlik reja, qöng‘iroqlar (yozuvlar), jarimalar.
 * Harakat lid oynasidagi suhbat bilan bir xil (SplitWindow: o'ng chetdan siljib chiqadi, yopilganda o'sha chetga ketadi).
 */
function EmployeeDrawer({ row, data, month, penalties, penaltiesOn, canEdit, onClose, onChanged }: {
  row: ManagerStat; data: SalesAnalyticsData; month: string; penalties: Penalty[]; penaltiesOn: boolean; canEdit: boolean; onClose: () => void; onChanged: () => void
}) {
  type Tab = 'plan' | 'talk' | 'calls' | 'penalties'
  const [tab, setTab] = useState<Tab>('plan')
  const { closing, close } = useSplitClose(onClose)
  const tabs: { id: Tab; label: string }[] = [
    { id: 'plan', label: 'Kunlik reja' },
    ...(row.members.length ? [{ id: 'talk' as Tab, label: 'Gaplaşiş' }] : []),
    { id: 'calls', label: 'Qöng‘iroqlar' },
    ...(penaltiesOn && row.members.length ? [{ id: 'penalties' as Tab, label: `Jarimalar · ${penalties.length}` }] : []),
  ]
  const p = pct(row.fact, row.plan)
  const sub = [row.note, row.kind === 'test' ? 'sinov qatori' : null, monthName(month)].filter(Boolean).join(' · ')
  return (
    <MotionProvider>
      <Modal isOpen onClose={close}
        contentClassName="fixed inset-y-0 right-0 w-[min(100vw,max(46rem,50vw))] max-w-none max-h-none h-full rounded-none shadow-none bg-transparent overflow-visible !animate-none">
        <m.section aria-label={row.name} className="h-full bg-white border-l border-slate-200 flex flex-col"
          initial={{ x: '100%' }} animate={{ x: closing ? '100%' : '0%' }} transition={closing ? EXIT_T : ENTER_T}>
          <div className={cn(SPLIT_HEAD_H, 'shrink-0 flex items-center justify-between gap-6 px-8 border-b border-slate-100')}>
            <div className="min-w-0">
              <h2 className="text-lg font-semibold tracking-tight text-slate-900 truncate">{row.name}</h2>
              {sub && <p className="mt-0.5 text-sm text-slate-500 truncate">{sub}</p>}
            </div>
            <button type="button" onClick={close} aria-label="Yopiş"
              className="h-10 w-10 shrink-0 rounded-lg inline-flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors">
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
          <div className="shrink-0 px-8 pt-5 pb-4 border-b border-slate-100">
            <dl className="grid grid-cols-4 gap-6">
              {[
                { k: 'Reja, mln söm', v: row.plan ? mln(row.plan) : '—' },
                { k: 'Fakt, mln söm', v: row.fact ? mln(row.fact) : '—' },
                { k: 'Bajarilish', v: row.plan ? `${Math.round(p)}%` : '—' },
                { k: 'Buyurtmalar', v: String(row.deals + row.orders) },
              ].map((x) => (
                <div key={x.k} className="min-w-0">
                  <dd className="text-2xl font-semibold tracking-tight tabular-nums text-slate-900">{x.v}</dd>
                  <dt className="mt-0.5 text-sm text-slate-500">{x.k}</dt>
                </div>
              ))}
            </dl>
            <div role="tablist" aria-label={row.name} className="mt-5 inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              {tabs.map((t) => (
                <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                  className={cn('h-9 px-4 rounded-md text-sm font-medium transition-colors', tab === t.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900')}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto px-8 py-5">
            {tab === 'plan' && <DailyPlan row={row} data={data} />}
            {tab === 'talk' && <TalkDays row={row} data={data} />}
            {tab === 'calls' && <EmployeeCalls ids={row.kind === 'none' ? null : row.members} team={row.kind === 'group' ? row.id : null} />}
            {tab === 'penalties' && (penalties.length === 0
              ? <p className="text-sm text-slate-500">Bu oyda jarima yöq.</p>
              : <ul className="-mx-8 divide-y divide-slate-100">{penalties.map((x) => <PenaltyItem key={x.id} p={x} admin={canEdit} mine={false} onChanged={onChanged} />)}</ul>)}
          </div>
        </m.section>
      </Modal>
    </MotionProvider>
  )
}

/** Gaplaşiş: har kun necha daqiqa gaplaşilgan (Moi zvonki) va maqsadga yetmagan kun sababi — /api/crm/talk */
function TalkDays({ row, data }: { row: ManagerStat; data: SalesAnalyticsData }) {
  type Note = { employee_id: string; day: string; reason: string; note: string | null }
  const [res, setRes] = useState<{ target: number; days: Record<string, Record<string, number>>; notes: Note[]; ready: boolean } | null>(null)
  const [err, setErr] = useState(false)
  const ids = row.members.join(',')
  useEffect(() => {
    let live = true
    fetch(`/api/crm/talk?month=${data.month}&ids=${ids}`, { cache: 'no-store' })
      .then(async (r) => { if (!r.ok) throw new Error(); const j = await r.json(); if (live) setRes(j) })
      .catch(() => { if (live) setErr(true) })
    return () => { live = false }
  }, [data.month, ids])
  if (err) return <p role="alert" className="text-sm text-rose-700">Gaplaşiş vaqti yuklanmadi.</p>
  if (!res) return <p className="text-sm text-slate-500">Yuklanmoqda…</p>
  const today = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10)
  const names = new Map(row.members.map((id, i) => [id, row.members.length > 1 ? (row.name.split('/')[i] || `${i + 1}-xodim`) : row.name]))
  const hm = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`
  const lines = data.workDays.filter((d) => d <= today).reverse().flatMap((d) => row.members.map((id) => ({
    d, id, min: res.days[id]?.[d] || 0, note: res.notes.find((n) => n.employee_id === id && n.day === d) || null,
  })))
  return (
    <div>
      <p className="text-sm text-slate-600">Maqsad — har xodim kuniga <b className="tabular-nums">{hm(res.target)}</b> soat gaplaşadi. Vaqt Moi zvonki qöng‘iroqlaridan olinadi; yetmagan kuni xodim sabab yozadi.</p>
      {!res.ready && <p className="mt-2 text-sm text-amber-700">Sabablar jadvali hali bazaga qöyilmagan — sabablar saqlanmaydi.</p>}
      <table className="mt-4 w-full text-sm">
        <thead>
          <tr className="text-slate-500">
            <th scope="col" className="pb-2 font-medium text-left">Kun</th>
            {row.members.length > 1 && <th scope="col" className="pb-2 font-medium text-left">Xodim</th>}
            <th scope="col" className="pb-2 font-medium text-right">Gaplaşdi</th>
            <th scope="col" className="pb-2 pl-6 font-medium text-left">Sabab</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((x) => (
            <tr key={`${x.d}-${x.id}`} className="border-t border-slate-100 align-top">
              <td className="py-1.5 tabular-nums whitespace-nowrap">{x.d.slice(8)}.{x.d.slice(5, 7)}</td>
              {row.members.length > 1 && <td className="py-1.5 text-slate-700">{names.get(x.id)}</td>}
              <td className={cn('py-1.5 text-right tabular-nums font-medium', x.min >= res.target ? 'text-emerald-700' : 'text-slate-900')}>{hm(x.min)}</td>
              <td className="py-1.5 pl-6 text-slate-700">
                {x.note ? <>{x.note.reason}{x.note.note ? <span className="text-slate-500"> — {x.note.note}</span> : null}</>
                  : x.min >= res.target ? <span className="text-slate-400">bajarildi</span> : <span className="text-slate-400">yozilmagan</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Kunlik reja: oylik reja ish kunlariga teng bölinadi; har kun — reja, fakt va oy boşidan jami */
function DailyPlan({ row, data }: { row: ManagerStat; data: SalesAnalyticsData }) {
  const work = new Set(data.workDays)
  const perDay = work.size ? row.plan / work.size : 0
  const [y, mo] = data.month.split('-').map(Number)
  const n = new Date(Date.UTC(y, mo, 0)).getUTCDate()
  const today = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10)
  let planSum = 0
  let factSum = 0
  const days = Array.from({ length: n }, (_, i) => {
    const d = `${data.month}-${String(i + 1).padStart(2, '0')}`
    const plan = work.has(d) ? perDay : 0
    const fact = row.byDay[d] || 0
    planSum += plan
    factSum += fact
    return { d, plan, fact, planSum, factSum, work: work.has(d) }
  })
  const W = ['Yak', 'Du', 'Se', 'Ço', 'Pa', 'Ju', 'Şa']
  const k = (v: number) => (v ? (v / 1e6).toLocaleString('ru-RU', { maximumFractionDigits: 1 }) : '—')
  return (
    <div>
      <p className="text-sm text-slate-600">
        {row.plan
          ? <>Oylik reja <b className="tabular-nums">{mln(row.plan)}</b> mln söm · {work.size} ish kuni · kuniga <b className="tabular-nums">{k(perDay)}</b> mln</>
          : 'Bu qatorga oylik reja kiritilmagan — jadvaldagi «Reja» katagiga yozing.'}
      </p>
      <table className="mt-4 w-full text-sm">
        <thead>
          <tr className="text-slate-500">
            <th scope="col" className="pb-2 font-medium text-left">Kun</th>
            <th scope="col" className="pb-2 font-medium text-right">Reja</th>
            <th scope="col" className="pb-2 font-medium text-right">Fakt</th>
            <th scope="col" className="pb-2 font-medium text-right">Oy boşidan: reja</th>
            <th scope="col" className="pb-2 font-medium text-right">Oy boşidan: fakt</th>
            <th scope="col" className="pb-2 font-medium text-right">Bajarilish</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {days.map((x) => {
            const future = x.d > today
            const pp = x.planSum ? (x.factSum / x.planSum) * 100 : 0
            return (
              <tr key={x.d} className={cn('border-t border-slate-100', !x.work && 'text-slate-400', x.d === today && 'bg-amber-50')}>
                <td className="py-1.5">{x.d.slice(8)}.{x.d.slice(5, 7)} <span className="text-xs text-slate-400">{W[new Date(`${x.d}T12:00:00Z`).getUTCDay()]}</span></td>
                <td className="py-1.5 text-right">{x.work ? k(x.plan) : 'dam'}</td>
                <td className={cn('py-1.5 text-right', x.fact > 0 && x.plan > 0 && x.fact >= x.plan && 'text-emerald-700 font-semibold')}>{future ? '' : k(x.fact)}</td>
                <td className="py-1.5 text-right">{k(x.planSum)}</td>
                <td className="py-1.5 text-right">{future ? '' : k(x.factSum)}</td>
                <td className="py-1.5 text-right">
                  {!future && x.planSum > 0 ? <span className={cn('inline-block rounded-full px-2 py-px text-xs font-semibold', PILL[tone(pp)])}>{Math.round(pp)}%</span> : null}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-slate-400">Summalar mln söm. Fakt — buyurtma oçilgan kun böyiça. Dam olish kunlari — CRM ish vaqti sozlamasidan.</p>
    </div>
  )
}
