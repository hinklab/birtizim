'use client'

// CRM → Analitika: savdo paneli (2026-12-12). Oylik reja bajarilishi, bitimlar, voronka (Lid → Taklif → Bitim),
// 6 oylik reja-fakt va menejerlar reytingi. Faqat CRM lidlaridan hisoblanadi — lib/crm/salesAnalytics.ts.
// Reja shu sahifada kiritiladi (admin): kompaniya rejasi va har menejer rejasi, mln so'mda.

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ChevronLeft, ChevronRight, Pencil, Phone, Settings } from 'lucide-react'
import { LoadError } from '@/components/ui/load-error'
import { cn } from '@/lib/utils'
import type { ManagerStat, SalesAnalyticsData } from '@/lib/crm/salesAnalytics'
import { EmployeeCalls } from '@/components/crm/LeadCalls'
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
  // Xodim ustiga bosilgan: uning oxirgi qo'ng'iroqlari (Moi zvonki yozuvlari) jadval ostida ochiladi
  const [who, setWho] = useState<{ id: string | null; name: string } | null>(null)
  // Nazorat (Nazorat sahifasidan ko'chdi, 2026-12-12): majburiyat, qoidabuzarlik, jarimalar — /api/crm/control
  const [control, setControl] = useState<{ rows: ControlRow[]; penalties: Penalty[] } | null>(null)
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

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-8 py-6 sm:py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/leads" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900 transition-colors">
            <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Lidlar
          </Link>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">Analitika</h1>
          <p className="mt-1 text-sm text-slate-500">Savdo paneli · faqat CRM lidlaridan</p>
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
        <div className={cn('mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2 transition-opacity', loading && 'opacity-50')}>
          <PlanCard data={data} onSave={(total) => savePlan({ total })} />
          <Figures data={data} />
          {control && <ControlStats rows={control.rows} current={month === nowMonth()} className="lg:col-span-2" />}
          <Funnel data={data} />
          <OpenStages data={data} />
          <History data={data} />
          <LostReasons data={data} />
          <Sources data={data} className="lg:col-span-2" />
          <Managers data={data} control={control?.rows || []} className="lg:col-span-2" onSave={(employeeId, amount) => savePlan({ employeeId, amount })}
            selected={who ? who.id ?? 'none' : null} onOpen={(r) => setWho((w) => ((w?.id ?? 'none') === (r.id ?? 'none') ? null : { id: r.id, name: r.name }))} />
          {who && (
            <div className="lg:col-span-2" id="xodim-qongiroqlari">
              <EmployeePanel key={who.id ?? 'none'} who={who} month={month} penalties={(control?.penalties || []).filter((p) => p.employee_id === who.id)}
                onClose={() => setWho(null)} onChanged={() => void loadControl(month)} />
            </div>
          )}
        </div>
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

function PlanCard({ data, onSave }: { data: SalesAnalyticsData; onSave: (total: number | null) => Promise<boolean> }) {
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
      action={!edit && (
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
    { value: data.deals ? mln(data.fact / data.deals) : '—', label: 'Örtaça çek, mln söm' },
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
          <div className="absolute inset-0 flex items-end justify-around gap-2">
            {data.history.map((h) => {
              const t = h.plan > 0 ? tone(pct(h.fact, h.plan)) : null
              return (
                <div key={h.month} className="flex items-end gap-1 h-full" title={`${monthName(h.month)}: reja ${mln(h.plan)}, fakt ${mln(h.fact)} mln söm`}>
                  <div className="w-3 sm:w-5 rounded-t bg-slate-200" style={{ height: `${(h.plan / scale) * 100}%` }} />
                  <div className={cn('w-3 sm:w-5 rounded-t', t === 'good' ? 'bg-emerald-500' : 'bg-amber-400')} style={{ height: `${(h.fact / scale) * 100}%` }} />
                </div>
              )
            })}
          </div>
        </div>
        <span />
        <div className="mt-1.5 flex justify-around text-xs text-slate-500">
          {data.history.map((h) => <span key={h.month}>{SHORT[Number(h.month.slice(5)) - 1]}</span>)}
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

function Managers({ data, control, className, onSave, selected, onOpen }: {
  data: SalesAnalyticsData; control: ControlRow[]; className?: string; onSave: (id: string, amount: number) => Promise<boolean>
  selected: string | null; onOpen: (r: ManagerStat) => void
}) {
  return (
    <Card title="Menejerlar reytingi" className={className}>
      {data.managers.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">Bu oyda menejer va lid yöq.</p>
      ) : (
        <div className="mt-3 -mx-5 overflow-x-auto">
          <table className="w-full min-w-[66rem] text-sm">
            <thead>
              <tr className="text-slate-500">
                {COLS.map((h, i) => (
                  <th key={h.label} scope="col" title={h.title} className={cn('pb-2 font-medium', i === 0 ? 'text-left pl-5 pr-3' : 'text-right px-3', i === COLS.length - 1 && 'pr-5')}>{h.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.managers.map((r) => <ManagerRow key={r.id ?? 'none'} r={r} c={r.id ? control.find((x) => x.employee_id === r.id) : undefined} onSave={onSave} open={selected === (r.id ?? 'none')} onOpen={() => onOpen(r)} />)}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-slate-400">Fakt va bitim — menejerga biriktirilgan lidlardan yozilgan buyurtmalar (bekor qilinganlarsiz). Rejani katakka yozing — darhol saqlanadi. Xodim ismini bossangiz — uning qöng‘iroqlari (yozuvlari bilan) va jarimalari oçiladi. Javob — lid tuşgandan birinçi natijagaça (mediana); kechikkan — hozirgi holat.</p>
    </Card>
  )
}

function ManagerRow({ r, c, onSave, open, onOpen }: { r: ManagerStat; c?: ControlRow; onSave: (id: string, amount: number) => Promise<boolean>; open: boolean; onOpen: () => void }) {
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
        <button type="button" onClick={onOpen} aria-expanded={open} aria-controls="xodim-qongiroqlari"
          className="inline-flex items-center gap-1.5 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-700">
          <Phone className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />{r.name}
        </button>
      </th>
      <td className="py-2 px-3 text-right">
        {r.id ? (
          <input value={val} onChange={(e) => setVal(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
            inputMode="decimal" placeholder="—" aria-label={`${r.name} rejasi, mln söm`} disabled={busy} aria-invalid={bad}
            className={cn('h-9 w-20 rounded-lg border bg-white px-2 text-right tabular-nums', bad ? 'border-rose-400' : 'border-slate-200')} />
        ) : <span className="text-slate-400">—</span>}
      </td>
      <td className="py-2 px-3 text-right tabular-nums text-slate-900">{r.fact ? mln(r.fact) : '—'}</td>
      <td className="py-2 px-3 text-right tabular-nums text-slate-900">{r.leads}</td>
      <td className="py-2 px-3 text-right tabular-nums text-slate-900">{r.offers}</td>
      <td className="py-2 px-3 text-right tabular-nums text-slate-900">{r.deals}</td>
      <td className="py-2 px-3 text-right">
        {r.plan > 0 ? <span className={cn('inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums', PILL[tone(p)])}>{Math.round(p)}%</span> : <span className="text-slate-400">—</span>}
      </td>
      <td className="py-2 px-3 text-right tabular-nums text-slate-700">{r.leads ? pctText(pct(r.deals, r.leads)) : '—'}</td>
      <td className="py-2 px-3 text-right tabular-nums text-slate-700">{minutesText(r.replyMin)}</td>
      <td className="py-2 px-3 text-right tabular-nums text-slate-700">{r.calls || '—'}</td>
      <td className="py-2 px-3 text-right tabular-nums">{c?.overdue ? <span className="font-semibold text-rose-700">{c.overdue}</span> : <span className="text-slate-400">{c ? 0 : '—'}</span>}</td>
      <td className="py-2 pl-3 pr-5 text-right tabular-nums">
        {c && (c.amount || c.test_amount) ? (
          <span className={c.amount ? 'font-semibold text-rose-700' : 'text-slate-600'} title={c.test_amount ? `Sinov (ushlanmaydi): ${som(c.test_amount)}` : undefined}>
            {som(c.amount || c.test_amount)}{!c.amount && <span className="text-xs text-slate-400"> sinov</span>}
          </span>
        ) : <span className="text-slate-400">—</span>}
      </td>
    </tr>
  )
}

function ControlStats({ rows, current, className }: { rows: ControlRow[]; current: boolean; className?: string }) {
  const t = rows.reduce((a, r) => ({ overdue: a.overdue + r.overdue, violations: a.violations + r.violations, amount: a.amount + r.amount, test: a.test + r.test_amount }),
    { overdue: 0, violations: 0, amount: 0, test: 0 })
  const items = [
    { label: current ? 'Hozir kechikkan majburiyat' : 'Hozir kechikkan (joriy holat)', value: String(t.overdue), tone: t.overdue ? 'text-rose-700' : 'text-slate-900' },
    { label: 'Qoidabuzarlik kunlari', value: String(t.violations), tone: t.violations ? 'text-amber-700' : 'text-slate-900' },
    { label: 'Jarima (haqiqiy)', value: som(t.amount), tone: t.amount ? 'text-rose-700' : 'text-slate-900' },
    { label: 'Jarima (sinov — ushlanmaydi)', value: som(t.test), tone: 'text-slate-900' },
  ]
  return (
    <Card title="Nazorat" className={className}
      action={<Link href="/settings?tab=crm" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900"><Settings className="w-3.5 h-3.5" aria-hidden="true" />Qoidalar</Link>}>
      <dl className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-5">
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
        <div className="mt-3 -mx-5 overflow-x-auto">
          <table className="w-full min-w-[36rem] text-sm">
            <thead>
              <tr className="text-slate-500">
                {['Manba', 'Lid', 'Taklif', 'Bitim', 'Fakt, mln', 'Konversiya'].map((h, i) => (
                  <th key={h} scope="col" className={cn('pb-2 font-medium', i === 0 ? 'text-left pl-5 pr-3' : 'text-right px-3', i === 5 && 'pr-5')}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.sources.map((r) => (
                <tr key={r.name} className="border-t border-slate-100">
                  <th scope="row" className="py-2 pl-5 pr-3 text-left font-medium text-slate-900">{r.name}</th>
                  <td className="py-2 px-3 text-right tabular-nums text-slate-900">{r.leads}</td>
                  <td className="py-2 px-3 text-right tabular-nums text-slate-900">{r.offers}</td>
                  <td className="py-2 px-3 text-right tabular-nums text-slate-900">{r.deals}</td>
                  <td className="py-2 px-3 text-right tabular-nums text-slate-900">{r.fact ? mln(r.fact) : '—'}</td>
                  <td className="py-2 pl-3 pr-5 text-right tabular-nums text-slate-700">{r.leads ? pctText(pct(r.deals, r.leads)) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-slate-400">Lid va taklif — şu oyda kelganlar; bitim va fakt — şu oyda yopilgan bitimlar, lid manbasi böyiça.</p>
    </Card>
  )
}

/** Xodim paneli: «Qöng‘iroqlar» (yozuvlar) va «Jarimalar» (bekor qiliş / qaytariş) */
function EmployeePanel({ who, month, penalties, onClose, onChanged }: {
  who: { id: string | null; name: string }; month: string; penalties: Penalty[]; onClose: () => void; onChanged: () => void
}) {
  const [tab, setTab] = useState<'calls' | 'penalties'>('calls')
  const tabs = [
    { id: 'calls' as const, label: 'Qöng‘iroqlar' },
    ...(who.id ? [{ id: 'penalties' as const, label: `Jarimalar · ${penalties.length}` }] : []),
  ]
  return (
    <div>
      <div role="tablist" aria-label={`${who.name}`} className="mb-2 inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={cn('h-9 px-3.5 rounded-md text-sm font-medium transition-colors', tab === t.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900')}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'calls' ? (
        <EmployeeCalls employeeId={who.id} name={who.name} onClose={onClose} />
      ) : (
        <section aria-label={`${who.name} — jarimalar`} className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
            <h2 className="text-base font-bold tracking-tight text-slate-900">{who.name} — jarimalar, {monthName(month)}</h2>
            <button type="button" onClick={onClose} className="text-sm text-slate-500 hover:text-slate-900">Yopiş</button>
          </div>
          {penalties.length === 0 ? <p className="px-5 py-8 text-center text-sm text-slate-400">Bu oyda jarima yöq</p> : (
            <ul className="divide-y divide-slate-100 max-h-[32rem] overflow-y-auto">
              {penalties.map((p) => <PenaltyItem key={p.id} p={p} admin mine={false} onChanged={onChanged} />)}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}
