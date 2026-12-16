'use client'

// Call center rahbari paneli (/leads/rahbar, 2026-12-12; docs/REJA-cc-rahbar-paneli.md, 1–2-bosqich).
// Yuqoridan pastga: hozirgi holat → bugungi natija → operatorlar KPI'si (bugun / hafta / oy, maqsadga qarab rang) →
// oylik reja va prognoz, bekor sabablari → kutayotgan lidlar, voronka, rahbar KPI'si → sozlama (admin).
// Jonli qism /api/crm/supervisor dan har 30 soniyada; KPI (?kpi=davr) — davr o'zgarganda va har 5 daqiqada.

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ArrowRightLeft, Download, Loader2 } from 'lucide-react'
import { LoadError } from '@/components/ui/load-error'
import { Modal } from '@/components/ui/modal'
import { SelectMenu } from '@/components/ui/select-menu'
import { m } from 'motion/react'
import { X } from 'lucide-react'
import { MotionProvider } from '@/components/motion/MotionProvider'
import { ENTER_T, EXIT_T, SPLIT_HEAD_H, useSplitClose } from '@/components/crm/SplitWindow'
import { EmployeeCalls } from '@/components/crm/LeadCalls'
import { StaleLeads } from '@/components/crm/StaleLeads'
import { ago, leadName, leadTitle, type Lead } from '@/components/crm/LeadsBoard'
import { applyStageConfig, stageLabelOfLead } from '@/lib/crm/stages'
import { hm } from '@/components/crm/TalkTime'
import { downloadCsv, toCsv } from '@/lib/csv'
import { useLiveReload } from '@/lib/hooks/useLiveReload'
import { cn } from '@/lib/utils'
import { formatPhone } from '@/lib/utils/format'

type Op = {
  id: string; name: string; off: boolean; supervisor: boolean; open: number; overdue: number
  today: { leads: number; contacted: number; progress: number; lost: number; won: number }
  replyMin: number | null; talkMin: number; talkNote: { reason: string; note: string | null } | null
}
type Targets = { o1: number; o2: number; o3: number; o4: number; o5: number; o6: number; o7: number }
type Data = {
  access: { admin: boolean; supervisor: boolean }; today: string; workDay: boolean; talkTarget: number; talkReady: boolean
  team: { supervisors: string[]; talk_min: number; kpi: Targets; proposal: { kpi: Targets; talk_min: number; note: string | null; by: string; by_name: string | null; at: string } | null }
  live: { waiting: { id: string; title: string; assignee: string | null; min: number }[]; waitingCount: number; late: number; limit: number; overdue: number; unassigned: number }
  totals: Op['today']
  operators: Op[]
  staff?: { id: string; name: string }[]
  funnel: { leads: number; contacted: number; thinking: number; progress: number; won: number; lost: number }
}
type Period = 'today' | 'week' | 'month'
type OpKpi = {
  id: string; leads: number; o1: number | null; o2: number | null; o3: number | null; o4: number | null; o5: number | null
  o7: number | null; o8: number; contacted: number; progress: number; won: number; lost: number; activity: number
}
type Kpi = {
  period: Period; from: string; to: string; workDays: number; ops: OpKpi[]; total: OpKpi; targets: Targets
  lead: { t1: number | null; t2: number; t5: number }
  reasons: { month: string; prevMonth: string; total: number; prevTotal: number; rows: { name: string; now: number; prev: number }[] }
  plan: { plan: number; fact: number; workDays: number; passed: number; forecast: number; rows: { id: string | null; name: string; members: string[]; plan: number; fact: number; test: boolean }[] }
}

const CARD = 'rounded-xl border border-slate-200 bg-white p-5'
const PERIODS: { id: Period; label: string }[] = [{ id: 'today', label: 'Bugun' }, { id: 'week', label: 'Hafta' }, { id: 'month', label: 'Oy' }]
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr']
const monthName = (m: string) => MONTHS[Number(m.slice(5, 7)) - 1] || m
const waitText = (m: number) => (m < 60 ? `${m} daq` : m < 1440 ? `${Math.floor(m / 60)} s ${m % 60} daq` : `${Math.floor(m / 1440)} kun`)
const title = (t: string) => (/^\+998\d{9}$/.test(t) ? formatPhone(t) : t)
const mln = (v: number) => (v / 1e6).toLocaleString('ru-RU', { maximumFractionDigits: 1 })

type Tone = 'good' | 'mid' | 'bad' | null
/** Maqsadda — yashil, maqsadning 80–100% i — sariq, past — qizil. `low` — kam bo'lgani yaxshi (javob vaqti) */
function tone(v: number | null, target: number, low = false): Tone {
  if (v === null) return null
  if (low) return v <= target ? 'good' : target > 0 && v <= target * 1.25 ? 'mid' : 'bad'
  return v >= target ? 'good' : v >= target * 0.8 ? 'mid' : 'bad'
}
const PILL: Record<Exclude<Tone, null>, string> = {
  good: 'bg-emerald-100 text-emerald-800', mid: 'bg-amber-100 text-amber-800', bad: 'bg-rose-100 text-rose-800',
}
function Pill({ text, t }: { text: string; t: Tone }) {
  if (t === null) return <span className="text-slate-400">—</span>
  return <span className={cn('inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums', PILL[t])}>{text}</span>
}

export function SupervisorPanel() {
  const [data, setData] = useState<Data | null>(null)
  const [kpi, setKpi] = useState<Kpi | null>(null)
  const [period, setPeriod] = useState<Period>('today')
  const [kpiBusy, setKpiBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [actErr, setActErr] = useState<string | null>(null)
  const [move, setMove] = useState<Op | null>(null)
  const [openOp, setOpenOp] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/crm/supervisor', { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Panel yuklanmadi')
      setData(j); setError(null)
    } catch (e: any) { setError(e.message || 'Panel yuklanmadi') }
  }, [])
  const loadKpi = useCallback(async (p: Period) => {
    setKpiBusy(true)
    try {
      const r = await fetch(`/api/crm/supervisor?kpi=${p}`, { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'KPI yuklanmadi')
      setKpi(j)
    } catch (e: any) { setActErr(e.message) } finally { setKpiBusy(false) }
  }, [])
  useEffect(() => { void load() }, [load])
  // Lidlarda özgariş bölganda (Realtime) — darhol; zaxira — har 90 soniyada (avval har 30 soniyada, 2026-12-14)
  useLiveReload(load, { tables: ['leads'], fallbackMs: 90_000, minGapMs: 4000, channel: 'crm_supervisor' })
  useEffect(() => {
    void loadKpi(period)
    const i = window.setInterval(() => { if (document.visibilityState === 'visible') void loadKpi(period) }, 5 * 60_000)
    return () => window.clearInterval(i)
  }, [period, loadKpi])

  const act = async (key: string, body: Record<string, unknown>) => {
    setBusy(key); setActErr(null)
    try {
      const r = await fetch('/api/crm/supervisor', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error || 'Bajarilmadi')
      await Promise.all([load(), loadKpi(period)])
      return true
    } catch (e: any) { setActErr(e.message); return false } finally { setBusy(null) }
  }

  const periodLabel = PERIODS.find((p) => p.id === period)!.label
  const exportCsv = () => {
    if (!data || !kpi) return
    const k = new Map(kpi.ops.map((o) => [o.id, o]))
    const v = (n: number | null | undefined) => (n === null || n === undefined ? '' : n)
    const rows = data.operators.map((o) => {
      const x = k.get(o.id)
      return [o.name, o.off ? 'yöq' : 'işda', o.open, o.overdue, v(x?.leads), v(x?.o1), v(x?.o2), v(x?.o3), v(x?.o4), v(x?.o5), v(x?.o7), x?.o8 ?? 0, o.talkMin, o.talkNote ? [o.talkNote.reason, o.talkNote.note].filter(Boolean).join(' — ') : '']
    })
    downloadCsv(`operatorlar-${kpi.from}_${kpi.to}.csv`, toCsv(
      ['Operator', 'Holat', 'Oçiq lid', 'Muddati ötgan', 'Lid', 'Birinçi javob, daq', 'SLA, %', 'Boğlaniş, %', 'Lid→Jarayon, %', 'Öylab→Jarayon, %', 'Kunlik faollik', 'Sotuv, söm', 'Bugun gaplaşdi, daq', 'Sabab'], rows))
  }

  return (
    <div className="px-4 sm:px-6 py-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link href="/leads" aria-label="Lidlar" className="h-9 w-9 rounded-lg border border-slate-200 bg-white inline-flex items-center justify-center text-slate-500 hover:text-slate-900">
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Rahbar paneli</h1>
            <p className="text-sm text-slate-500">Call center{data && !data.workDay ? ' · bugun dam oliş kuni' : ''}</p>
          </div>
        </div>
      </div>

      {error && <LoadError className="mt-4" message={error} stale={Boolean(data)} onRetry={load} />}
      {actErr && <p role="alert" className="mt-4 text-sm text-rose-700">{actErr}</p>}
      {!data && !error && <p className="mt-10 text-sm text-slate-500">Yuklanmoqda…</p>}

      {data && (
        <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-4">
          {/* 1. Hozirgi holat */}
          <section className={cn(CARD, 'xl:col-span-2')} aria-label="Hozirgi holat">
            <h2 className="text-base font-semibold text-slate-900">Hozirgi holat</h2>
            <dl className="mt-4 grid grid-cols-3 gap-4">
              <Stat label="Yangi sörovda kutmoqda" value={data.live.waitingCount}
                sub={data.live.late ? `${data.live.late} tasi ${data.live.limit} daqiqadan oşdi` : `hammasi ${data.live.limit} daqiqa içida`} tone={data.live.late ? 'bad' : 'ok'} />
              <Stat label="Muddati ötgan majburiyat" value={data.live.overdue} tone={data.live.overdue ? 'bad' : 'ok'} />
              <Stat label="Biriktirilmagan lid" value={data.live.unassigned} tone={data.live.unassigned ? 'warn' : 'ok'} />
            </dl>
          </section>

          {/* 2. Bugungi natija */}
          <section className={cn(CARD, 'xl:col-span-2')} aria-label="Bugungi natija">
            <h2 className="text-base font-semibold text-slate-900">Bugungi natija</h2>
            <dl className="mt-4 grid grid-cols-3 gap-4 sm:grid-cols-5">
              <Stat label="Kelgan lid" value={data.totals.leads} />
              <Stat label="Boğlanildi" value={data.totals.contacted} />
              <Stat label="Jarayonga ötdi" value={data.totals.progress} />
              <Stat label="Buyurtma" value={data.totals.won} tone={data.totals.won ? 'good' : undefined} />
              <Stat label="Bekor böldi" value={data.totals.lost} />
            </dl>
          </section>

          {/* 3. Operatorlar: KPI (davr bo'yicha) + hozirgi holat */}
          <section className={cn(CARD, 'xl:col-span-4')} aria-label="Operatorlar">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900">
                Operatorlar
                {kpi && <span className="ml-2 font-normal text-slate-500">{kpi.from === kpi.to ? '' : `${kpi.from.slice(8)}.${kpi.from.slice(5, 7)} – ${kpi.to.slice(8)}.${kpi.to.slice(5, 7)} · `}{kpi.workDays} iş kuni</span>}
              </h2>
              <div className="flex items-center gap-2">
                {kpiBusy && <Loader2 className="w-4 h-4 animate-spin text-slate-400" aria-hidden="true" />}
                <div role="tablist" aria-label="Davr" className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                  {PERIODS.map((p) => (
                    <button key={p.id} type="button" role="tab" aria-selected={period === p.id} onClick={() => setPeriod(p.id)}
                      className={cn('h-9 px-4 rounded-md text-sm font-medium transition-colors', period === p.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900')}>
                      {p.label}
                    </button>
                  ))}
                </div>
                <button type="button" onClick={exportCsv} disabled={!kpi} title={`Operatorlar jadvali (${periodLabel.toLowerCase()}) — Excel uçun`}
                  className="h-10 rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-800 inline-flex items-center gap-2 hover:bg-slate-50 disabled:opacity-40">
                  <Download className="w-4 h-4" aria-hidden="true" />Excel
                </button>
              </div>
            </div>
            <div className="relative mt-3 -mx-5 overflow-x-auto">
              <table className={cn('w-full min-w-[76rem] text-sm transition-opacity', kpiBusy && 'opacity-60')}>
                <thead>
                  <tr className="text-slate-500">
                    <th scope="col" className="pb-2 pl-5 pr-3 text-left font-medium">Operator</th>
                    <th scope="col" className="pb-2 px-3 text-left font-medium">Holat</th>
                    <th scope="col" className="pb-2 px-3 text-right font-medium" title="Hozir oçiq lidlari">Oçiq</th>
                    <th scope="col" className="pb-2 px-3 text-right font-medium" title="O6 — muddati ötgan majburiyatlar, hozir. Maqsad: 0">Kechikkan</th>
                    <th scope="col" className="pb-2 px-3 text-right font-medium" title={`${periodLabel}: kelgan va operatorga biriktirilgan lidlar`}>Lid</th>
                    <th scope="col" className="pb-2 px-3 text-right font-medium" title={`O1 — lid kelgandan birinçi natijagaça, iş vaqtida, mediana. Maqsad: ≤ ${kpi?.targets.o1 ?? 15} daq`}>Javob</th>
                    <th scope="col" className="pb-2 px-3 text-right font-medium" title={`O2 — ${kpi?.targets.o1 ?? 15} daqiqada boğlanilganlar uluşi. Maqsad: ≥ ${kpi?.targets.o2 ?? 90}%`}>SLA</th>
                    <th scope="col" className="pb-2 px-3 text-right font-medium" title={`O3 — gaplaşilgan lidlar uluşi. Maqsad: ≥ ${kpi?.targets.o3 ?? 70}%`}>Boğlaniş</th>
                    <th scope="col" className="pb-2 px-3 text-right font-medium" title={`O4 — «Jarayon»ga yetgan lidlar uluşi. Maqsad: ≥ ${kpi?.targets.o4 ?? 15}%`}>Lid → Jarayon</th>
                    <th scope="col" className="pb-2 px-3 text-right font-medium" title={`O5 — «Öylab köraman»dan «Jarayon»ga ötganlar. Maqsad: ≥ ${kpi?.targets.o5 ?? 30}%`}>Öylab → Jarayon</th>
                    <th scope="col" className="pb-2 px-3 text-right font-medium" title={`O7 — uriniş + izoh + qöng‘iroq, iş kuniga örtaça. Maqsad: ≥ ${kpi?.targets.o7 ?? 40}`}>Faollik</th>
                    <th scope="col" className="pb-2 px-3 text-right font-medium" title="O8 — operator yozgan buyurtmalar summasi (bekor qilinganlarsiz), mln söm">Sotuv, mln</th>
                    <th scope="col" className="pb-2 px-3 text-left font-medium" title={`Bugun gaplaşgan vaqti. Maqsad — kuniga ${hm(data.talkTarget)}`}>Gaplaşdi</th>
                    <th scope="col" className="pb-2 pl-3 pr-5 text-right font-medium"><span className="sr-only">Amallar</span></th>
                  </tr>
                </thead>
                <tbody>
                  {data.operators.map((o) => {
                    const x = kpi?.ops.find((k) => k.id === o.id)
                    const t = kpi?.targets
                    return (
                      <tr key={o.id} className={cn('border-t border-slate-100', o.off && 'text-slate-400')}>
                        <th scope="row" className="py-2.5 pl-5 pr-3 text-left font-medium text-slate-900 whitespace-nowrap">
                          <button type="button" onClick={() => setOpenOp(o.id)} aria-haspopup="dialog" title="Oçiq lidlari va qöng‘iroqlari"
                            className="rounded-md text-left underline decoration-slate-300 underline-offset-4 hover:decoration-slate-700">{o.name}</button>
                          {o.supervisor && <span className="ml-2 rounded bg-slate-100 px-1.5 py-px text-xs font-medium text-slate-600">rahbar</span>}
                        </th>
                        <td className="py-2.5 px-3">
                          <button type="button" disabled={busy === `off-${o.id}`} onClick={() => void act(`off-${o.id}`, { action: 'day_off', employeeId: o.id, off: !o.off })}
                            aria-pressed={!o.off} title={o.off ? 'Bugun yöq — bosilsa işga qaytadi' : 'Işda — bosilsa «bugun yöq» böladi (lid tuşmaydi, muddat sanalmaydi)'}
                            className={cn('h-8 rounded-full px-3 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors',
                              o.off ? 'bg-slate-100 text-slate-600 hover:bg-slate-200' : 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200')}>
                            <span className={cn('h-1.5 w-1.5 rounded-full', o.off ? 'bg-slate-400' : 'bg-emerald-600')} aria-hidden="true" />
                            {o.off ? 'Bugun yöq' : 'Işda'}
                          </button>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-slate-900">{o.open}</td>
                        <td className="py-2.5 px-3 text-right"><Pill text={String(o.overdue)} t={o.overdue ? 'bad' : 'good'} /></td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-slate-900">{x ? x.leads : kpi ? 0 : '…'}</td>
                        <td className="py-2.5 px-3 text-right"><Pill text={x?.o1 != null ? waitText(x.o1) : ''} t={t ? tone(x?.o1 ?? null, t.o1, true) : null} /></td>
                        <td className="py-2.5 px-3 text-right"><Pill text={`${x?.o2}%`} t={t ? tone(x?.o2 ?? null, t.o2) : null} /></td>
                        <td className="py-2.5 px-3 text-right"><Pill text={`${x?.o3}%`} t={t ? tone(x?.o3 ?? null, t.o3) : null} /></td>
                        <td className="py-2.5 px-3 text-right"><Pill text={`${x?.o4}%`} t={t ? tone(x?.o4 ?? null, t.o4) : null} /></td>
                        <td className="py-2.5 px-3 text-right"><Pill text={`${x?.o5}%`} t={t ? tone(x?.o5 ?? null, t.o5) : null} /></td>
                        <td className="py-2.5 px-3 text-right"><Pill text={String(x?.o7 ?? 0)} t={t && kpi?.workDays ? tone(x?.o7 ?? 0, t.o7) : null} /></td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-slate-900">{x?.o8 ? mln(x.o8) : '—'}</td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className={cn('tabular-nums font-medium', o.talkMin >= data.talkTarget ? 'text-emerald-700' : 'text-slate-900')}>{hm(o.talkMin)}</span>
                          <span className="text-slate-400"> / {hm(data.talkTarget)}</span>
                          {o.talkNote && (
                            <span className="block max-w-[14rem] truncate text-xs text-slate-500" title={[o.talkNote.reason, o.talkNote.note].filter(Boolean).join(' — ')}>
                              Sabab: {o.talkNote.reason}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pl-3 pr-5 text-right">
                          <button type="button" disabled={!o.open} onClick={() => setMove(o)} title="Oçiq lidlarini boşqa operatorga ötkaziş"
                            className="h-8 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap hover:bg-slate-50 disabled:opacity-40">
                            <ArrowRightLeft className="w-3.5 h-3.5" aria-hidden="true" />Ötkaziş
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                  {data.operators.length === 0 && <tr><td colSpan={14} className="px-5 py-6 text-slate-500">Menejer yoki operator yöq.</td></tr>}
                </tbody>
                {kpi && data.operators.length > 1 && (
                  <tfoot>
                    <tr className="border-t border-slate-200 font-medium text-slate-900">
                      <th scope="row" className="py-2.5 pl-5 pr-3 text-left">Jami</th>
                      <td />
                      <td className="py-2.5 px-3 text-right tabular-nums">{data.operators.reduce((s, o) => s + o.open, 0)}</td>
                      <td className="py-2.5 px-3 text-right"><Pill text={String(data.live.overdue)} t={data.live.overdue ? 'bad' : 'good'} /></td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{kpi.total.leads}</td>
                      <td className="py-2.5 px-3 text-right"><Pill text={kpi.total.o1 != null ? waitText(kpi.total.o1) : ''} t={tone(kpi.total.o1, kpi.targets.o1, true)} /></td>
                      <td className="py-2.5 px-3 text-right"><Pill text={`${kpi.total.o2}%`} t={tone(kpi.total.o2, kpi.targets.o2)} /></td>
                      <td className="py-2.5 px-3 text-right"><Pill text={`${kpi.total.o3}%`} t={tone(kpi.total.o3, kpi.targets.o3)} /></td>
                      <td className="py-2.5 px-3 text-right"><Pill text={`${kpi.total.o4}%`} t={tone(kpi.total.o4, kpi.targets.o4)} /></td>
                      <td className="py-2.5 px-3 text-right"><Pill text={`${kpi.total.o5}%`} t={tone(kpi.total.o5, kpi.targets.o5)} /></td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-slate-500">{kpi.total.activity}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{kpi.total.o8 ? mln(kpi.total.o8) : '—'}</td>
                      <td colSpan={2} />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            <p className="mt-3 text-xs text-slate-400">
              Yaşil — maqsadda, sariq — maqsadning 80–100% i, qizil — past. Ustun nomiga sichqonçani olib borsangiz — qanday hisoblanişi va maqsadi çiqadi.
              Javob vaqti iş vaqti böyiça sanaladi (tunda kelgan lid ertalabdan). Jami qatorida biriktirilmagan lidlar ham bor.
              {!data.talkReady && ' Sabablar jadvali hali bazaga qöyilmagan.'}
            </p>
          </section>

          {/* 4. Oylik reja va prognoz */}
          {kpi && <PlanCard kpi={kpi} />}

          {/* 5. Bekor sabablari */}
          {kpi && <ReasonsCard r={kpi.reasons} />}

          {/* 6. Kutayotgan lidlar */}
          <section className={cn(CARD, 'xl:col-span-2')} aria-label="Yangi sörovda kutayotgan lidlar">
            <h2 className="text-base font-semibold text-slate-900">Yangi sörovda kutayotganlar <span className="font-normal text-slate-500">· {data.live.waitingCount}</span></h2>
            {data.live.waiting.length === 0 ? <p className="mt-3 text-sm text-slate-500">Kutayotgan lid yöq.</p> : (
              <ul className="mt-2 divide-y divide-slate-100 max-h-80 overflow-y-auto">
                {data.live.waiting.map((w) => (
                  <li key={w.id}>
                    <Link href={`/leads?lead=${w.id}`} className="flex items-center justify-between gap-4 py-2.5 text-sm hover:bg-slate-50 -mx-2 px-2 rounded-lg">
                      <span className="min-w-0">
                        <span className="font-medium tabular-nums text-slate-900">{title(w.title)}</span>
                        <span className={cn('ml-2', w.assignee ? 'text-slate-500' : 'text-amber-700')}>{w.assignee || 'biriktirilmagan'}</span>
                      </span>
                      <span className={cn('shrink-0 tabular-nums', w.min > data.live.limit ? 'font-semibold text-rose-700' : 'text-slate-600')}>{waitText(w.min)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 7. Oy voronkasi */}
          <section className={CARD} aria-label="Oy voronkasi">
            <h2 className="text-base font-semibold text-slate-900">Şu oy voronkasi</h2>
            <ol className="mt-4 space-y-3">
              {[
                { k: 'Kelgan lid', v: data.funnel.leads },
                { k: 'Boğlanildi', v: data.funnel.contacted },
                { k: 'Öylab köraman va keyin', v: data.funnel.thinking },
                { k: 'Jarayon', v: data.funnel.progress },
                { k: 'Buyurtma berdi', v: data.funnel.won },
              ].map((s) => (
                <li key={s.k}>
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="text-slate-700">{s.k}</span>
                    <span className="tabular-nums font-semibold text-slate-900">{s.v}
                      <span className="ml-2 font-normal text-slate-400">{data.funnel.leads ? `${Math.round((s.v / data.funnel.leads) * 100)}%` : ''}</span>
                    </span>
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div className="h-full rounded-full bg-[#373435]" style={{ width: `${data.funnel.leads ? Math.max(1, (s.v / data.funnel.leads) * 100) : 0}%` }} />
                  </div>
                </li>
              ))}
            </ol>
            <p className="mt-3 text-xs text-slate-400">Şu oyda kelgan lidlar, hozirgi bosqiçi böyiça. Bekor: {data.funnel.lost}.</p>
          </section>

          {/* 8. Rahbar KPI'si */}
          <section className={CARD} aria-label="Rahbar KPI">
            <h2 className="text-base font-semibold text-slate-900">Rahbar KPI <span className="font-normal text-slate-500">· {periodLabel.toLowerCase()}</span></h2>
            {!kpi ? <p className="mt-3 text-sm text-slate-500">Yuklanmoqda…</p> : (
              <dl className="mt-4 space-y-4">
                <div className="border-l-2 border-slate-200 pl-3">
                  <dd className="text-2xl font-semibold tracking-tight tabular-nums text-slate-900">{kpi.lead.t1 === null ? '—' : `${kpi.lead.t1}%`}</dd>
                  <dt className="text-sm text-slate-500">Jami konversiya: lid → buyurtma</dt>
                </div>
                <div className="border-l-2 border-slate-200 pl-3">
                  <dd className={cn('text-2xl font-semibold tracking-tight tabular-nums', kpi.lead.t2 ? 'text-rose-700' : 'text-slate-900')}>{kpi.lead.t2}</dd>
                  <dt className="text-sm text-slate-500">Yöqolayotgan lidlar: 24 soatdan beri boğlanilmagan (hozir)</dt>
                </div>
                <div className="border-l-2 border-slate-200 pl-3">
                  <dd className="text-2xl font-semibold tracking-tight tabular-nums text-slate-900">{kpi.lead.t5 ? mln(kpi.lead.t5) : '0'} <span className="text-base font-normal text-slate-400">mln söm</span></dd>
                  <dt className="text-sm text-slate-500">CRM lidlaridan sotuv</dt>
                </div>
              </dl>
            )}
          </section>

          {/* Admin: rahbar va maqsadlar */}
          {data.team.proposal && (
            <ProposalCard data={data} busy={busy === 'proposal'}
              onDecide={data.access.admin ? (ok) => void act('proposal', { action: ok ? 'proposal_accept' : 'proposal_reject' }) : undefined} />
          )}
          {(data.access.admin || data.access.supervisor) && (
            <TeamSettings key={JSON.stringify(data.team)} data={data} saving={busy === 'team'}
              onSave={(v) => act('team', data.access.admin ? { action: 'save_team', ...v } : { action: 'propose', kpi: v.kpi, talk_min: v.talk_min, note: v.note })} />
          )}
        </div>
      )}

      {/* Unutilgan lidlar (Sotuv 4): qayta bog'lanish o'tib ketgan va harakatsiz lidlar, menejer bo'yicha */}
      {data && <StaleLeads className={cn(CARD, 'mt-4')} />}

      {openOp && data && data.operators.some((o) => o.id === openOp) && (
        <OperatorDrawer op={data.operators.find((o) => o.id === openOp)!} k={kpi?.ops.find((x) => x.id === openOp)} targets={kpi?.targets}
          periodLabel={periodLabel} talkTarget={data.talkTarget} onClose={() => setOpenOp(null)} />
      )}

      {move && data && (
        <MoveDialog from={move} operators={data.operators.filter((o) => o.id !== move.id && !o.off)} busy={busy === 'move'}
          onClose={() => setMove(null)}
          onMove={async (to) => { if (await act('move', { action: 'reassign', from: move.id, to })) setMove(null) }} />
      )}
    </div>
  )
}

/**
 * Operator paneli (o'ngdan, lid oynasi harakati bilan): davr KPI'si, ochiq lidlari (eng uzoq kutayotgani tepada) va
 * qöng‘iroqlari (yozuvlar bilan). Lid bosilsa — Lidlar sahifasida ochiladi.
 */
function OperatorDrawer({ op, k, targets, periodLabel, talkTarget, onClose }: {
  op: Op; k?: OpKpi; targets?: Targets; periodLabel: string; talkTarget: number; onClose: () => void
}) {
  const { closing, close } = useSplitClose(onClose)
  const [tab, setTab] = useState<'leads' | 'calls'>('leads')
  const [leads, setLeads] = useState<Lead[] | null>(null)
  const [err, setErr] = useState(false)
  const [now] = useState(() => Date.now())
  useEffect(() => {
    let live = true
    fetch('/api/leads', { cache: 'no-store' })
      .then(async (r) => { if (!r.ok) throw new Error(); const j = await r.json(); applyStageConfig(j.stages); if (live) setLeads(j.leads as Lead[]) })
      .catch(() => { if (live) setErr(true) })
    return () => { live = false }
  }, [])
  const ORDER = ['new', 'no_answer', 'thinking', 'in_progress']
  const mine = (leads || []).filter((l) => (l as any).assigned_to === op.id && ORDER.includes(l.stage))
    .sort((a, b) => ORDER.indexOf(a.stage) - ORDER.indexOf(b.stage) || String(a.created_at).localeCompare(String(b.created_at)))
  const stats: { k: string; v: string; t: Tone }[] = [
    { k: 'Oçiq lid', v: String(op.open), t: null },
    { k: 'Kechikkan', v: String(op.overdue), t: op.overdue ? 'bad' : 'good' },
    { k: `Javob · ${periodLabel.toLowerCase()}`, v: k?.o1 != null ? waitText(k.o1) : '—', t: targets ? tone(k?.o1 ?? null, targets.o1, true) : null },
    { k: 'Boğlaniş', v: k?.o3 != null ? `${k.o3}%` : '—', t: targets ? tone(k?.o3 ?? null, targets.o3) : null },
    { k: 'Lid → Jarayon', v: k?.o4 != null ? `${k.o4}%` : '—', t: targets ? tone(k?.o4 ?? null, targets.o4) : null },
    { k: 'Bugun gaplaşdi', v: `${hm(op.talkMin)} / ${hm(talkTarget)}`, t: op.talkMin >= talkTarget ? 'good' : null },
  ]
  const TONE: Record<string, string> = { good: 'text-emerald-700', mid: 'text-amber-700', bad: 'text-rose-700' }
  return (
    <MotionProvider>
      <Modal isOpen onClose={close}
        contentClassName="fixed inset-y-0 right-0 w-[min(100vw,max(46rem,50vw))] max-w-none max-h-none h-full rounded-none shadow-none bg-transparent overflow-visible !animate-none">
        <m.section aria-label={op.name} className="h-full bg-white border-l border-slate-200 flex flex-col"
          initial={{ x: '100%' }} animate={{ x: closing ? '100%' : '0%' }} transition={closing ? EXIT_T : ENTER_T}>
          <div className={cn(SPLIT_HEAD_H, 'shrink-0 flex items-center justify-between gap-6 px-8 border-b border-slate-100')}>
            <div className="min-w-0">
              <h2 className="text-lg font-semibold tracking-tight text-slate-900 truncate">{op.name}</h2>
              <p className="mt-0.5 text-sm text-slate-500">{op.off ? 'Bugun yöq' : 'Işda'}{op.supervisor ? ' · rahbar' : ''}</p>
            </div>
            <button type="button" onClick={close} aria-label="Yopiş"
              className="h-10 w-10 shrink-0 rounded-lg inline-flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors">
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
          <div className="shrink-0 px-8 pt-5 pb-4 border-b border-slate-100">
            <dl className="grid grid-cols-3 gap-x-6 gap-y-4">
              {stats.map((x) => (
                <div key={x.k} className="min-w-0">
                  <dd className={cn('text-xl font-semibold tracking-tight tabular-nums', (x.t && TONE[x.t]) || 'text-slate-900')}>{x.v}</dd>
                  <dt className="mt-0.5 text-sm text-slate-500">{x.k}</dt>
                </div>
              ))}
            </dl>
            {op.talkNote && <p className="mt-3 text-sm text-slate-600">Bugungi sabab: <span className="font-medium text-slate-900">{op.talkNote.reason}</span>{op.talkNote.note ? ` — ${op.talkNote.note}` : ''}</p>}
            <div role="tablist" aria-label={op.name} className="mt-5 inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              {([['leads', `Oçiq lidlar · ${leads ? mine.length : op.open}`], ['calls', 'Qöng‘iroqlar']] as const).map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                  className={cn('h-9 px-4 rounded-md text-sm font-medium transition-colors', tab === id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900')}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto px-8 py-5">
            {tab === 'calls' ? <EmployeeCalls ids={[op.id]} /> : err ? (
              <p role="alert" className="text-sm text-rose-700">Lidlar yuklanmadi.</p>
            ) : leads === null ? (
              <p className="text-sm text-slate-500">Yuklanmoqda…</p>
            ) : mine.length === 0 ? (
              <p className="text-sm text-slate-500">Oçiq lidi yöq.</p>
            ) : (
              <ul className="-mx-3 divide-y divide-slate-100">
                {mine.map((l) => (
                  <li key={l.id}>
                    <Link href={`/leads?lead=${l.id}`} className="flex items-center justify-between gap-4 rounded-lg px-3 py-2.5 text-sm hover:bg-slate-50">
                      <span className="min-w-0">
                        <span className="block truncate font-medium tabular-nums text-slate-900">{leadName(l) || leadTitle(l)}</span>
                        <span className="block truncate text-xs text-slate-500">{leadName(l) ? `${leadTitle(l)} · ` : ''}{l.source || ''}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className={cn('block text-xs font-semibold', l.stage === 'new' ? 'text-rose-700' : 'text-slate-700')}>{stageLabelOfLead(l)}</span>
                        <span className="block text-xs tabular-nums text-slate-400">{l.created_at ? ago(l.created_at, now) : ''}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </m.section>
      </Modal>
    </MotionProvider>
  )
}

function Stat({ label, value, sub, tone: t }: { label: string; value: number; sub?: string; tone?: 'ok' | 'bad' | 'warn' | 'good' }) {
  return (
    <div className="border-l-2 border-slate-200 pl-3">
      <dd className={cn('text-3xl font-semibold tracking-tight tabular-nums', t === 'bad' ? 'text-rose-700' : t === 'warn' ? 'text-amber-700' : t === 'good' ? 'text-emerald-700' : 'text-slate-900')}>{value}</dd>
      <dt className="mt-0.5 text-sm text-slate-500">{label}</dt>
      {sub && <p className={cn('text-xs', t === 'bad' ? 'text-rose-700' : 'text-slate-400')}>{sub}</p>}
    </div>
  )
}

/** Oylik reja: bajarilish, hozirgi sur'at bilan oy oxiriga prognoz, qatorlar bo'yicha (rahbar faqat ko'radi) */
function PlanCard({ kpi }: { kpi: Kpi }) {
  const p = kpi.plan
  const done = p.plan ? Math.round((p.fact / p.plan) * 100) : null
  const fc = p.plan ? Math.round((p.forecast / p.plan) * 100) : null
  const t = fc === null ? null : fc >= 100 ? 'good' : fc >= 80 ? 'mid' : 'bad'
  return (
    <section className={cn(CARD, 'xl:col-span-2')} aria-label="Oylik reja">
      <h2 className="text-base font-semibold text-slate-900">Oylik reja <span className="font-normal text-slate-500">· {p.passed} / {p.workDays} iş kuni ötdi</span></h2>
      <dl className="mt-4 grid grid-cols-3 gap-4">
        <div className="border-l-2 border-slate-200 pl-3">
          <dd className="text-2xl font-semibold tracking-tight tabular-nums text-slate-900">{mln(p.fact)} <span className="text-base font-normal text-slate-400">/ {p.plan ? mln(p.plan) : '—'}</span></dd>
          <dt className="text-sm text-slate-500">Fakt / reja, mln söm</dt>
        </div>
        <div className="border-l-2 border-slate-200 pl-3">
          <dd className="text-2xl font-semibold tracking-tight tabular-nums text-slate-900">{done === null ? '—' : `${done}%`}</dd>
          <dt className="text-sm text-slate-500">Bajarildi</dt>
        </div>
        <div className="border-l-2 border-slate-200 pl-3">
          <dd className={cn('text-2xl font-semibold tracking-tight tabular-nums', t === 'good' ? 'text-emerald-700' : t === 'mid' ? 'text-amber-700' : t === 'bad' ? 'text-rose-700' : 'text-slate-900')}>
            {mln(p.forecast)}{fc !== null && <span className="ml-2 text-base font-medium">{fc}%</span>}
          </dd>
          <dt className="text-sm text-slate-500">Oy oxiriga prognoz, mln</dt>
        </div>
      </dl>
      {p.plan > 0 && (
        <div className="mt-4 relative h-2.5 rounded-full bg-slate-100" role="img" aria-label={`Bajarildi ${done}%, prognoz ${fc}%`}>
          <div className="absolute inset-y-0 left-0 rounded-full bg-slate-300" style={{ width: `${Math.min(100, fc || 0)}%` }} />
          <div className="absolute inset-y-0 left-0 rounded-full bg-[#373435]" style={{ width: `${Math.min(100, done || 0)}%` }} />
        </div>
      )}
      <table className="mt-4 w-full text-sm">
        <thead>
          <tr className="text-slate-500">
            <th scope="col" className="pb-2 text-left font-medium">Qator</th>
            <th scope="col" className="pb-2 text-right font-medium">Reja</th>
            <th scope="col" className="pb-2 text-right font-medium">Fakt</th>
            <th scope="col" className="pb-2 text-right font-medium">Bajarildi</th>
          </tr>
        </thead>
        <tbody>
          {p.rows.map((r) => {
            const d = r.plan ? Math.round((r.fact / r.plan) * 100) : null
            // Kutilgan sur'at: o'tgan ish kunlari ulushi
            const pace = p.workDays ? (p.passed / p.workDays) * 100 : 0
            return (
              <tr key={r.id ?? 'none'} className="border-t border-slate-100">
                <th scope="row" className="py-2 text-left font-medium text-slate-900">
                  {r.name}{r.test && <span className="ml-2 rounded bg-amber-100 px-1.5 py-px text-xs font-semibold text-amber-800">sinov</span>}
                </th>
                <td className="py-2 text-right tabular-nums">{r.plan ? mln(r.plan) : '—'}</td>
                <td className="py-2 text-right tabular-nums">{r.fact ? mln(r.fact) : '—'}</td>
                <td className="py-2 text-right"><Pill text={`${d}%`} t={d === null ? null : tone(d, pace)} /></td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-slate-400">Prognoz — hozirgi kunlik sur'at oy oxirigaça saqlansa. Qator rangi — şu kungaça kutilgan sur'atga nisbatan. Rejani admin Analitikada özgartiradi.</p>
    </section>
  )
}

/** Bekor sabablari: shu oy va o'tgan oy yonma-yon; «narx» 40% dan oshsa — ogohlantirish */
function ReasonsCard({ r }: { r: Kpi['reasons'] }) {
  const share = (n: number, total: number) => (total ? Math.round((n / total) * 100) : 0)
  const price = r.rows.find((x) => /narx|qimmat/i.test(x.name))
  const warn = price && r.total >= 5 && share(price.now, r.total) > 40
  return (
    <section className={cn(CARD, 'xl:col-span-2')} aria-label="Bekor sabablari">
      <h2 className="text-base font-semibold text-slate-900">Bekor sabablari <span className="font-normal text-slate-500">· {monthName(r.month)} va {monthName(r.prevMonth)}</span></h2>
      {warn && <p role="status" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-800">«{price!.name}» — bekorlarning {share(price!.now, r.total)}% i. Narx taklifini körib çiqiş kerak.</p>}
      {r.rows.length === 0 ? <p className="mt-3 text-sm text-slate-500">Bu ikki oyda bekor bölgan lid yöq.</p> : (
        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className="text-slate-500">
              <th scope="col" className="pb-2 text-left font-medium">Sabab</th>
              <th scope="col" className="pb-2 text-right font-medium">{monthName(r.month)} · {r.total}</th>
              <th scope="col" className="pb-2 text-right font-medium">{monthName(r.prevMonth)} · {r.prevTotal}</th>
              <th scope="col" className="pb-2 text-right font-medium" title="Uluş özgarişi, foiz punktida">Özgariş</th>
            </tr>
          </thead>
          <tbody>
            {r.rows.map((x) => {
              const a = share(x.now, r.total), b = share(x.prev, r.prevTotal)
              const d = a - b
              return (
                <tr key={x.name} className="border-t border-slate-100">
                  <th scope="row" className="py-2 text-left font-medium text-slate-900">{x.name}</th>
                  <td className="py-2 text-right tabular-nums text-slate-900">{x.now}<span className="ml-2 text-slate-400">{a}%</span></td>
                  <td className="py-2 text-right tabular-nums text-slate-600">{x.prev}<span className="ml-2 text-slate-400">{b}%</span></td>
                  <td className={cn('py-2 text-right tabular-nums', !r.prevTotal || d === 0 ? 'text-slate-400' : d > 0 ? 'text-rose-700' : 'text-emerald-700')}>
                    {!r.prevTotal ? '—' : d === 0 ? '0' : `${d > 0 ? '+' : '−'}${Math.abs(d)}`}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      <p className="mt-3 text-xs text-slate-400">Lid kelgan oyi böyiça. Özgariş — sabab uluşining ötgan oyga nisbatan farqi (foiz punkti).</p>
    </section>
  )
}

function MoveDialog({ from, operators, busy, onClose, onMove }: { from: Op; operators: Op[]; busy: boolean; onClose: () => void; onMove: (to: string) => void }) {
  const [to, setTo] = useState('')
  return (
    <Modal isOpen onClose={onClose} contentClassName="max-w-md bg-white overflow-visible">
      <div className="px-6 py-5">
        <h2 className="text-lg font-semibold tracking-tight text-slate-900">Lidlarni ötkaziş</h2>
        <p className="mt-1 text-sm text-slate-600">{from.name}ning <b className="tabular-nums">{from.open}</b> ta oçiq lidi tanlangan operatorga ötadi. Yopilgan lidlar özida qoladi.</p>
        <div className="mt-4">
          <SelectMenu value={to} onChange={setTo} ariaLabel="Qabul qiluvçi operator"
            options={[{ value: '', label: 'Operatorni tanlang' }, ...operators.map((o) => ({ value: o.id, label: `${o.name} · ${o.open} oçiq` }))]} />
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="h-10 px-4 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100">Bekor</button>
          <button type="button" disabled={!to || busy} onClick={() => onMove(to)}
            className="h-10 px-4 rounded-lg bg-slate-900 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-2">
            {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}Ötkaziş
          </button>
        </div>
      </div>
    </Modal>
  )
}

const KPI_FIELDS: { k: keyof Targets; label: string; unit: string }[] = [
  { k: 'o1', label: 'Birinçi javob', unit: 'daq, köpi bilan' },
  { k: 'o2', label: 'SLA', unit: '%, kamida' },
  { k: 'o3', label: 'Boğlaniş', unit: '%, kamida' },
  { k: 'o4', label: 'Lid → Jarayon', unit: '%, kamida' },
  { k: 'o5', label: 'Öylab → Jarayon', unit: '%, kamida' },
  { k: 'o7', label: 'Kunlik faollik', unit: 'ta, kamida' },
]

/** Rahbarning maqsad taklifi: nima o'zgaradi (hozirgi → taklif). Admin tasdiqlaydi yoki rad etadi; rahbar faqat ko'radi */
function ProposalCard({ data, busy, onDecide }: { data: Data; busy: boolean; onDecide?: (ok: boolean) => void }) {
  const p = data.team.proposal!
  const rows = [
    ...(p.talk_min !== data.team.talk_min ? [{ label: 'Kunlik gaplaşiş, daq', from: data.team.talk_min, to: p.talk_min }] : []),
    ...KPI_FIELDS.filter((f) => p.kpi[f.k] !== data.team.kpi[f.k]).map((f) => ({ label: `${f.label}, ${f.unit.split(',')[0]}`, from: data.team.kpi[f.k], to: p.kpi[f.k] })),
  ]
  return (
    <section className={cn(CARD, 'xl:col-span-4 border-amber-300 bg-amber-50')} aria-label="Maqsad taklifi">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900">Maqsad taklifi <span className="font-normal text-slate-600">· {p.by_name || 'rahbar'}, {p.at.slice(8, 10)}.{p.at.slice(5, 7)}</span></h2>
          {p.note && <p className="mt-1 text-sm text-slate-700">{p.note}</p>}
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1.5 text-sm text-slate-800">
            {rows.map((r) => (
              <li key={r.label}>{r.label}: <span className="tabular-nums text-slate-500 line-through">{r.from}</span> → <b className="tabular-nums">{r.to}</b></li>
            ))}
            {rows.length === 0 && <li className="text-slate-600">Taklif hozirgi maqsadlar bilan bir xil.</li>}
          </ul>
        </div>
        {onDecide ? (
          <div className="flex shrink-0 gap-2">
            <button type="button" disabled={busy} onClick={() => onDecide(false)} className="h-10 px-4 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40">Rad etiş</button>
            <button type="button" disabled={busy} onClick={() => onDecide(true)} className="h-10 px-4 rounded-lg bg-slate-900 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-2">
              {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}Tasdiqlaş
            </button>
          </div>
        ) : <p className="shrink-0 text-sm font-medium text-amber-900">Admin tasdig‘ini kutmoqda</p>}
      </div>
    </section>
  )
}

function TeamSettings({ data, saving, onSave }: { data: Data; saving: boolean; onSave: (v: { supervisors: string[]; talk_min: number; kpi: Targets; note: string }) => void }) {
  const admin = data.access.admin
  const [note, setNote] = useState('')
  const [sup, setSup] = useState(data.team.supervisors[0] || '')
  const [talk, setTalk] = useState(String(data.team.talk_min))
  const [kpi, setKpi] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(data.team.kpi).map(([k, v]) => [k, String(v)])))
  const num = (s: string, max: number) => { const n = Math.floor(Number(s)); return s.trim() !== '' && Number.isFinite(n) && n >= 0 && n <= max ? n : NaN }
  const n = num(talk, 600)
  const vals = Object.fromEntries(KPI_FIELDS.map((f) => [f.k, num(kpi[f.k] ?? '', 1000)])) as Record<keyof Targets, number>
  const ok = !Number.isNaN(n) && KPI_FIELDS.every((f) => !Number.isNaN(vals[f.k]))
  const dirty = sup !== (data.team.supervisors[0] || '') || n !== data.team.talk_min || KPI_FIELDS.some((f) => vals[f.k] !== data.team.kpi[f.k])
  const INPUT = 'h-10 w-24 rounded-lg border bg-white px-3 text-sm tabular-nums'
  return (
    <section className={cn(CARD, 'xl:col-span-4')} aria-label="Jamoa sozlamasi">
      <h2 className="text-base font-semibold text-slate-900">
        {admin ? 'Sozlama' : 'Maqsad taklifi'} <span className="font-normal text-slate-500">· {admin ? 'faqat admin özgartiradi' : 'siz taklif qilasiz, admin tasdiqlaydi'}</span>
      </h2>
      <div className="mt-4 flex flex-wrap items-end gap-x-5 gap-y-4">
        <div className={cn('w-64', !admin && 'hidden')}>
          <p className="mb-1.5 text-sm font-medium text-slate-800">Call center rahbari</p>
          <SelectMenu value={sup} onChange={setSup} ariaLabel="Call center rahbari"
            options={[{ value: '', label: 'Tanlanmagan' }, ...(data.staff || data.operators.map((o) => ({ id: o.id, name: o.name }))).map((o) => ({ value: o.id, label: o.name }))]} />
        </div>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-slate-800">Kunlik gaplaşiş <span className="font-normal text-slate-400">daq</span></span>
          <input value={talk} onChange={(e) => setTalk(e.target.value)} inputMode="numeric" aria-invalid={Number.isNaN(n)}
            className={cn(INPUT, Number.isNaN(n) ? 'border-rose-400' : 'border-slate-200')} />
        </label>
        {KPI_FIELDS.map((f) => (
          <label key={f.k} className="block">
            <span className="mb-1.5 block text-sm font-medium text-slate-800">{f.label} <span className="font-normal text-slate-400">{f.unit}</span></span>
            <input value={kpi[f.k] ?? ''} onChange={(e) => setKpi((s) => ({ ...s, [f.k]: e.target.value }))} inputMode="numeric" aria-invalid={Number.isNaN(vals[f.k])}
              className={cn(INPUT, Number.isNaN(vals[f.k]) ? 'border-rose-400' : 'border-slate-200')} />
          </label>
        ))}
        {!admin && (
          <label className="block grow basis-72">
            <span className="mb-1.5 block text-sm font-medium text-slate-800">Izoh <span className="font-normal text-slate-400">nega özgartiriş kerak</span></span>
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Masalan: lidlar köpaydi, 15 daqiqaga ulgurmayapmiz"
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm" />
          </label>
        )}
        <button type="button" disabled={!dirty || !ok || saving}
          onClick={() => onSave({ supervisors: sup ? [sup] : [], talk_min: n, kpi: { ...data.team.kpi, ...vals }, note })}
          className="h-10 px-4 rounded-lg bg-slate-900 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-2">
          {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}{admin ? 'Saqlaş' : 'Taklif yuboriş'}
        </button>
      </div>
      <p className="mt-3 text-xs text-slate-400">
        {admin
          ? 'Rahbar öz rolida qoladi; unga şu panel oçiladi, hamma lidlar va yozişmalar körinadi, lidni boşqa operatorga ötkaza oladi. Maqsadlar jadvaldagi ranglarni belgilaydi. Moliya va reja sozlamalari rahbarga oçilmaydi.'
          : 'Raqamlarni özgartirib «Taklif yuboriş»ni bosing — admin tasdiqlagaç kuçga kiradi. Ungaça jadval hozirgi maqsadlar böyiça ranglanadi.'}
      </p>
    </section>
  )
}
