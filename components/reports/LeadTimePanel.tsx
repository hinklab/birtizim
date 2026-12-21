'use client'

// Sozlamalar → Muddatlar (admin, menejer). Buyurtma yaratilgandan «Tayyor»gacha ketgan vaqt va muddatga ulgurish.
// Faqat o'qiydi: GET /api/reports/lead-time (hisob — lib/orders/leadStats.ts). HOLAT.md 6.2, M5.

import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { DateInput, plusDaysTashkent, todayTashkent } from '@/components/ui/date-input'
import { LoadError } from '@/components/ui/load-error'
import { cn } from '@/lib/utils'
import type { LeadDist, LeadPeriod, LeadReport, LeadSegmentKey } from '@/lib/orders/leadStats'

type Report = LeadReport & { from: string; to: string }

const BLOCK = 'rounded-xl border border-slate-200 bg-white overflow-hidden'
const HEAD = 'px-5 py-3 bg-slate-50/80 border-b border-slate-200'
const TITLE = 'text-base font-semibold text-slate-900'
const TH = 'px-3 py-2 text-left text-xs font-semibold text-slate-500 whitespace-nowrap'
const TD = 'px-3 py-2.5 text-sm text-slate-800 tabular-nums whitespace-nowrap'
const DATE = 'h-9 w-[calc(168*var(--px))] px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 tabular-nums'
const CHIP = 'h-9 px-3 rounded-lg border text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-slate-300'
const chip = (on: boolean) => cn(CHIP, on ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50')

const SEGMENT_LABEL: Record<LeadSegmentKey, string> = {
  design: 'Qabul → Dizayn TY',
  toPrint: 'Dizayn TY → Bosma',
  print: 'Bosma → Bosmadan keyingi',
  postpress: 'Bosmadan keyingi → Tayyor',
  printQueue: 'Bosma PDF: navbat (bosmaga kirdi → fayl olindi)',
  printWork: 'Bosma PDF: iş (fayl olindi → Bajarildi)',
}
const CUTOFF_LABEL = { before12: '12:00 gaça', '12to15': '12:00–15:00', after15: '15:00 dan keyin' } as const
const WEEKDAY = ['Ya', 'Du', 'Se', 'Ço', 'Pa', 'Ju', 'Şa']
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** Ish soati: 1 soatdan kam — daqiqada */
function hours(n: number | null | undefined): string {
  if (n == null) return '—'
  if (n < 1) return `${Math.round(n * 60)} daq`
  return `${String(Math.round(n * 10) / 10).replace('.', ',')} soat`
}
const dm = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`
const dayLabel = (key: string) => `${dm(key)} · ${WEEKDAY[new Date(`${key}T00:00:00Z`).getUTCDay()]}`
const weekLabel = (key: string) => `${dm(key)} – ${dm(new Date(Date.parse(`${key}T00:00:00Z`) + 6 * 86_400_000).toISOString())}`
/** ISO vaqt → "27.11 15:40" (Toshkent) */
function dateTime(iso: string | null): string {
  if (!iso) return '—'
  const s = new Date(Date.parse(iso) + 5 * 3600_000).toISOString()
  return `${dm(s)} ${s.slice(11, 16)}`
}
const pctTone = (p: number | null) => (p == null ? 'text-slate-400' : p >= 85 ? 'text-emerald-700' : p >= 60 ? 'text-amber-700' : 'text-rose-700')
const pctBar = (p: number | null) => (p == null ? 'bg-slate-300' : p >= 85 ? 'bg-emerald-500' : p >= 60 ? 'bg-amber-500' : 'bg-rose-500')

function Tile({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
      <p className="text-sm text-slate-500">{label}</p>
      <p className={cn('mt-1 text-2xl font-semibold tracking-tight tabular-nums', tone || 'text-slate-900')}>{value}</p>
      {note && <p className="mt-1 text-xs text-slate-500">{note}</p>}
    </div>
  )
}

function DistCells({ d }: { d: LeadDist }) {
  return (
    <>
      <td className={cn(TD, 'text-right text-slate-500')}>{d.n}</td>
      <td className={cn(TD, 'text-right font-medium')}>{hours(d.p50)}</td>
      <td className={cn(TD, 'text-right')}>{hours(d.p75)}</td>
      <td className={cn(TD, 'text-right')}>{hours(d.p90)}</td>
    </>
  )
}

export function LeadTimePanel() {
  const [from, setFrom] = useState(() => plusDaysTashkent(-29))
  const [to, setTo] = useState(() => todayTashkent())
  const [endHour, setEndHour] = useState<18 | 19>(18)
  const [by, setBy] = useState<'day' | 'week' | null>(null)
  const [data, setData] = useState<Report | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadErr, setLoadErr] = useState('')
  const reqRef = useRef(0)

  const valid = DATE_RE.test(from) && DATE_RE.test(to) && from <= to
  const load = useCallback(async () => {
    if (!valid) return
    const id = ++reqRef.current
    setLoading(true)
    setLoadErr('')
    try {
      const r = await fetch(`/api/reports/lead-time?from=${from}&to=${to}&end=${endHour}`, { cache: 'no-store' })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      if (id === reqRef.current) setData(j as Report)
    } catch (e: any) {
      if (id === reqRef.current) setLoadErr(e?.message || 'Yuklanmadi')
    } finally {
      if (id === reqRef.current) setLoading(false)
    }
  }, [from, to, endHour, valid])
  useEffect(() => { void load() }, [load])

  const today = todayTashkent()
  const ranges = [
    { label: '7 kun', from: plusDaysTashkent(-6) },
    { label: '30 kun', from: plusDaysTashkent(-29) },
    { label: 'Bu oy', from: `${today.slice(0, 8)}01` },
  ]
  const mode = by ?? ((data?.days.length ?? 0) > 14 ? 'week' : 'day')
  const periods: LeadPeriod[] = data ? (mode === 'week' ? data.weeks : data.days) : []
  const empty = Boolean(data) && data!.counts.orders === 0

  return (
    <div className="space-y-4">
      <section className={BLOCK}>
        <div className={cn(HEAD, 'flex flex-wrap items-center justify-between gap-3')}>
          <div className="min-w-0">
            <h2 className={TITLE}>Muddatlar</h2>
            <p className="mt-0.5 text-sm text-slate-500">Buyurtma yaratilgandan «Tayyor»gaça ketgan iş vaqti va muddatga ulguriş. Oraliq — yaratilgan sana böyiça.</p>
          </div>
          {loading && <Loader2 className="w-4 h-4 animate-spin text-slate-400" aria-label="Yuklanmoqda" />}
        </div>
        <div className="px-6 py-4 flex flex-wrap items-end gap-x-6 gap-y-3">
          <div>
            <p className="mb-1.5 text-xs font-medium text-slate-500">Oraliq</p>
            <div className="flex flex-wrap items-center gap-2">
              <DateInput value={from} onChange={setFrom} max={to || today} aria-label="Oraliq boşi" className={DATE} />
              <span className="text-slate-400" aria-hidden="true">–</span>
              <DateInput value={to} onChange={setTo} min={from || undefined} max={today} aria-label="Oraliq oxiri" className={DATE} />
              {ranges.map((r) => (
                <button key={r.label} type="button" className={chip(from === r.from && to === today)} aria-pressed={from === r.from && to === today}
                  onClick={() => { setFrom(r.from); setTo(today) }}>
                  {r.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-xs font-medium text-slate-500">Iş kuni</p>
            <div className="flex items-center gap-2" role="group" aria-label="Iş kuni soatlari">
              {([18, 19] as const).map((h) => (
                <button key={h} type="button" className={chip(endHour === h)} aria-pressed={endHour === h} onClick={() => setEndHour(h)}>9:00–{h}:00</button>
              ))}
            </div>
          </div>
        </div>
        {loadErr && <div className="px-6 pb-4"><LoadError message={`Hisobot yuklanmadi: ${loadErr}`} stale={Boolean(data)} onRetry={load} /></div>}
        {!data && !loadErr && (
          <p className="px-6 pb-6 flex items-center gap-2 text-sm text-slate-500"><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Yuklanmoqda…</p>
        )}
        {empty && !loadErr && <p className="px-6 pb-6 text-sm text-slate-500">Bu oraliqda yaratilgan buyurtma yöq. Oraliqni kengaytiring.</p>}
      </section>

      {data && !empty && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <Tile
              label="Vaqtida tayyor bölgan"
              value={data.onTime.pct == null ? '—' : `${data.onTime.pct}%`}
              tone={pctTone(data.onTime.pct)}
              note={`${data.onTime.due} ta tayyor buyurtmadan ${data.onTime.onTime} tasi muddatidan oldin · maqsad 85%`}
            />
            <Tile
              label="Tayyorgaça ketgan vaqt (yarmi)"
              value={hours(data.toReady.p50)}
              note={`4 tadan 3 tasi — ${hours(data.toReady.p75)} gaça · 10 tadan 9 tasi — ${hours(data.toReady.p90)} gaça`}
            />
            <Tile
              label="Keçikiş (yarmi)"
              value={data.late.n ? hours(data.late.p50) : '—'}
              note={data.late.n ? `${data.late.n} ta buyurtma keçikkan · 10 tadan 9 tasi — ${hours(data.late.p90)} gaça` : 'Keçikkan buyurtma yöq'}
            />
            <Tile
              label="Hali tayyor emas"
              value={String(data.counts.open)}
              tone={data.counts.openOverdue ? 'text-rose-700' : undefined}
              note={data.counts.openOverdue ? `${data.counts.openOverdue} tasining muddati ötib ketgan` : `Jami ${data.counts.orders} ta buyurtmadan`}
            />
          </div>

          <section className={BLOCK}>
            <div className={cn(HEAD, 'flex flex-wrap items-center justify-between gap-3')}>
              <h2 className={TITLE}>{mode === 'week' ? 'Haftalar böyiça' : 'Kunlar böyiça'}</h2>
              <div className="flex items-center gap-2" role="group" aria-label="Guruhlaş">
                <button type="button" className={chip(mode === 'day')} aria-pressed={mode === 'day'} onClick={() => setBy('day')}>Kun</button>
                <button type="button" className={chip(mode === 'week')} aria-pressed={mode === 'week'} onClick={() => setBy('week')}>Hafta</button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[calc(640*var(--px))]">
                <thead>
                  <tr className="border-b border-slate-200">
                    <th className={cn(TH, 'pl-6')}>{mode === 'week' ? 'Hafta' : 'Yaratilgan kun'}</th>
                    <th className={cn(TH, 'text-right')}>Buyurtma</th>
                    <th className={cn(TH, 'text-right')}>Tayyor</th>
                    <th className={TH}>Vaqtida</th>
                    <th className={cn(TH, 'text-right')}>Tayyorgaça (yarmi)</th>
                    <th className={cn(TH, 'text-right pr-6')}>Keçikiş (yarmi)</th>
                  </tr>
                </thead>
                <tbody>
                  {periods.map((p) => (
                    <tr key={p.key} className="border-b border-slate-100 last:border-0">
                      <td className={cn(TD, 'pl-6 font-medium')}>{mode === 'week' ? weekLabel(p.key) : dayLabel(p.key)}</td>
                      <td className={cn(TD, 'text-right')}>{p.created}</td>
                      <td className={cn(TD, 'text-right')}>{p.ready}</td>
                      <td className={TD}>
                        {p.due ? (
                          <span className="inline-flex items-center gap-2.5">
                            <span className="h-1.5 w-20 rounded-full bg-slate-100 overflow-hidden" aria-hidden="true">
                              <span className={cn('block h-full rounded-full', pctBar(p.pct))} style={{ width: `${p.pct ?? 0}%` }} />
                            </span>
                            <span className={cn('font-semibold', pctTone(p.pct))}>{p.pct}%</span>
                            <span className="text-slate-500">{p.onTime}/{p.due}</span>
                          </span>
                        ) : <span className="text-slate-400">—</span>}
                      </td>
                      <td className={cn(TD, 'text-right')}>{hours(p.p50)}</td>
                      <td className={cn(TD, 'text-right pr-6')}>{hours(p.lateP50)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className={BLOCK}>
            <div className={HEAD}>
              <h2 className={TITLE}>Bosqiçlar</h2>
              <p className="mt-0.5 text-sm text-slate-500">Har bosqiçda ketgan iş vaqti: buyurtmalarning yarmi, 4 tadan 3 tasi va 10 tadan 9 tasi şu vaqtgaça ötgan.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[calc(640*var(--px))]">
                <thead>
                  <tr className="border-b border-slate-200">
                    <th className={cn(TH, 'pl-6')}>Bosqiç</th>
                    <th className={cn(TH, 'text-right')}>Buyurtma</th>
                    <th className={cn(TH, 'text-right')}>Yarmi</th>
                    <th className={cn(TH, 'text-right')}>4 tadan 3 tasi</th>
                    <th className={cn(TH, 'text-right pr-6')}>10 tadan 9 tasi</th>
                  </tr>
                </thead>
                <tbody>
                  {data.segments.map((s) => (
                    <tr key={s.key} className="border-b border-slate-100 last:border-0">
                      <td className={cn(TD, 'pl-6 whitespace-normal', s.key.startsWith('printQ') || s.key === 'printWork' ? 'pl-10 text-slate-600' : 'font-medium')}>{SEGMENT_LABEL[s.key]}</td>
                      <DistCells d={s} />
                    </tr>
                  ))}
                  <tr className="border-t border-slate-200 bg-slate-50/60">
                    <td className={cn(TD, 'pl-6 font-semibold')}>Jami: yaratilgandan Tayyorgaça</td>
                    <DistCells d={data.toReady} />
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 space-y-1.5 text-sm text-slate-600">
              <p>
                <span className="font-medium text-slate-800">Bosmaga kirgan soat → şu kuni bosmadan çiqqan: </span>
                {data.printCutoff.map((c, i) => (
                  <span key={c.key}>{i > 0 && ' · '}{CUTOFF_LABEL[c.key]} — <span className="tabular-nums">{c.sameDay}/{c.total}</span></span>
                ))}
              </p>
              {data.counts.rework > 0 && (
                <p>
                  <span className="font-medium text-slate-800">Orqaga qaytgan buyurtmalar (masalan «Muammo bor» bilan dizaynerga): </span>
                  {data.counts.rework} ta — vaqtida {data.reworkOnly.onTime.pct ?? '—'}%, yarmi {hours(data.reworkOnly.toReady.p50)}.
                  {' '}Qaytmaganlar — vaqtida {data.noRework.onTime.pct ?? '—'}%, yarmi {hours(data.noRework.toReady.p50)}.
                </p>
              )}
            </div>
          </section>

          <section className={BLOCK}>
            <div className={HEAD}>
              <h2 className={TITLE}>Eng köp keçikkan buyurtmalar</h2>
              <p className="mt-0.5 text-sm text-slate-500">Keçikiş — muddatdan keyin ötgan iş vaqti. Bekor qilingan buyurtmalar hisobga kirmaydi.</p>
            </div>
            {data.topLate.length === 0 ? (
              <p className="px-6 py-5 text-sm text-slate-500">Bu oraliqda keçikkan buyurtma yöq.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[calc(760*var(--px))]">
                  <thead>
                    <tr className="border-b border-slate-200">
                      <th className={cn(TH, 'pl-6')}>Buyurtma</th>
                      <th className={TH}>Mijoz</th>
                      <th className={TH}>Kitob</th>
                      <th className={TH}>Muddat</th>
                      <th className={TH}>Tayyor bölgan</th>
                      <th className={cn(TH, 'text-right')}>Keçikiş</th>
                      <th className={cn(TH, 'text-right pr-6')}>Ketgan vaqt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.topLate.map((o) => (
                      <tr key={o.id} className="border-b border-slate-100 last:border-0">
                        <td className={cn(TD, 'pl-6 font-medium')}>{o.orderNumber}</td>
                        <td className={TD}>{o.client}</td>
                        <td className={cn(TD, 'max-w-[calc(280*var(--px))]')}>
                          <span className="block truncate" title={o.name}>{o.name || '—'}</span>
                          {o.rework && <span className="mt-0.5 inline-block rounded bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-800">orqaga qaytgan</span>}
                        </td>
                        <td className={TD}>{dateTime(o.dueAt)}</td>
                        <td className={TD}>{o.readyAt ? dateTime(o.readyAt) : <span className="rounded bg-rose-50 px-1.5 py-0.5 text-xs font-medium text-rose-700">hali tayyor emas</span>}</td>
                        <td className={cn(TD, 'text-right font-semibold text-rose-700')}>{hours(o.lateHours)}</td>
                        <td className={cn(TD, 'text-right pr-6')}>{hours(o.tookHours)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}
