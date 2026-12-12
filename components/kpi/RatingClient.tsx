'use client'

// Reyting — seh xodimlari oy bo'yicha sof ball tartibida (hozircha faqat admin ko'radi).
// Ball "Bajarildi" bosilishi bilan beriladi, buyurtma Tayyor bo'lganda — +1 bonus, brakda — qaytarib olinadi.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { AlertTriangle, ChevronDown, ChevronLeft, ChevronRight, Loader2, Trophy, UserRound } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatPoints } from '@/lib/kpi/points'
import { useDashboardUser } from '@/components/layout/dashboard-shell'
import { createClient } from '@/lib/supabase/client'
import { AnimatePresence, animate, m, useMotionValue, useReducedMotion, useTransform } from 'motion/react'
import { MotionProvider } from '@/components/motion/MotionProvider'

type Row = {
  employee_id: string
  name: string
  role: string
  confirmed: number
  jobs: number
  pending: number
  defect_minus: number
  defects: number
  net: number
}

type Detail = {
  id: string
  at: string
  orderNumber: string
  orderName: string
  track: string
  label: string
  quantity: number | null
  pages: number | null
  format: string | null
  share: number
  points: number
}

const ROLE_LABEL: Record<string, string> = { printer: 'Bosmaçi', worker: 'Işçi' }
/** Birinchi uch o'rin — o'rin raqami rangi */
const PLACE_TONE = ['bg-amber-400 text-white', 'bg-slate-400 text-white', 'bg-orange-300 text-white']

const MONTHS = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr']
const WEEKDAYS = ['Du', 'Se', 'Ço', 'Pa', 'Ju', 'Şa', 'Ya']

// Davr kaliti: oy — 'YYYY-MM', hafta — 'YYYY-MM-DD' (haftaning dushanbasi). Hammasi Toshkent vaqti bilan
const todayT = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' })
const thisMonth = () => todayT().slice(0, 7)
const addDays = (iso: string, n: number) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}
/** 0 — dushanba … 6 — yakshanba */
const weekdayOf = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7 }
const mondayOf = (iso: string) => addDays(iso, -weekdayOf(iso))
const isWeek = (p: string) => p.length === 10
function periodTitle(p: string) {
  if (!isWeek(p)) { const [y, mm] = p.split('-').map(Number); return `${MONTHS[(mm || 1) - 1]} ${y}` }
  const end = addDays(p, 6)
  const [, m1, d1] = p.split('-').map(Number), [, m2, d2] = end.split('-').map(Number)
  const low = (m: number) => MONTHS[m - 1].toLowerCase()
  return m1 === m2 ? `${d1}–${d2} ${low(m1)}` : `${d1}-${low(m1)} – ${d2}-${low(m2)}`
}
function shiftPeriod(p: string, dir: number) {
  if (isWeek(p)) return addDays(p, 7 * dir)
  const [y, m] = p.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1 + dir, 1))
  return dt.toISOString().slice(0, 7)
}
const MODE_KEY = 'rating-mode'

export function RatingClient({ initialMonth, initialRows, initialWeek, initialWeekRows, initialMode }: {
  /** Serverda tayyorlangan joriy oy (YYYY-MM) va hafta (dushanba, YYYY-MM-DD) ro'yxatlari */
  initialMonth?: string
  initialRows?: Row[] | null
  initialWeek?: string
  initialWeekRows?: Row[] | null
  /** Oxirgi tanlangan ko'rinish (cookie) — sahifa shu ko'rinishda ochiladi */
  initialMode?: 'month' | 'week'
} = {}) {
  // Xodim sahifasi faqat admin, menejer va sotuvchiga ochiq — boshqalarda ism bosilmaydi
  const canOpen = ['admin', 'manager', 'sales'].includes((useDashboardUser()?.role || '').toLowerCase())
  // Davr bo'yicha ro'yxatlar keshi: serverdan kelgan oy va hafta — Oy ↔ Hafta almashtirilganda kutish yo'q
  const cache = useRef<Map<string, Row[]> | null>(null)
  if (!cache.current) {
    cache.current = new Map()
    if (initialMonth && initialRows) cache.current.set(initialMonth, initialRows)
    if (initialWeek && initialWeekRows) cache.current.set(initialWeek, initialWeekRows)
  }
  const [month, setMonth] = useState(() =>
    initialMode === 'week' ? (initialWeek || mondayOf(todayT())) : (initialMonth || thisMonth()))
  const mode: 'month' | 'week' = isWeek(month) ? 'week' : 'month'
  const switchMode = (m: 'month' | 'week') => {
    if (m === mode) return
    // Cookie — server keyingi ochilishda sahifani shu ko'rinishda tayyorlaydi
    document.cookie = `${MODE_KEY}=${m}; path=/; max-age=31536000; samesite=lax`
    setMonth(m === 'week' ? mondayOf(todayT()) : thisMonth())
  }
  const current = mode === 'week' ? mondayOf(todayT()) : thisMonth()
  const canNext = month < current
  // Serverdan kelgan haqiqiy ballar darhol ishlatiladi: ro'yxat oxirgi tartibda 0 bilan chiqadi va SHU ZAHOTI
  // sanab chiqadi (oldin alifbo tartibida 0 lar turib, brauzer so'rovini ~1,5 s kutardi)
  const [rows, setRows] = useState<Row[] | null>(() => cache.current!.get(month) ?? null)
  // Ekrandagi ro'yxat qaysi davrniki — bu kalit o'zgarsa qatorlar qaytadan chiqadi (0 dan sanaydi, chiziqlar 0 dan o'sadi)
  const [listKey, setListKey] = useState(month)
  const shownRef = useRef(month)
  // Yangi davr ma'lumoti hali kelmagan (keshda yo'q) — eski ro'yxat xiralashib turadi
  const [pending, setPending] = useState(false)
  // Yangi ro'yxat qo'yilganda tartib darhol shu (sanashdan keyin surilmaydi)
  const instantOrder = useRef(false)
  // true — ekrandagi ballar brauzer so'rovi bilan tasdiqlangan; shundan keyingi o'sishlar "+ball" bo'lib ko'rsatiladi
  const [fresh, setFresh] = useState(false)
  const [announce, setAnnounce] = useState(false)
  useEffect(() => { setAnnounce(fresh) }, [fresh])
  const [error, setError] = useState('')
  // Ochilgan qator (xodim) va uning ish ro'yxati — "oy:xodim" kaliti bilan bir marta yuklanadi
  const [openId, setOpenId] = useState<string | null>(null)
  const [details, setDetails] = useState<Record<string, Detail[] | 'error'>>({})
  const requested = useRef(new Set<string>())
  /** Xodimning oy bo'yicha ish ro'yxati; quiet — jonli yangilanishda xato bo'lsa eski ro'yxat qoladi */
  const fetchDetail = useCallback((m: string, id: string, quiet = false) => {
    const key = `${m}:${id}`
    requested.current.add(key)
    fetch(`/api/kpi/rating/details?month=${m}&employeeId=${id}`, { cache: 'no-store' })
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j?.error || 'Xato'); return j.items as Detail[] })
      .then((items) => setDetails((x) => ({ ...x, [key]: items })))
      .catch(() => {
        requested.current.delete(key) // keyingi bosishda qayta so'raladi
        if (!quiet) setDetails((x) => ({ ...x, [key]: 'error' }))
      })
  }, [])
  /**
   * Shu davrdagi HAMMA xodimlarning ishlari — bitta so'rov bilan, fonda. Xodim bosilganda ro'yxat kutishsiz ochiladi
   * (oldin har bosishda alohida so'rov, ~1,2 s yuklanish edi). Ishi yo'q xodim — bo'sh ro'yxat.
   */
  const allReq = useRef(new Map<string, Promise<void>>())
  const fetchAllDetails = useCallback((m: string, force = false) => {
    if (!force && allReq.current.has(m)) return allReq.current.get(m)!
    const p = fetch(`/api/kpi/rating/details?month=${m}&all=1`, { cache: 'no-store' })
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j?.error || 'Xato'); return j.byEmployee as Record<string, Detail[]> })
      .then((by) => {
        const ids = new Set([...(cache.current!.get(m) || []).map((r) => r.employee_id), ...Object.keys(by)])
        setDetails((x) => {
          const next = { ...x }
          for (const id of Array.from(ids)) { next[`${m}:${id}`] = by[id] || []; requested.current.add(`${m}:${id}`) }
          return next
        })
      })
      .catch(() => { allReq.current.delete(m) /* bosilganda bitta xodimniki alohida so'raladi */ })
    allReq.current.set(m, p)
    return p
  }, [])
  const toggle = useCallback((id: string) => {
    setOpenId((cur) => (cur === id ? null : id))
    const key = `${month}:${id}`
    if (requested.current.has(key)) return
    // Umumiy so'rov hali yo'lda bo'lsa — o'shani kutadi (ikkinchi so'rov yubormaydi); u xato bersa — faqat shu xodimniki
    const pending = allReq.current.get(month)
    if (pending) void pending.then(() => { if (!requested.current.has(key)) fetchDetail(month, id) })
    else fetchDetail(month, id)
  }, [month, fetchDetail])

  // Jonli: kimdir "Bajarildi" bossa yoki buyurtma bosqichi o'zgarsa (orders qatori yangilanadi) — ~1 s da,
  // bundan tashqari har 30 s da va oynaga qaytilganda. Sahifa yangilanmaydi, faqat raqamlar.
  const live = useRef({ month, openId })
  live.current = { month, openId }
  const refreshNow = useCallback(async () => {
    const { month: m, openId: oid } = live.current
    try {
      const r = await fetch(`/api/kpi/rating?month=${m}`, { cache: 'no-store' })
      const j = await r.json()
      if (r.ok) cache.current!.set(m, j.rows || [])
      if (r.ok && live.current.month === m && shownRef.current === m) { setRows(j.rows || []); setError(''); setFresh(true) }
    } catch { /* tarmoq uzilsa — keyingi safar */ }
    // Ishlar ro'yxatlari eskirdi — hammasi bitta so'rov bilan jimgina yangilanadi (eskisi ko'rinib turadi)
    void oid
    fetchAllDetails(m, true)
  }, [fetchAllDetails])
  useEffect(() => {
    let timer: number | undefined
    const kick = (delay: number) => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => { if (!document.hidden) void refreshNow() }, delay)
    }
    const supabase = createClient()
    // Ballni o'zgartiradigan amallar (Bajarildi, qaytarish, brak, bosqich) Tarixga yoziladi — faqat shu yozuvlar kuzatiladi.
    // Oldin har qanday `orders` yangilanishi (sudrash, "Bosilmoqda", muqova...) 2 ta API so'rovini chaqirardi (HOLAT.md T11).
    // work_logs realtime nashrida yo'q (qo'shish — SQL Editor), shuning uchun activity_log
    const channel = supabase
      .channel('rating-live')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'activity_log' }, () => kick(1500))
      .subscribe()
    // Zaxira: realtime uzilgan bo'lsa ham 3 daqiqada bir (oldin 30 s)
    const poll = window.setInterval(() => kick(0), 180_000)
    const onBack = () => { if (!document.hidden) kick(0) }
    document.addEventListener('visibilitychange', onBack)
    window.addEventListener('focus', onBack)
    return () => {
      window.clearTimeout(timer)
      window.clearInterval(poll)
      document.removeEventListener('visibilitychange', onBack)
      window.removeEventListener('focus', onBack)
      void supabase.removeChannel(channel)
    }
  }, [refreshNow])

  /** Davr ro'yxatini ekranga qo'yish: yangi davr — qatorlar qaytadan chiqadi (oxirgi tartibda, 0 dan sanaydi) */
  const showPeriod = useCallback((m: string, list: Row[]) => {
    instantOrder.current = true
    shownRef.current = m
    setRows(list)
    setListKey(m)
    setPending(false)
  }, [])

  /** Davr ballarini so'rash: keshga yoziladi; shu davr ko'rsatilayotgan/kutilayotgan bo'lsa — ekranga */
  const load = useCallback(async (m: string) => {
    try {
      const r = await fetch(`/api/kpi/rating?month=${m}`, { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      const list = (j.rows || []) as Row[]
      cache.current!.set(m, list)
      if (live.current.month !== m) return
      setError('')
      if (shownRef.current === m) setRows(list) // shu davr ekranda — faqat farq sanaladi
      else showPeriod(m, list)
      setFresh(true)
    } catch (e: any) {
      if (live.current.month !== m) return
      setError(e?.message || 'Yuklanmadi')
      setPending(false)
      setRows((prev) => prev ?? [])
    }
  }, [showPeriod])

  // Davr almashdi (Oy ↔ Hafta yoki ‹ ›): keshda bo'lsa — darhol, aks holda eski ro'yxat xira turib yangisi kutiladi.
  // Har holda yangi ma'lumot so'raladi (kesh eskirgan bo'lishi mumkin)
  const firstRun = useRef(true)
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false
      // Birinchi ochilish: serverdagi ballar ekranda — tasdiqlash uchun so'raladi; ikkinchi davr ham oldindan olinadi.
      // Hamma xodimlarning ishlari ham fonda olinadi — xodim bosilganda ro'yxat darhol ochiladi
      void load(month)
      void fetchAllDetails(month)
      const other = mode === 'week' ? thisMonth() : mondayOf(todayT())
      if (!cache.current!.has(other)) {
        fetch(`/api/kpi/rating?month=${other}`, { cache: 'no-store' })
          .then((r) => (r.ok ? r.json() : null))
          .then((j) => { if (j?.rows) cache.current!.set(other, j.rows) })
          .catch(() => { /* almashtirilganda qayta so'raladi */ })
      }
      return
    }
    setFresh(false)
    setOpenId(null)
    const cached = cache.current!.get(month)
    if (cached) showPeriod(month, cached)
    else setPending(true)
    void load(month)
    void fetchAllDetails(month)
  }, [month]) // eslint-disable-line react-hooks/exhaustive-deps

  const leader = useMemo(() => Math.max(0, ...(rows || []).map((r) => r.net)), [rows])
  const totalNet = useMemo(() => (rows || []).reduce((s, r) => s + r.net, 0), [rows])

  // Ekrandagi tartib: raqamlar avval joyida sanab chiqadi, sanash tugagach qatorlar yangi o'rniga suriladi
  // (oldin o'rin darhol almashardi — hali 0 turgan qator tepaga uchib ketardi)
  const [order, setOrder] = useState<string[]>(() => (rows || []).map((r) => r.employee_id))
  useEffect(() => {
    if (!rows) { setOrder([]); return }
    const next = rows.map((r) => r.employee_id)
    // Yangi davr ro'yxati — qatorlar darhol yakuniy tartibda chiqadi
    if (instantOrder.current) { instantOrder.current = false; setOrder(next); return }
    setOrder((cur) => {
      const same = cur.length === next.length && cur.every((id) => next.includes(id))
      return same ? cur : next // yangi ro'yxat (oy almashdi, xodim qo'shildi) — darhol
    })
    const t = window.setTimeout(() => setOrder(next), COUNT_S * 1000)
    return () => window.clearTimeout(t)
  }, [rows])
  const shownRows = useMemo(() => {
    if (!rows) return null
    const byId = new Map(rows.map((r) => [r.employee_id, r]))
    const list = order.map((id) => byId.get(id)).filter(Boolean) as Row[]
    return list.length === rows.length ? list : rows
  }, [rows, order])
  const orderKey = order.join(',')

  return (
    <MotionProvider>
    <div className="px-4 sm:px-8 py-8 max-w-4xl mx-auto">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <span className="max-lg:hidden w-11 h-11 rounded-xl bg-slate-900 text-white flex items-center justify-center" aria-hidden="true">
            <Trophy className="w-5 h-5" />
          </span>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Reyting</h1>
            <p className="mt-0.5 text-sm text-slate-500">
              {mode === 'week' ? 'Hafta' : 'Oy'}: {periodTitle(month)}{rows && rows.length > 0 ? <>, jami <CountUp value={totalNet} /> ball</> : ''}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Ko'rinish: oy yoki hafta bo'yicha ball */}
          <div role="radiogroup" aria-label="Davr turi" className="flex h-10 items-center rounded-lg border border-slate-200 bg-white p-1">
            {(['month', 'week'] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                onClick={() => switchMode(m)}
                className={cn(
                  'h-8 px-3.5 rounded-md text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-300',
                  mode === m ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                )}
              >
                {m === 'month' ? 'Oy' : 'Hafta'}
              </button>
            ))}
          </div>
          {/* Davrni almashtirish: oldingi / keyingi oy yoki hafta (kelajakka o'tib bo'lmaydi) */}
          <div className="flex h-10 items-center rounded-lg border border-slate-200 bg-white">
            <button type="button" onClick={() => setMonth(shiftPeriod(month, -1))}
              aria-label={mode === 'week' ? 'Oldingi hafta' : 'Oldingi oy'}
              className="h-full px-2 rounded-l-lg text-slate-600 hover:bg-slate-50 outline-none focus-visible:ring-2 focus-visible:ring-blue-300">
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <span className="min-w-[8.5rem] px-1 text-center text-sm font-medium text-slate-900 tabular-nums" aria-live="polite">{periodTitle(month)}</span>
            <button type="button" onClick={() => canNext && setMonth(shiftPeriod(month, 1))} disabled={!canNext}
              aria-label={mode === 'week' ? 'Keyingi hafta' : 'Keyingi oy'}
              className="h-full px-2 rounded-r-lg text-slate-600 hover:bg-slate-50 disabled:opacity-30 disabled:hover:bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-blue-300">
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {mode === 'week' && <WeekProgress monday={month} />}

      <p className="mt-6 text-sm text-slate-500">
        Ball iş «Bajarildi» bölişi bilan beriladi. Buyurtma Tayyor bölganda unda işlagan har kimga +1 bonus. Brak bölsa — şu buyurtma uçun berilgan ball qaytarib olinadi. Xodimni bossangiz, ballni qaysi işlar uçun olgani oçiladi.
      </p>

      {/* Yangi davr kutilayotganda eski ro'yxat xiralashib turadi (spinner bilan sakramaydi) */}
      <div aria-busy={pending} className={cn('mt-4 rounded-xl border border-slate-200 bg-white overflow-hidden transition-opacity duration-200', pending && 'opacity-50')}>
        {rows === null ? (
          <div className="py-16 flex justify-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin" aria-label="Yuklanmoqda" /></div>
        ) : error ? (
          <p className="px-5 py-10 text-sm text-rose-600">{error}</p>
        ) : rows.length === 0 || !shownRows ? (
          <p className="px-5 py-10 text-sm text-slate-500">Seh xodimlari yöq. Xodimlar bölimida bosmaçi yoki işçi qöşing.</p>
        ) : (
          // Har qatorning o'z yuqori chizig'i (divide-y emas) — chiziq qator bilan birga suriladi; birinchisini -mt-px yashiradi
          // key — davr: yangi davrda qatorlar qaytadan chiqadi (ballar 0 dan sanaydi, chiziqlar 0 dan o'sadi)
          <ol key={listKey} className="-mt-px">
            {shownRows.map((r, i) => {
              const place = i + 1
              const share = leader > 0 ? r.net / leader : 0
              const empty = r.net === 0
              return (
                // O'rin almashsa — qator yangi joyiga silliq suriladi. Faqat tartib o'zgarganda o'lchanadi
                // (qator ochilib-yopilganda yoki raqam sanalganda emas)
                <m.li
                  key={r.employee_id}
                  layout="position"
                  layoutDependency={orderKey}
                  transition={{ type: 'spring', stiffness: 210, damping: 28, mass: 0.9 }}
                  className="relative bg-white border-t border-slate-100"
                >
                  <GainFlash value={r.net} announce={announce} />
                  <button
                    type="button"
                    onClick={() => toggle(r.employee_id)}
                    aria-expanded={openId === r.employee_id}
                    aria-controls={`rating-detail-${r.employee_id}`}
                    className={cn(
                      'relative w-full text-left flex items-center gap-3 sm:gap-4 px-4 sm:px-5 py-4 outline-none transition-colors hover:bg-slate-50 focus-visible:bg-slate-50',
                      openId === r.employee_id && 'bg-slate-50'
                    )}
                  >
                    <span
                      className={cn(
                        'w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-sm font-semibold tabular-nums',
                        r.net > 0 && place <= 3 ? PLACE_TONE[place - 1] : 'bg-slate-100 text-slate-500'
                      )}
                      aria-label={`${place}-örin`}
                    >
                      {place}
                    </span>
                    <span className="min-w-0 flex-1">
                      {/* Telefonda lavozim ism ostida — ismga butun kenglik qoladi (ball ustuni keng) */}
                      <span className="flex flex-col sm:flex-row sm:items-baseline sm:gap-2 min-w-0">
                        <span className={cn('text-sm font-medium truncate', empty ? 'text-slate-400' : 'text-slate-900')}>{r.name}</span>
                        <span className="text-xs text-slate-400 shrink-0">{ROLE_LABEL[r.role] || r.role}</span>
                      </span>
                      {/* Yetakchiga nisbatan */}
                      <span className="mt-2 block h-1.5 rounded-full bg-slate-100 overflow-hidden" aria-hidden="true">
                        {/* Chiziq raqam sanalishi bilan bir xil egri chiziqda o'sadi (transform — GPU, qayta chizish yo'q) */}
                        <GrowBar share={share} />
                      </span>
                      <span className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500 tabular-nums">
                        <span>{r.jobs} ta iş</span>
                        {r.defects > 0 && (
                          <span className="inline-flex items-center gap-1 text-rose-600">
                            <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                            Brak: {r.defects} ta kitob
                          </span>
                        )}
                      </span>
                    </span>
                    {/* Ball ustuni — qat'iy, KENG: "1 000 000,0" gaça (oylik ball 10–20 ming va undan köp bölişi mumkin) bir qatorda sig'adi.
                        Hamma qatorda bir xil kenglik — chiziqlar teng, sanalayotganda raqam kengligi özgarsa ham hech narsa titramaydi.
                        whitespace-nowrap — raqam hech qaçon ikkinçi qatorga tuşmaydi */}
                    <span className="relative w-[7rem] sm:w-[9.5rem] shrink-0 text-right whitespace-nowrap">
                      <span className={cn('block text-base sm:text-xl font-semibold tabular-nums whitespace-nowrap transition-colors duration-500', empty ? 'text-slate-300' : 'text-slate-900')}>
                        <CountUp value={r.net} />
                      </span>
                      <span className="block text-xs text-slate-400">ball</span>
                      <GainBadge value={r.net} announce={announce} />
                    </span>
                    <ChevronDown
                      className={cn('w-4 h-4 shrink-0 text-slate-400 transition-transform duration-200', openId === r.employee_id && 'rotate-180')}
                      aria-hidden="true"
                    />
                  </button>
                  {/* Ishlar ro'yxati — silliq ochiladi va yopiladi (yopilganda ham animatsiya oxirigacha ko'rinadi) */}
                  <Collapse open={openId === r.employee_id}>
                    <DetailPanel
                      id={`rating-detail-${r.employee_id}`}
                      data={details[`${month}:${r.employee_id}`]}
                      total={r.net}
                      href={canOpen ? `/employees/${r.employee_id}` : null}
                    />
                  </Collapse>
                </m.li>
              )
            })}
          </ol>
        )}
      </div>
    </div>
    </MotionProvider>
  )
}

/** Sanash, chiziq o'sishi va o'rin almashish — bitta egri chiziq va bitta davomiylikda (bir-biriga mos) */
const COUNT_S = 1.1
const COUNT_EASE = [0.16, 1, 0.3, 1] as const

/**
 * Ball raqami: o'zgarganda eski qiymatdan yangisiga sanab boradi (birinchi chiqishda — 0 dan).
 * Qiymat MotionValue'da — har kadrda React render bo'lmaydi, matn to'g'ridan-to'g'ri DOM'da yangilanadi.
 */
function CountUp({ value }: { value: number }) {
  const reduce = !!useReducedMotion()
  const mv = useMotionValue(0)
  const text = useTransform(mv, (v) => formatPoints(v))
  useEffect(() => {
    if (reduce || document.hidden) { mv.jump(value); return }
    const controls = animate(mv, value, { duration: COUNT_S, ease: COUNT_EASE })
    // Brauzer kadr bermasa (yashirin vkladka va h.k.) — raqam yarim yo'lda qotib qolmasin
    const guard = window.setTimeout(() => { if (mv.get() !== value) { controls.stop(); mv.jump(value) } }, COUNT_S * 1000 + 300)
    return () => { controls.stop(); window.clearTimeout(guard) }
  }, [value, reduce, mv])
  return <m.span>{text}</m.span>
}

/**
 * Yetakchiga nisbatan chiziq: qator paydo bo'lganda 0 dan o'sadi (raqam sanalishi bilan bir xil egri chiziqda),
 * keyin ball o'zgarsa — yangi uzunlikka. transform — GPU, qayta chizish yo'q
 */
function GrowBar({ share }: { share: number }) {
  const [grown, setGrown] = useState(false)
  useEffect(() => { const t = window.setTimeout(() => setGrown(true), 30); return () => window.clearTimeout(t) }, [])
  return (
    <span
      className="block h-full rounded-full bg-slate-900 origin-left transition-transform [transition-duration:1100ms] [transition-timing-function:cubic-bezier(0.16,1,0.3,1)] will-change-transform"
      style={{ transform: `scaleX(${grown ? share : 0})` }}
    />
  )
}

/**
 * Haftalik ko'rinishda ekanini bildiruvchi chiziq: dushanbadan yakshanbagacha 7 kun.
 * O'tgan kunlar to'lgan, bugun — yonib turadi, qolganlari bo'sh; yonida hafta yakuniga necha kun qolgani.
 */
function WeekProgress({ monday }: { monday: string }) {
  const today = todayT()
  const current = mondayOf(today) === monday
  const todayIdx = current ? weekdayOf(today) : 7
  const left = 6 - weekdayOf(today)
  const note = !current ? 'Yakunlangan hafta'
    : left === 0 ? 'Bugun haftaning oxirgi kuni'
    : `Hafta yakuniga ${left} kun qoldi`
  return (
    <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-white px-4 py-3">
      <ol className="flex flex-1 min-w-[16rem] gap-1.5" aria-label="Hafta kunlari">
        {WEEKDAYS.map((w, i) => {
          const state = i < todayIdx ? 'past' : i === todayIdx ? 'today' : 'future'
          return (
            <li key={w} className="flex-1" aria-current={state === 'today' ? 'date' : undefined}>
              <span className={cn(
                'block h-1.5 rounded-full',
                state === 'past' && 'bg-slate-900',
                state === 'today' && 'bg-amber-400 animate-pulse',
                state === 'future' && 'bg-slate-200'
              )} />
              <span className={cn(
                'mt-1 block text-center text-2xs font-medium',
                // Shanba — ish kuni; dam olish faqat yakshanba
                state === 'today' ? 'text-amber-700' : i === 6 ? 'text-rose-500/80' : 'text-slate-500'
              )}>
                {w}
              </span>
            </li>
          )
        })}
      </ol>
      <p className="text-sm font-medium text-slate-700 tabular-nums">{note}</p>
    </div>
  )
}

/** Jonli yangilanishda ball oshdi — qancha qo'shilgani (announce: ekrandagi ballar allaqachon haqiqiy) */
function useGain(value: number, announce: boolean) {
  const prev = useRef(value)
  const [gain, setGain] = useState<{ id: number; delta: number } | null>(null)
  useEffect(() => {
    const delta = Math.round((value - prev.current) * 100) / 100
    prev.current = value
    if (!announce || delta <= 0) return
    setGain({ id: Date.now(), delta })
    const t = window.setTimeout(() => setGain(null), 2600)
    return () => window.clearTimeout(t)
  }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  return gain
}

/** "+3,3" — ball yonidan ko'tarilib, so'nib ketadi */
function GainBadge({ value, announce }: { value: number; announce: boolean }) {
  const gain = useGain(value, announce)
  return (
    <AnimatePresence>
      {gain && (
        <m.span
          key={gain.id}
          aria-live="polite"
          initial={{ opacity: 0, y: 6, scale: 0.8 }}
          animate={{ opacity: 1, y: -22, scale: 1, transition: { type: 'spring', stiffness: 320, damping: 20 } }}
          exit={{ opacity: 0, y: -34, transition: { duration: 0.5 } }}
          className="pointer-events-none absolute right-0 top-0 whitespace-nowrap rounded-full bg-emerald-500 px-2 py-0.5 text-xs font-bold text-white shadow-md tabular-nums"
        >
          +{formatPoints(gain.delta)}
        </m.span>
      )}
    </AnimatePresence>
  )
}

/** Ball qo'shilgan qator bir lahza yashil tusda yonadi */
function GainFlash({ value, announce }: { value: number; announce: boolean }) {
  const gain = useGain(value, announce)
  return (
    <AnimatePresence>
      {gain && (
        <m.span
          key={gain.id}
          aria-hidden="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.25 } }}
          exit={{ opacity: 0, transition: { duration: 1.2 } }}
          className="pointer-events-none absolute inset-0 bg-emerald-50"
        />
      )}
    </AnimatePresence>
  )
}

/** "23.11, 17:23" — Toshkent vaqti */
const dayFmt = (iso: string) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(iso)).map((x) => [x.type, x.value])
  )
  return `${p.day}.${p.month}, ${p.hour}:${p.minute}`
}

/**
 * Ochiladigan blok: balandligi 0 dan o'z balandligigacha silliq o'sadi va yopilganda qaytadi.
 * CSS grid usuli (grid-template-rows 0fr → 1fr): brauzerning o'zi animatsiya qiladi — JS kadrlariga bog'liq emas,
 * yarim yo'lda qotib qolmaydi; ichki balandlikni o'lchash shart emas. Yopilgach DOM'dan olib tashlanadi.
 */
function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  const [mounted, setMounted] = useState(open)
  const [expanded, setExpanded] = useState(open)
  useEffect(() => {
    if (open) {
      setMounted(true)
      // Bir lahza keyin — avval 0fr holatida chizilsin, keyin 1fr ga o'tish animatsiya bo'lsin
      const t = window.setTimeout(() => setExpanded(true), 20)
      return () => window.clearTimeout(t)
    }
    setExpanded(false)
    // Yopilish animatsiyasi tugagach olib tashlanadi (transitionend'ga tayanmaydi — u har doim ham kelmaydi)
    const t = window.setTimeout(() => setMounted(false), 340)
    return () => window.clearTimeout(t)
  }, [open])
  if (!mounted) return null
  return (
    <div
      className="grid transition-[grid-template-rows,opacity] duration-300 [transition-timing-function:cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none"
      style={{ gridTemplateRows: expanded ? '1fr' : '0fr', opacity: expanded ? 1 : 0.3 }}
      aria-hidden={!open || undefined}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  )
}

/**
 * Uzun ishlar ro'yxati sahifani cho'zib yubormasin: ~8 qatordan keyin ro'yxat o'z ichida suriladi.
 * Pastida yana ish borligini bildiruvchi soya — oxiriga yetganda yo'qoladi.
 */
const SCROLL_CAP_FROM = 9
function ScrollCap({ count, children }: { count: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [atEnd, setAtEnd] = useState(false)
  const capped = count >= SCROLL_CAP_FROM
  useEffect(() => { if (ref.current) ref.current.scrollTop = 0; setAtEnd(false) }, [count])
  if (!capped) return <>{children}</>
  return (
    <div
      ref={ref}
      onScroll={(e) => { const el = e.currentTarget; setAtEnd(el.scrollTop + el.clientHeight >= el.scrollHeight - 4) }}
      className={cn(
        'max-h-[min(26rem,60vh)] overflow-y-auto overscroll-contain -mr-2 pr-2',
        !atEnd && '[mask-image:linear-gradient(to_bottom,black_calc(100%-2.5rem),transparent)]',
      )}
    >
      {children}
    </div>
  )
}

/** Ochilgan qator: xodim shu oyda ballni qaysi işlar uçun olgani (yangisi tepada) */
function DetailPanel({ id, data, total, href }: { id: string; data: Detail[] | 'error' | undefined; total: number; href: string | null }) {
  return (
    <div id={id} className="rating-detail bg-slate-50 border-t border-slate-100 px-5 pb-4 pt-1 sm:pl-[4.25rem]">
      {data === undefined ? (
        <div className="py-6 flex justify-center text-slate-400"><Loader2 className="w-4 h-4 animate-spin" aria-label="Yuklanmoqda" /></div>
      ) : data === 'error' ? (
        <p className="py-4 text-sm text-rose-600">Röyxat yuklanmadi. Qatorni qayta bosing.</p>
      ) : data.length === 0 ? (
        <p className="py-4 text-sm text-slate-500">Bu oyda ball olingan iş yöq.</p>
      ) : (
        <ScrollCap count={data.length}>
        <ul className="divide-y divide-slate-200/70">
          {data.map((d, i) => {
            const bonus = d.track === 'bonus'
            const size = [
              d.quantity ? `${d.quantity} dona` : '',
              d.pages ? `${d.pages} bet` : '',
              d.format || '',
            ].filter(Boolean).join(', ')
            return (
              // Ishlar ketma-ket ohista chiqadi (birinchi 12 tasi navbat bilan, qolgani birga)
              <li key={d.id} className="rating-item flex items-start gap-3 py-2.5" style={{ animationDelay: `${80 + Math.min(i, 12) * 35}ms` }}>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2 min-w-0">
                    <span className={cn('text-sm font-medium shrink-0', bonus ? 'text-emerald-700' : 'text-slate-900')}>{d.label}</span>
                    <span className="text-sm text-slate-600 tabular-nums shrink-0">{d.orderNumber}</span>
                    {d.orderName && <span className="text-sm text-slate-500 truncate">{d.orderName}</span>}
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-500 tabular-nums">
                    {dayFmt(d.at)}
                    {!bonus && size && <>, {size}</>}
                    {d.share < 1 && <>, ulişi {Math.round(d.share * 100)}%</>}
                  </span>
                </span>
                <span className={cn('shrink-0 text-sm font-semibold tabular-nums', bonus ? 'text-emerald-700' : 'text-slate-900')}>
                  +{formatPoints(d.points)}
                </span>
              </li>
            )
          })}
        </ul>
        </ScrollCap>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        {Array.isArray(data) && data.length > 0 ? (
          <span className="tabular-nums">Jami {formatPoints(total)} ball, {data.filter((d) => d.track !== 'bonus').length} ta iş</span>
        ) : <span />}
        {href && (
          <Link href={href} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-medium text-slate-700 hover:bg-slate-200/60">
            <UserRound className="w-3.5 h-3.5" aria-hidden="true" />
            Xodim sahifasi
          </Link>
        )}
      </div>
    </div>
  )
}
