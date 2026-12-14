'use client'

// Diagnostika (admin, 2026-12-14): butun sayt ishlaşi vaqt bo'yiça — bitta çiziq (egasi: xodim bo'yiça emas).
// Qotiş, bosişga keç javob, sekin so'rov (tarmoq) ko'paysa çiziq pastga tuşadi: past — qizil, o'rta — sariq,
// yaxşi va barqaror — yaşil. Ma'lumot — /api/perf (perf_events). Sozlamalar → Diagnostika, eni bo'yiça to'liq.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Activity, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

type Point = { t: number; score: number; count: number; kinds: Record<string, number>; worst: { kind: string; page: string; ms: number } | null }
type Data = {
  ready: boolean; days?: number; step?: number; total?: number; avg?: number; worst?: number; points?: Point[]
  byKind?: { kind: string; count: number; avg: number; max: number }[]
  byPage?: { page: string; count: number; pen: number }[]
}

const KIND: Record<string, string> = { longtask: 'Sahifa qotdi', input: 'Bosişga keç javob', request: 'Sekin so‘rov' }
const PAGE: Record<string, string> = {
  '/': 'Bosh sahifa', '/orders': 'Buyurtmalar', '/orders/new': 'Yangi buyurtma', '/leads': 'Lidlar', '/finance': 'Moliya',
  '/clients': 'Mijozlar', '/settings': 'Sozlamalar', '/profile': 'Profil', '/rating': 'Reyting', '/leads/qongiroqlar': 'Qöng‘iroqlar', '/leads/yozishmalar': 'Yozişmalar',
}
const GREEN = '#10b981', YELLOW = '#f59e0b', RED = '#f43f5e'
const tone = (s: number) => (s >= 80 ? GREEN : s >= 50 ? YELLOW : RED)
const verdict = (s: number) => (s >= 80 ? 'Yaxşi' : s >= 50 ? 'O‘rtaça' : 'Yomon')
const sec = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`)
const tz = { timeZone: 'Asia/Tashkent' } as const
const hm = (t: number) => new Date(t).toLocaleTimeString('ru-RU', { ...tz, hour: '2-digit', minute: '2-digit' })
const dm = (t: number) => new Date(t).toLocaleDateString('ru-RU', { ...tz, day: '2-digit', month: '2-digit' })
const pageName = (p: string) => PAGE[p] || p

const H = 220, PAD_L = 34, PAD_R = 12, PAD_T = 10, PAD_B = 26
const PERIODS = [{ d: 1, label: '1 kun' }, { d: 7, label: '7 kun' }, { d: 30, label: '30 kun' }]

export function SiteHealth() {
  const [days, setDays] = useState(7)
  const [data, setData] = useState<Data | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [hover, setHover] = useState<number | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const [W, setW] = useState(900)

  const load = useCallback(async (d: number) => {
    setBusy(true); setErr('')
    try {
      const r = await fetch(`/api/perf?days=${d}`, { cache: 'no-store' })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      setData(j as Data)
    } catch (e: any) { setErr(e?.message || 'Yuklanmadi') } finally { setBusy(false) }
  }, [])
  useEffect(() => { void load(days) }, [days, load])

  // Çiziq ekran eniga çiziladi (çiziq qalinligi va yozuvlar çözilmasin)
  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.max(320, Math.round(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const pts = data?.points || []
  const geo = useMemo(() => {
    const n = pts.length
    const x = (i: number) => PAD_L + (n <= 1 ? 0 : (i / (n - 1)) * (W - PAD_L - PAD_R))
    const y = (s: number) => PAD_T + (1 - s / 100) * (H - PAD_T - PAD_B)
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.score).toFixed(1)}`).join('')
    const area = n ? `${line}L${x(n - 1).toFixed(1)},${y(0)}L${x(0).toFixed(1)},${y(0)}Z` : ''
    // Pastki yozuvlar: kunlar (7, 30 kun) yoki soatlar (1 kun), ekran eniga qarab siyraklaşadi
    const ticks: { i: number; label: string }[] = []
    const want = Math.max(3, Math.floor((W - PAD_L - PAD_R) / 90))
    const every = Math.max(1, Math.ceil(n / want))
    pts.forEach((p, i) => {
      if (days === 1) { if (i % every === 0) ticks.push({ i, label: hm(p.t) }) }
      else if (hm(p.t) === '00:00' && (ticks.length === 0 || i - ticks[ticks.length - 1].i >= every)) ticks.push({ i, label: dm(p.t) })
    })
    return { x, y, line, area, ticks }
  }, [pts, W, days])

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!pts.length) return
    const r = e.currentTarget.getBoundingClientRect()
    const fx = ((e.clientX - r.left) / r.width) * W
    const i = Math.round(((fx - PAD_L) / (W - PAD_L - PAD_R)) * (pts.length - 1))
    setHover(Math.max(0, Math.min(pts.length - 1, i)))
  }
  const hp = hover != null ? pts[hover] : null
  const avg = data?.avg ?? 100

  return (
    <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="px-5 py-3 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="w-9 h-9 rounded-lg bg-white ring-1 ring-slate-200 text-slate-600 flex items-center justify-center" aria-hidden="true"><Activity className="w-4 h-4" /></span>
        <div className="min-w-0 mr-auto">
          <h2 className="text-base font-semibold text-slate-900">Diagnostika — sayt ishlaşi</h2>
          <p className="text-xs text-slate-500">Qotiş, bosişga keç javob va sekin so‘rovlar ko‘paysa çiziq pastga tuşadi. Barça xodimlar kompyuteridan.</p>
        </div>
        {data?.ready && (
          <div className="flex items-baseline gap-2" title="Iş soatlari (08–20) bo‘yiça ortaça holat, 0–100">
            <span className="text-2xl font-semibold tabular-nums" style={{ color: tone(avg) }}>{avg}</span>
            <span className="text-sm font-medium" style={{ color: tone(avg) }}>{verdict(avg)}</span>
            {data.worst != null && data.worst < avg && <span className="text-xs text-slate-500">· eng past {data.worst}</span>}
          </div>
        )}
        <div className="inline-flex rounded-lg ring-1 ring-slate-200 bg-white p-0.5" role="group" aria-label="Davr">
          {PERIODS.map((p) => (
            <button key={p.d} type="button" aria-pressed={days === p.d} onClick={() => { setHover(null); setDays(p.d) }}
              className={cn('h-8 px-3 rounded-md text-sm font-medium transition-colors', days === p.d ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50')}>
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {err && <p role="alert" className="px-5 py-3 text-sm text-rose-700">{err}</p>}
      {data && !data.ready && <p className="px-5 py-3 text-sm text-slate-500">Jurnal jadvali hali yaratilmagan.</p>}

      <div ref={boxRef} className={cn('relative px-2 pt-2 transition-opacity', busy && 'opacity-50')}>
        {!data && busy && <p className="h-[220px] flex items-center justify-center gap-2 text-sm text-slate-500"><Loader2 className="w-4 h-4 animate-spin" /> Yuklanmoqda…</p>}
        {data?.ready && (
          <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block touch-none select-none"
            onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label={`Sayt holati çizig'i, ortaça ${avg} ball`}>
            <defs>
              {/* Rang balandlikka bog'liq: 100–80 yaşil, 80–50 sariq, 50 dan past qizil */}
              <linearGradient id="sh-tone" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={geo.y(100)} y2={geo.y(0)}>
                <stop offset="0" stopColor={GREEN} />
                <stop offset={0.2} stopColor={GREEN} />
                <stop offset={0.32} stopColor={YELLOW} />
                <stop offset={0.5} stopColor={YELLOW} />
                <stop offset={0.62} stopColor={RED} />
                <stop offset="1" stopColor={RED} />
              </linearGradient>
              <linearGradient id="sh-fill" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={geo.y(100)} y2={geo.y(0)}>
                <stop offset="0" stopColor={GREEN} stopOpacity="0.14" />
                <stop offset="0.5" stopColor={YELLOW} stopOpacity="0.08" />
                <stop offset="1" stopColor={RED} stopOpacity="0.04" />
              </linearGradient>
            </defs>
            {[100, 80, 50, 0].map((s) => (
              <g key={s}>
                <line x1={PAD_L} x2={W - PAD_R} y1={geo.y(s)} y2={geo.y(s)} stroke="#e2e8f0" strokeDasharray={s === 0 || s === 100 ? undefined : '3 4'} />
                <text x={PAD_L - 6} y={geo.y(s) + 4} textAnchor="end" className="fill-slate-400 text-[10px] tabular-nums">{s}</text>
              </g>
            ))}
            {geo.ticks.map((t) => (
              <text key={t.i} x={geo.x(t.i)} y={H - 8} textAnchor="middle" className="fill-slate-400 text-[10px] tabular-nums">{t.label}</text>
            ))}
            <path d={geo.area} fill="url(#sh-fill)" />
            <path d={geo.line} fill="none" stroke="url(#sh-tone)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {hp && hover != null && (
              <g pointerEvents="none">
                <line x1={geo.x(hover)} x2={geo.x(hover)} y1={PAD_T} y2={H - PAD_B} stroke="#94a3b8" strokeDasharray="2 3" />
                <circle cx={geo.x(hover)} cy={geo.y(hp.score)} r={4.5} fill="#fff" stroke={tone(hp.score)} strokeWidth={2} />
              </g>
            )}
          </svg>
        )}
        {hp && hover != null && (
          <div className="pointer-events-none absolute top-3 z-10 w-60 rounded-lg bg-slate-900 text-white text-xs shadow-lg p-2.5 space-y-1"
            style={{ left: Math.min(Math.max(8, geo.x(hover) + 14), W - 248) }}>
            <p className="flex items-center justify-between gap-2">
              <span className="text-slate-300">{dm(hp.t)}, {hm(hp.t)}–{hm(hp.t + (data?.step || 3600_000))}</span>
              <b className="tabular-nums" style={{ color: tone(hp.score) }}>{hp.score} · {verdict(hp.score)}</b>
            </p>
            {hp.count === 0 ? <p className="text-slate-300">Muammo qayd etilmagan</p> : (
              <>
                {Object.entries(hp.kinds).map(([k, c]) => <p key={k} className="flex justify-between"><span className="text-slate-300">{KIND[k] || k}</span><span className="tabular-nums">{c}</span></p>)}
                {hp.worst && <p className="pt-1 border-t border-white/10 text-slate-300">Eng og‘iri: {KIND[hp.worst.kind] || hp.worst.kind}, {sec(hp.worst.ms)} · {pageName(hp.worst.page)}</p>}
              </>
            )}
          </div>
        )}
      </div>

      {data?.ready && (
        <div className="px-5 py-3 border-t border-slate-100 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          {(data.byKind || []).map((k) => (
            <span key={k.kind} className="text-slate-600">
              {KIND[k.kind] || k.kind}: <b className="font-semibold text-slate-900 tabular-nums">{k.count}</b>
              <span className="text-slate-400"> · ortaça {sec(k.avg)}</span>
            </span>
          ))}
          {!data.byKind?.length && <span className="text-slate-500">Bu davrda muammo qayd etilmagan</span>}
          {!!data.byPage?.length && (
            <span className="text-slate-600 ml-auto">
              Ko‘p muammo: {data.byPage.slice(0, 3).map((p, i) => (
                <span key={p.page}>{i ? ', ' : ''}<b className="font-medium text-slate-900">{pageName(p.page)}</b> <span className="text-slate-400 tabular-nums">({p.count})</span></span>
              ))}
            </span>
          )}
        </div>
      )}
    </section>
  )
}
