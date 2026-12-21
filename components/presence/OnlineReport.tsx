'use client'

// HR → Onlayn vaqt (admin): xodim ish kunida saytda qancha faol bo'lgani.
// Kun: har xodim — vaqt chizig'i (yashil faol, sariq harakatsiz, och sariq boshqa oynada, bo'sh — oflayn) va jamlar.
// Hafta: har kun bo'yicha faol vaqt va ish vaqtidan foizi.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Clock, Loader2, Phone } from 'lucide-react'
import { cn } from '@/lib/utils'
import { DateInput } from '@/components/ui/date-input'
import { useDashboardUser } from '@/components/layout/dashboard-shell'
import { useLivePresence, type LivePerson } from '@/lib/presence/live'

type State = 'active' | 'idle' | 'away'
type Day = { date: string; workMs: number; active: number; idle: number; away: number; activeAll: number; first: number | null; last: number | null; lateMin: number | null }
type Person = { id: string; name: string; role: string; position: string | null; segments?: { s: State; a: number; b: number }[]; days: Day[]; callMs: number; lastSeen: number | null; lastState: State | null }
type Report = { date: string; days: number; from: number; to: number; now: number; work: { startHour: number; endHour: number; days: number[] }; windows: { date: string; work: { a: number; b: number } | null }[]; people: Person[] }

const TZ = 5 * 3600_000
const ymd = (ms: number) => new Date(ms + TZ).toISOString().slice(0, 10)
const addDays = (d: string, n: number) => ymd(Date.parse(`${d}T00:00:00Z`) - TZ + n * 86_400_000)
const hm = (ms: number | null) => (ms == null ? '—' : new Date(ms + TZ).toISOString().slice(11, 16))
const dur = (ms: number) => {
  const m = Math.round(ms / 60_000)
  return m >= 60 ? `${Math.floor(m / 60)} s ${String(m % 60).padStart(2, '0')} daq` : `${m} daq`
}
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0)
const WEEKDAY = ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh']
const dayLabel = (d: string) => {
  const t = new Date(`${d}T00:00:00Z`)
  return `${WEEKDAY[t.getUTCDay()]}, ${String(t.getUTCDate()).padStart(2, '0')}.${String(t.getUTCMonth() + 1).padStart(2, '0')}`
}
const mondayOf = (d: string) => { const wd = new Date(`${d}T00:00:00Z`).getUTCDay(); return addDays(d, -((wd + 6) % 7)) }

const COLOR: Record<State, string> = { active: 'bg-emerald-500', idle: 'bg-amber-400', away: 'bg-amber-200' }
const LABEL: Record<State, string> = { active: 'Faol', idle: 'Harakatsiz', away: 'Boşqa oynada' }

export function OnlineReport() {
  const today = ymd(Date.now())
  const [mode, setMode] = useState<'day' | 'week'>('day')
  const [date, setDate] = useState(today)
  const [r, setR] = useState<Report | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const qDate = mode === 'week' ? mondayOf(date) : date
  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/presence/report?date=${qDate}${mode === 'week' ? '&days=7' : ''}`, { cache: 'no-store' })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) { setErr(j?.error || `HTTP ${res.status}`); return }
      setErr(null); setR(j)
    } finally { setLoading(false) }
  }, [qDate, mode])
  useEffect(() => { void load() }, [load])

  // Jonli: faqat bugungi kun ko'rinishida (Supabase Realtime, Vercel'siz — lib/presence/live.ts)
  const companyId = useDashboardUser()?.companyId
  const liveOn = mode === 'day' && date === today && r?.date === today
  const live = useLivePresence(companyId, liveOn)

  const step = (n: number) => setDate((d) => { const x = addDays(d, n * (mode === 'week' ? 7 : 1)); return x > today ? today : x })

  return (
    // Kompyuterda (lg+) hisobot ekranga to'liq sig'adi, sahifa aylanmaydi (egasi, 15.12): jadval qolgan balandlikni egallaydi
    <div className="px-4 sm:px-6 py-5 lg:py-4 lg:h-[100dvh] lg:flex lg:flex-col lg:overflow-hidden">
      <header className="flex items-end justify-between gap-4 flex-wrap shrink-0">
        <div className="flex items-center gap-3.5">
          <span className="max-lg:hidden w-11 h-11 rounded-xl bg-slate-900 text-white flex items-center justify-center" aria-hidden="true"><Clock className="w-5 h-5" /></span>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Onlayn vaqt</h1>
            <p className="mt-0.5 text-sm text-slate-500">
              Xodim saytda qancha faol bölgani{r ? ` · ish vaqti ${String(r.work.startHour).padStart(2, '0')}:00–${String(r.work.endHour).padStart(2, '0')}:00` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <div role="tablist" className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-white">
            {(['day', 'week'] as const).map((m) => (
              <button key={m} role="tab" type="button" aria-selected={mode === m} onClick={() => setMode(m)}
                className={cn('h-8 px-3 rounded-md text-sm', mode === m ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900')}>
                {m === 'day' ? 'Kun' : 'Hafta'}
              </button>
            ))}
          </div>
          <div className="inline-flex items-center gap-1">
            <button type="button" onClick={() => step(-1)} className="w-8 h-8 rounded-md border border-slate-200 bg-white flex items-center justify-center hover:bg-slate-50" aria-label="Oldingi"><ChevronLeft className="w-4 h-4" /></button>
            <DateInput value={date} max={today} onChange={(v) => v && setDate(v)} aria-label="Sana" className="h-8 w-36 pl-2.5 pr-1 rounded-md border border-slate-200 bg-white text-sm" />
            <button type="button" onClick={() => step(1)} disabled={date >= today} className="w-8 h-8 rounded-md border border-slate-200 bg-white flex items-center justify-center hover:bg-slate-50 disabled:opacity-40" aria-label="Keyingi"><ChevronRight className="w-4 h-4" /></button>
            {date !== today && <button type="button" onClick={() => setDate(today)} className="ml-1 h-8 px-3 rounded-md text-sm text-slate-600 hover:bg-slate-100">Bugun</button>}
          </div>
          {loading && <Loader2 className="w-4 h-4 animate-spin text-slate-400" aria-label="Yuklanmoqda" />}
        </div>
      </header>

      {err && <p className="mt-4 rounded-lg bg-rose-50 text-rose-700 text-sm px-4 py-3">{err}</p>}
      {r && (mode === 'day' ? <DayView r={r} live={liveOn ? live : null} /> : <WeekView r={r} />)}
      <p className="mt-4 lg:mt-2 text-xs lg:text-[length:calc(11*var(--px))] text-slate-400 shrink-0">
        Faol — sayt ochiq, oyna tanlangan va oxirgi 10 daqiqada harakat bor (call center: qöng‘iroq vaqti ham). Harakatsiz — 10 daqiqadan köp harakat yöq.
        Boşqa oynada — boşqa varaq yoki dastur tanlangan. Böş joy — oflayn. Bugungi kun jonli yangilanadi; to'liq tarix brauzerdan 10 daqiqada bir marta saqlanadi.
        Seh xodimlari (stanokdagi iş) saytda körinmaydi.
      </p>
    </div>
  )
}

function DayView({ r, live }: { r: Report; live: Record<string, LivePerson> | null }) {
  const w = r.windows[0]?.work
  // «Hozir» chizig'i va jonli bo'laklar sahifa yangilanmasa ham yuradi
  const [now, setNow] = useState(() => Math.max(Date.now(), r.now))
  useEffect(() => {
    if (!live) return
    setNow(Date.now())
    const t = window.setInterval(() => setNow(Date.now()), 20_000)
    return () => window.clearInterval(t)
  }, [live])
  const nowMs = live ? now : r.now
  // Chiziq oralig'i: ish vaqtidan 1 soat oldin/keyin, yozuvlar chetga chiqsa — kengayadi
  const range = useMemo(() => {
    const d0 = r.from
    let a = w ? w.a - 3600_000 : d0 + 8 * 3600_000
    let b = w ? w.b + 3600_000 : d0 + 20 * 3600_000
    for (const p of r.people) for (const s of p.segments || []) { a = Math.min(a, s.a); b = Math.max(b, s.b) }
    if (live) b = Math.max(b, Math.min(nowMs + 1800_000, d0 + 86_400_000))
    a = Math.max(d0, Math.floor((a - d0) / 3600_000) * 3600_000 + d0)
    b = Math.min(d0 + 86_400_000, Math.ceil((b - d0) / 3600_000) * 3600_000 + d0)
    return { a, b }
  }, [r, w, live, nowMs])
  const span = range.b - range.a
  const x = (ms: number) => `${((Math.max(range.a, Math.min(range.b, ms)) - range.a) / span) * 100}%`
  const hours = Array.from({ length: Math.round(span / 3600_000) + 1 }, (_, i) => range.a + i * 3600_000)
  const isToday = ymd(nowMs) === r.date

  const seen = r.people.filter((p) => p.days[0].activeAll > 0)
  const team = seen.reduce((n, p) => ({ a: n.a + p.days[0].active, w: n.w + p.days[0].workMs }), { a: 0, w: 0 })

  return (
    <div className="mt-4 lg:mt-3 rounded-xl border border-slate-200 bg-white lg:flex-1 lg:min-h-0 lg:flex lg:flex-col">
      <div className="px-5 py-3 lg:py-2 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <p className="text-sm text-slate-700">
          <b>{dayLabel(r.date)}</b>{!w && ' · dam olish kuni'}
          {w && seen.length > 0 && <> · saytga kirgan {seen.length} xodim · örtaça faollik <b>{pct(team.a, team.w)}%</b></>}
        </p>
        <div className="flex items-center gap-4 text-xs text-slate-600">
          {(['active', 'idle', 'away'] as const).map((s) => <span key={s} className="inline-flex items-center gap-1.5"><span className={cn('w-3 h-2.5 rounded-sm', COLOR[s])} />{LABEL[s]}</span>)}
          <span className="inline-flex items-center gap-1.5"><span className="w-3 h-2.5 rounded-sm bg-slate-100 border border-slate-200" />Oflayn</span>
        </div>
      </div>

      {/* Xodim juda köp bölsa (ekranga sig'masa) — faqat jadval içi aylanadi */}
      <div className="overflow-x-auto lg:flex-1 lg:min-h-0 lg:overflow-y-auto">
        <table className="w-full text-sm min-w-[calc(980*var(--px))] lg:min-w-0 lg:h-full">
          <thead>
            <tr className="text-left text-xs text-slate-500">
              <th className="py-2 pl-5 pr-3 font-medium w-56 lg:w-44">Xodim</th>
              <th className="py-2 px-3 font-medium">
                <div className="relative h-4">
                  {hours.map((h) => <span key={h} className="absolute -translate-x-1/2 tabular-nums" style={{ left: x(h) }}>{hm(h).slice(0, 2)}</span>)}
                </div>
              </th>
              <th className="py-2 px-3 font-medium text-right w-28 lg:w-36">Faol</th>
              <th className="py-2 px-3 font-medium text-right w-32 lg:w-24">Işlamagan</th>
              <th className="py-2 px-3 font-medium text-right w-16">%</th>
              <th className="py-2 pr-5 pl-3 font-medium text-right w-24 lg:w-20">Kirdi</th>
            </tr>
          </thead>
          <tbody>
            {r.people.map((p) => {
              const lp = live?.[p.id]
              // Jonli bo'laklar (sahifa ochilgandan beri); server yozuvidan keyingi faol vaqt jamiga qo'shiladi
              const liveSegs = lp ? [...lp.segs, ...(lp.cur ? [{ s: lp.cur.s, a: lp.cur.a, b: nowMs }] : [])] : []
              const serverEnd = (p.segments || []).reduce((m, s) => Math.max(m, s.b), 0)
              const extra = w ? liveSegs.reduce((n, s) => s.s !== 'active' ? n
                : n + Math.max(0, Math.min(s.b, w.b) - Math.max(s.a, serverEnd, w.a)), 0) : 0
              const d0 = p.days[0]
              const d = extra ? { ...d0, active: d0.active + extra, activeAll: d0.activeAll + extra } : d0
              const segs = [...(p.segments || []), ...liveSegs]
              const none = d.activeAll === 0 && !segs.length
              const liveKnown = !!lp
              const onlineNow = liveKnown ? !!lp!.cur : isToday && p.lastSeen != null && nowMs - p.lastSeen < 12 * 60_000
              const nowState = liveKnown ? lp!.cur?.s ?? null : p.lastState
              return (
                <tr key={p.id} className={cn('border-t border-slate-100', none && 'text-slate-400')}>
                  <td className="py-2.5 lg:py-1 pl-5 pr-3">
                    <div className="flex items-center gap-2">
                      <span className={cn('w-2 h-2 rounded-full shrink-0', onlineNow ? (nowState === 'active' ? 'bg-emerald-500' : 'bg-amber-400') : 'bg-slate-200')}
                        title={onlineNow ? `Hozir saytda (${LABEL[nowState || 'away'].toLowerCase()})` : p.lastSeen ? `Oxirgi: ${hm(p.lastSeen)}` : 'Bugun kirmagan'} />
                      <span className="min-w-0">
                        {/* Kompyuterda qator bir qavatli (ekranga sig'sin): lavozim — ism ustiga olib borilganda */}
                        <span className={cn('block truncate', none ? '' : 'text-slate-900 font-medium')} title={p.position || p.role}>{p.name}</span>
                        <span className="block text-xs text-slate-400 truncate lg:hidden">{p.position || p.role}</span>
                      </span>
                    </div>
                  </td>
                  <td className="py-2.5 lg:py-1 px-3">
                    <div className="relative h-5 rounded bg-slate-100 overflow-hidden">
                      {w && <div className="absolute inset-y-0 bg-white/70 border-x border-dashed border-slate-300" style={{ left: x(w.a), width: `calc(${x(w.b)} - ${x(w.a)})` }} />}
                      {segs.map((s, i) => (
                        <div key={i} className={cn('absolute inset-y-0.5', COLOR[s.s], s.s === 'active' ? 'rounded-[2px]' : '')}
                          style={{ left: x(s.a), width: `max(1px, calc(${x(s.b)} - ${x(s.a)}))` }}
                          title={`${LABEL[s.s]}: ${hm(s.a)}–${hm(s.b)} (${dur(s.b - s.a)})`} />
                      ))}
                      {isToday && <div className="absolute inset-y-0 w-px bg-slate-900/40" style={{ left: x(nowMs) }} />}
                    </div>
                  </td>
                  <td className="py-2.5 lg:py-1 px-3 text-right tabular-nums">
                    {none ? '—' : dur(d.active)}
                    {p.callMs > 0 && <span className="flex lg:inline-flex lg:ml-2 text-[length:calc(11*var(--px))] text-slate-400 items-center gap-1 justify-end" title="Qöng‘iroqda"><Phone className="w-3 h-3" />{dur(p.callMs)}</span>}
                  </td>
                  <td className="py-2.5 lg:py-1 px-3 text-right tabular-nums">{d.workMs && !none ? dur(Math.max(0, d.workMs - d.active)) : '—'}</td>
                  <td className={cn('py-2.5 lg:py-1 px-3 text-right tabular-nums font-medium', none ? '' : pct(d.active, d.workMs) >= 70 ? 'text-emerald-700' : pct(d.active, d.workMs) >= 40 ? 'text-amber-700' : 'text-rose-700')}>
                    {d.workMs && !none ? `${pct(d.active, d.workMs)}%` : '—'}
                  </td>
                  <td className="py-2.5 lg:py-1 pr-5 pl-3 text-right tabular-nums">
                    {/* Kech kelgan: telefonda pastida yozuv, kompyuterda — qizil vaqt (izohi ustiga olib borilganda) */}
                    <span className={cn(d.lateMin != null && d.lateMin >= 10 && 'lg:text-rose-600')}
                      title={d.lateMin != null && d.lateMin >= 10 ? `${dur(d.lateMin * 60_000)} kech` : undefined}>{hm(d.first)}</span>
                    {d.lateMin != null && d.lateMin >= 10 && <span className="block text-[length:calc(11*var(--px))] text-rose-600 lg:hidden">{dur(d.lateMin * 60_000)} kech</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function WeekView({ r }: { r: Report }) {
  return (
    <div className="mt-4 lg:mt-3 rounded-xl border border-slate-200 bg-white overflow-x-auto lg:flex-1 lg:min-h-0 lg:overflow-y-auto">
      <table className="w-full text-sm min-w-[calc(900*var(--px))] lg:min-w-0 lg:h-full">
        <thead>
          <tr className="text-left text-xs text-slate-500 border-b border-slate-100">
            <th className="py-2.5 pl-5 pr-3 font-medium w-56 lg:w-40">Xodim</th>
            {r.windows.map((w) => <th key={w.date} className={cn('py-2.5 px-2 lg:px-1 font-medium text-center', !w.work && 'text-slate-300')}>{dayLabel(w.date)}</th>)}
            <th className="py-2.5 pr-5 pl-3 font-medium text-right">Hafta</th>
          </tr>
        </thead>
        <tbody>
          {r.people.map((p) => {
            const act = p.days.reduce((n, d) => n + d.active, 0)
            const wk = p.days.reduce((n, d) => n + d.workMs, 0)
            const none = p.days.every((d) => d.activeAll === 0)
            return (
              <tr key={p.id} className={cn('border-b border-slate-50 last:border-0', none && 'text-slate-400')}>
                <td className="py-2.5 lg:py-1 pl-5 pr-3">
                  <span className={cn('block truncate', none ? '' : 'text-slate-900 font-medium')} title={p.position || p.role}>{p.name}</span>
                  <span className="block text-xs text-slate-400 truncate lg:hidden">{p.position || p.role}</span>
                </td>
                {p.days.map((d) => {
                  const v = pct(d.active, d.workMs)
                  return (
                    <td key={d.date} className="py-2.5 lg:py-1 px-2 lg:px-1 text-center tabular-nums">
                      {d.workMs && d.activeAll ? (
                        <span title={`Faol ${dur(d.active)} (${v}%) · kirdi ${hm(d.first)}`}
                          className={cn('inline-block min-w-[3.5rem] lg:min-w-0 rounded-md px-2 lg:px-1.5 py-1 lg:py-0.5 text-xs font-medium whitespace-nowrap', v >= 70 ? 'bg-emerald-50 text-emerald-800' : v >= 40 ? 'bg-amber-50 text-amber-800' : 'bg-rose-50 text-rose-700')}>
                          {dur(d.active).replace(' daq', 'd').replace(' s ', 's ')}
                          <span className="block lg:hidden text-[length:calc(10*var(--px))] opacity-70">{v}%</span>
                        </span>
                      ) : <span className="text-slate-300">—</span>}
                    </td>
                  )
                })}
                <td className="py-2.5 lg:py-1 pr-5 pl-3 text-right tabular-nums lg:whitespace-nowrap">
                  {none ? '—' : <><span className="font-medium text-slate-900">{dur(act)}</span><span className="block lg:inline lg:ml-1.5 text-xs text-slate-500">{pct(act, wk)}%<span className="lg:hidden"> ish vaqtidan</span></span></>}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
