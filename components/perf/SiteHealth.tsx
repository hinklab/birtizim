'use client'

// Diagnostika (admin, 2026-12-14): butun sayt ishlaşi vaqt bo'yiça — bitta çiziq (egasi: xodim bo'yiça emas).
// Qotiş, bosişga keç javob, sekin so'rov (tarmoq) ko'paysa çiziq pastga tuşadi: past — qizil, o'rta — sariq,
// yaxşi va barqaror — yaşil. Ma'lumot — /api/perf (perf_events). Sozlamalar → Diagnostika, eni bo'yiça to'liq.
// Jonli (2026-12-19, egasi: «tradingdagi çart kabi, refresh bermasdan kuzatay»): grafik özi yangilanib turadi.
// Oraliqlar: 30 s, 1 daqiqa, 5 daqiqa, 1 soat (har nuqta şu oraliq) va 1 / 7 / 30 kun. Tanlov eslab qolinadi.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Activity, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { usePersistentState } from '@/lib/hooks/usePersistentState'

type Point = { t: number; score: number; count: number; net?: number; kinds: Record<string, number>; worst: { kind: string; page: string; ms: number } | null }
type Data = {
  ready: boolean; days?: number; step?: number; span?: number; total?: number; avg?: number; worst?: number; points?: Point[]
  byKind?: { kind: string; count: number; avg: number; max: number }[]
  byPage?: { page: string; count: number; pen: number }[]
  /** Xodimning interneti yoki brauzer navbati tufayli sekin so'rovlar — ballga kirmaydi */
  net?: { count: number; avg: number; max: number; people: number }
  phone?: { count: number; of: number; people: number }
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
const hms = (t: number) => new Date(t).toLocaleTimeString('ru-RU', { ...tz, hour: '2-digit', minute: '2-digit', second: '2-digit' })
const dm = (t: number) => new Date(t).toLocaleDateString('ru-RU', { ...tz, day: '2-digit', month: '2-digit' })
const pageName = (p: string) => PAGE[p] || p

const PAD_L = 34, PAD_R = 12, PAD_T = 10, PAD_B = 26
// every — grafik neça millisekundda özi yangilanadi (joriy nuqta jonli turadi); window — oynada qança vaqt körinadi
type Frame = '30s' | '1m' | '5m' | '1h' | '1d' | '7d' | '30d'
const FRAMES: { id: Frame; label: string; query: string; every: number; window: string; group: 'live' | 'days' }[] = [
  { id: '30s', label: '30 s', query: 'tf=30s', every: 30_000, window: 'har nuqta 30 soniya · oxirgi 1 soat', group: 'live' },
  { id: '1m', label: '1 daq', query: 'tf=1m', every: 60_000, window: 'har nuqta 1 daqiqa · oxirgi 2 soat', group: 'live' },
  { id: '5m', label: '5 daq', query: 'tf=5m', every: 60_000, window: 'har nuqta 5 daqiqa · oxirgi 12 soat', group: 'live' },
  { id: '1h', label: '1 soat', query: 'tf=1h', every: 60_000, window: 'har nuqta 1 soat · oxirgi 5 kun', group: 'live' },
  { id: '1d', label: '1 kun', query: 'days=1', every: 60_000, window: 'har nuqta 30 daqiqa', group: 'days' },
  { id: '7d', label: '7 kun', query: 'days=7', every: 60_000, window: 'har nuqta 1 soat', group: 'days' },
  { id: '30d', label: '30 kun', query: 'days=30', every: 300_000, window: 'har nuqta 6 soat', group: 'days' },
]
const isFrame = (v: unknown): v is Frame => FRAMES.some((f) => f.id === v)
// Grafikning eng kiçik bo'yi: oyna bundan ham past bölsa — sahifa aylanadi (grafik oqiladigan qolsin)
const MIN_H = 160

export function SiteHealth() {
  const [frameId, setFrameId] = usePersistentState<Frame>('diag.frame', '1d', isFrame)
  const frame = FRAMES.find((f) => f.id === frameId) || FRAMES[4]
  const [data, setData] = useState<Data | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  // Jonli yangilaniş: oxirgi muvaffaqiyatli vaqt; yangilab bölmasa — eski grafik qoladi, «ulanmadi» körinadi
  const [updatedAt, setUpdatedAt] = useState<number | null>(null)
  const [stale, setStale] = useState(false)
  const [hover, setHover] = useState<number | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const sectionRef = useRef<HTMLElement>(null)
  const [W, setW] = useState(900)
  const [H, setH] = useState(360)
  const seq = useRef(0)
  const lastLoad = useRef(0)

  // silent — fondagi yangilaniş: grafik xiralaşmaydi, xato bölsa eski ma'lumot qoladi
  const load = useCallback(async (query: string, silent: boolean) => {
    const my = ++seq.current
    lastLoad.current = Date.now()
    if (!silent) { setBusy(true); setErr('') }
    try {
      const r = await fetch(`/api/perf?${query}`, { cache: 'no-store' })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      if (my !== seq.current) return // eski javob (oraliq almaşgan)
      setData(j as Data); setUpdatedAt(Date.now()); setStale(false); setErr('')
    } catch (e: any) {
      if (my !== seq.current) return
      if (silent) setStale(true); else setErr(e?.message || 'Yuklanmadi')
    } finally { if (my === seq.current) setBusy(false) }
  }, [])
  // Jonli: oraliq tanlanganda darhol, keyin har `every` da. Oyna yaşirin bölsa so'ralmaydi; qaytilganda darhol yangilanadi
  useEffect(() => {
    void load(frame.query, false)
    const tick = () => { if (document.visibilityState === 'visible') void load(frame.query, true) }
    const i = window.setInterval(tick, frame.every)
    const onBack = () => { if (document.visibilityState === 'visible' && Date.now() - lastLoad.current > Math.min(frame.every, 30_000) / 2) tick() }
    document.addEventListener('visibilitychange', onBack)
    window.addEventListener('focus', onBack)
    return () => { window.clearInterval(i); document.removeEventListener('visibilitychange', onBack); window.removeEventListener('focus', onBack) }
  }, [frame.query, frame.every, load])
  // Grafik bo'yi — oynaning qolgan joyiga aniq siğadi: sahifa aylanmaydi (egasi, 19.12: «scrolli bölmasin»).
  // Bo'ş joy = oyna bo'yi − grafikdan yuqoridagi hamma narsa − grafik ostidagi qator − sahifaning pastki çegaralari.
  // Ostki qator ikki qatorga tuşsa yoki banner çiqsa ham qayta hisoblanadi (ResizeObserver)
  const fit = useCallback(() => {
    const box = boxRef.current, sec = sectionRef.current
    if (!box || !sec) return
    const b = box.getBoundingClientRect(), s = sec.getBoundingClientRect()
    const chart = box.querySelector<HTMLElement | SVGElement>('[data-chart]')
    const inBox = b.height - (chart ? chart.getBoundingClientRect().height : 0) // quti içidagi boşqa joy (çegara)
    let below = s.bottom - b.bottom // grafik ostidagi qator
    for (let n: HTMLElement | null = sec.parentElement; n && n !== document.body; n = n.parentElement) {
      const cs = getComputedStyle(n)
      below += (parseFloat(cs.paddingBottom) || 0) + (parseFloat(cs.borderBottomWidth) || 0)
    }
    const next = Math.max(MIN_H, Math.floor(window.innerHeight - (b.top + window.scrollY) - inBox - below - 1))
    setH((prev) => (Math.abs(prev - next) < 1 ? prev : next))
  }, [])
  useLayoutEffect(() => {
    fit()
    const sec = sectionRef.current
    const ro = new ResizeObserver(fit)
    if (sec) { ro.observe(sec); if (sec.parentElement) ro.observe(sec.parentElement) }
    window.addEventListener('resize', fit)
    return () => { ro.disconnect(); window.removeEventListener('resize', fit) }
  }, [fit])
  // Ma'lumot kelganda ostki qator bo'yi özgaradi
  useLayoutEffect(() => { fit() }, [fit, data, err])

  // Çiziq ekran eniga çiziladi (çiziq qalinligi va yozuvlar çözilmasin)
  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.max(320, Math.round(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const pts = data?.points || []
  const step = data?.step || 3600_000
  // Pastki yozuvlar: oyna 36 soatgaça — soat:daqiqa, undan uzun — kunlar
  const timeAxis = (data?.span ?? 0) <= 36 * 3600_000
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
      if (timeAxis) { if (i % every === 0) ticks.push({ i, label: hm(p.t) }) }
      else if (hm(p.t) === '00:00' && (ticks.length === 0 || i - ticks[ticks.length - 1].i >= every)) ticks.push({ i, label: dm(p.t) })
    })
    return { x, y, line, area, ticks }
  }, [pts, W, H, timeAxis])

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
    <section ref={sectionRef} className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      {/* Bitta qator: tavsif sığmasa qatorga bölinadi (asosi 420px), ball va vaqt tugmalari pastga tuşmaydi (egasi, 19.12).
          Faqat tor ekranda (tavsifga 420px qolmasa) tugmalar ikkinçi qatorga ötadi */}
      <div className="px-5 py-3 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="w-9 h-9 shrink-0 rounded-lg bg-white ring-1 ring-slate-200 text-slate-600 flex items-center justify-center" aria-hidden="true"><Activity className="w-4 h-4" /></span>
        <div className="min-w-0 flex-[1_1_420px]">
          <h2 className="text-base font-semibold text-slate-900">Diagnostika — sayt ishlaşi</h2>
          <p className="text-xs text-slate-500">Qotiş, bosişga keç javob va sekin so‘rovlar ko‘paysa çiziq pastga tuşadi. Barça xodimlarning kompyuter va telefonidan. Xodimning interneti uzilgani alohida sanaladi.</p>
        </div>
        {data?.ready && (
          <div className="flex items-baseline gap-2 shrink-0 whitespace-nowrap" title={step < 3600_000 && frame.group === 'live' ? 'Oynadagi ortaça holat, 0–100' : 'Iş soatlari (08–20) bo‘yiça ortaça holat, 0–100'}>
            <span className="text-2xl font-semibold tabular-nums" style={{ color: tone(avg) }}>{avg}</span>
            <span className="text-sm font-medium" style={{ color: tone(avg) }}>{verdict(avg)}</span>
            {data.worst != null && data.worst < avg && <span className="text-xs text-slate-500">· eng past {data.worst}</span>}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {(['live', 'days'] as const).map((g) => (
            <div key={g} className="inline-flex rounded-lg ring-1 ring-slate-200 bg-white p-0.5" role="group" aria-label={g === 'live' ? 'Jonli oraliq' : 'Davr'}>
              {FRAMES.filter((f) => f.group === g).map((f) => (
                <button key={f.id} type="button" aria-pressed={frame.id === f.id} title={f.window} onClick={() => { setHover(null); setFrameId(f.id) }}
                  className={cn('h-8 px-3 rounded-md text-sm font-medium whitespace-nowrap transition-colors', frame.id === f.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50')}>
                  {f.label}
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
      {/* Jonli holat: özi yangilanadi — sahifani yangilaş şart emas */}
      <div className="px-5 py-1.5 border-b border-slate-100 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500" aria-live="off">
        <span className="inline-flex items-center gap-1.5 font-medium" style={{ color: stale ? YELLOW : GREEN }}>
          <span className="relative flex h-2 w-2" aria-hidden="true">
            {!stale && <span className="absolute inline-flex h-full w-full rounded-full opacity-60 motion-safe:animate-ping" style={{ background: GREEN }} />}
            <span className="relative inline-flex h-2 w-2 rounded-full" style={{ background: stale ? YELLOW : GREEN }} />
          </span>
          {stale ? 'Ulanmadi — qayta urinilmoqda' : 'Jonli'}
        </span>
        <span>{frame.window}</span>
        <span>· har {frame.every >= 60_000 ? `${frame.every / 60_000} daqiqada` : `${frame.every / 1000} soniyada`} yangilanadi</span>
        {updatedAt && <span className="ml-auto tabular-nums">Yangilandi: {hms(updatedAt)}</span>}
      </div>

      {err && <p role="alert" className="px-5 py-3 text-sm text-rose-700">{err}</p>}
      {data && !data.ready && <p className="px-5 py-3 text-sm text-slate-500">Jurnal jadvali hali yaratilmagan.</p>}

      <div ref={boxRef} className={cn('relative px-2 pt-2 transition-opacity', busy && 'opacity-50')}>
        {!data && busy && <p data-chart style={{ height: H }} className="flex items-center justify-center gap-2 text-sm text-slate-500"><Loader2 className="w-4 h-4 animate-spin" /> Yuklanmoqda…</p>}
        {data?.ready && (
          <svg data-chart width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block touch-none select-none"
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
                <text x={PAD_L - 6} y={geo.y(s) + 4} textAnchor="end" className="fill-slate-400 text-[length:calc(10*var(--px))] tabular-nums">{s}</text>
              </g>
            ))}
            {geo.ticks.map((t) => (
              <text key={t.i} x={geo.x(t.i)} y={H - 8} textAnchor="middle" className="fill-slate-400 text-[length:calc(10*var(--px))] tabular-nums">{t.label}</text>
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
              <span className="text-slate-300">{dm(hp.t)}, {step < 60_000 ? `${hms(hp.t)}–${hms(hp.t + step)}` : `${hm(hp.t)}–${hm(hp.t + step)}`}</span>
              <b className="tabular-nums" style={{ color: tone(hp.score) }}>{hp.score} · {verdict(hp.score)}</b>
            </p>
            {hp.count === 0 ? <p className="text-slate-300">{hp.net ? 'Saytda muammo qayd etilmagan' : 'Muammo qayd etilmagan'}</p> : (
              <>
                {Object.entries(hp.kinds).map(([k, c]) => <p key={k} className="flex justify-between"><span className="text-slate-300">{KIND[k] || k}</span><span className="tabular-nums">{c}</span></p>)}
                {hp.worst && <p className="pt-1 border-t border-white/10 text-slate-300">Eng og‘iri: {KIND[hp.worst.kind] || hp.worst.kind}, {sec(hp.worst.ms)} · {pageName(hp.worst.page)}</p>}
              </>
            )}
            {!!hp.net && <p className="pt-1 border-t border-white/10 flex justify-between text-slate-300"><span>Internet sekin (ballga kirmaydi)</span><span className="tabular-nums">{hp.net}</span></p>}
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
          {!!data.net?.count && (
            <span className="text-slate-600" title="Xodimning interneti uzilgan yoki sekin bo‘lgan, yoki so‘rov brauzer navbatida turgan. Sayt aybi emas — ballga kirmaydi.">
              Internet sekin: <b className="font-semibold text-slate-900 tabular-nums">{data.net.count}</b>
              <span className="text-slate-400"> · {data.net.people} xodimda, eng uzuni {sec(data.net.max)} · ballga kirmaydi</span>
            </span>
          )}
          {!!data.phone?.count && (
            <span className="text-slate-600" title="Qotiş va bosişga keç javoblardan qançasi telefonda bo‘lgan">
              Telefonda: <b className="font-semibold text-slate-900 tabular-nums">{data.phone.count}</b>
              <span className="text-slate-400"> / {data.phone.of} · {data.phone.people} xodim</span>
            </span>
          )}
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
