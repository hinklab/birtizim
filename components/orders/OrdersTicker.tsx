'use client'

// Kanban sarlavhasidagi aylanuvchi xabar paneli — "tablo": muddati o'tganlar, bugun va ertaga tayyor bo'lishi
// kerak bo'lganlar, muammolar, hozir bajarilayotgan ishlar, mijozga topshirish kutayotganlar.
// • Son vokzal tablosidagidek kafellarda varaqlanib almashadi (asosiy, esda qoladigan harakat).
//   2 xonali va 1 xonali sonlar almashganda kafel ohista paydo bo'ladi/so'nadi, yozuv u bilan birga bir xil
//   prujinada suriladi — sakrash yo'q, oraliq doim bir xil.
// • Gap so'zma-so'z ohista chiqadi; xabar rangidagi yumshoq nur va shisha ustidan bir martalik yaltirash.
// Aytadigan gap bo'lmasa — panel chiqmaydi. Sichqoncha yoki klaviatura fokusi ustida — to'xtaydi.
// "Harakatni kamaytirish" yoqilgan kompyuterda — o'zi aylanmaydi — eng muhim xabar turadi.
// Shoshilinch buyurtmalar (aniq soati belgilangan, muddati bugun): har biri o'z navbatida muddatgacha qolgan vaqtni
// jonli ko'rsatadi — kafellarda soat:daqiqa:soniya har soniyada varaqlanadi; muddat o'tsa — qancha kechikkani.
// Asoschi va admin: o'ngdagi "+" bilan xabar (son + yozuv) qo'shadi — u admin, menejer va dizaynerlarga
// navbatda aylanadi va o'chirilguncha turadi. Yonidagi tugma hozir ekrandagi qo'lda yozilgan xabarni o'chiradi;
// avtomatik xabarlar (muddat, jarayondagi buyurtmalar...) o'chirilmaydi — ularda tugma ko'rinishi o'zgarmaydi, bosish hech narsa qilmaydi.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { AnimatePresence, m, useReducedMotion, type Variants } from 'motion/react'
import { AlarmClock, CalendarClock, CalendarDays, Layers, Megaphone, PackageCheck, Plus, Printer, TimerOff, Trash2, TriangleAlert, type LucideIcon } from 'lucide-react'
import { MotionProvider } from '@/components/motion/MotionProvider'
import { confirmDialog } from '@/components/ui/app-dialog'
import { useDashboardUser } from '@/components/layout/dashboard-shell'
import { createClient } from '@/lib/supabase/client'
import { hasFeature } from '@/lib/company/features'

type TickerOrder = {
  id: string
  stage?: string | null
  deadline?: string | null
  /** Shoshilinch buyurtmaning aniq soati ("HH:MM:SS", Toshkent vaqti) */
  deadline_time?: string | null
  order_number?: string | null
  order_name?: string | null
  order_items?: { name?: string | null }[] | null
  has_issue?: boolean | null
  tracks_started?: Record<string, unknown> | null
  tracks_done?: string[] | null
  postpress_done?: string[] | null
}
type Tone = 'red' | 'amber' | 'blue' | 'green' | 'slate' | 'violet'
type Item = {
  key: string; tone: Tone; icon: LucideIcon; count: number | null; text: string; customId?: string
  /** Teskari sanoq: muddat vaqti (ms) va uning soati ("16:30") — bugungi shoshilinch buyurtma */
  countdownTo?: number
  dueLabel?: string
  /** Buyurtmaga tegishli xabar: raqami bosilsa Kanban shu kartaga suriladi */
  orderId?: string
  orderNumber?: string
}
type CustomMessage = { id: string; count: number | null; text: string }
/** Qo'lda yoziladigan xabar panelga bir qatorda sig'ishi uchun (eng uzun avtomatik xabar — 44 belgi) */
export const TICKER_TEXT_MAX = 40
export const TICKER_COUNT_MAX = 999

/** "+" va o'chirish tugmalari — faqat asoschi va admin (ikkalasi ham 'admin' roli) */
const MANAGE_ROLES = new Set(['admin'])
// Zaxira so'rash (asosiy yangilanish — Realtime signal). Oldin 30 s edi (HOLAT.md N7)
const POLL_MS = 600_000

const ROTATE_MS = 3000
const DONE_STAGES = new Set(['ready', 'delivered', 'cancelled'])

// Ranglar app/globals.css dagi .tk-* klasslarda: oq mavzuda — oq shisha va to'q yozuv, qorong'ida — to'q shisha.
// Xabar turi (data-tone) faqat rang o'zgaruvchilarini almashtiradi: yumshoq, ko'zni qamashtirmaydigan tuslar.

// So'zlar ketma-ket (variantlar komponentdan tashqarida — har renderda yangi obyekt yaratilmaydi).
// filter: blur yo'q — har 3 soniyada har so'z uchun xiralashtirish qatlami chizilardi (faqat opacity + y — arzon)
const LINE: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.035, delayChildren: 0.12 } },
  exit: { opacity: 0, y: -12, transition: { duration: 0.2, ease: [0.4, 0, 1, 1] } },
}
const WORD: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 360, damping: 28 } },
}
const LINE_CALM: Variants = { hidden: { opacity: 0 }, show: { opacity: 1, transition: { duration: 0.25 } }, exit: { opacity: 0, transition: { duration: 0.15 } } }
const WORD_CALM: Variants = { hidden: {}, show: {} }

/** Toshkent vaqti bo'yicha sana (YYYY-MM-DD) */
const dayKey = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' })

const pad2 = (n: number) => String(n).padStart(2, '0')
/** Qolgan (yoki kechikkan) vaqt: 1 soatdan ko'p — s:dd:ss, kam — dd:ss */
function fmtCountdown(ms: number): string {
  const total = Math.floor(Math.abs(ms) / 1000)
  const h = Math.floor(total / 3600), mnt = Math.floor((total % 3600) / 60), sec = total % 60
  return h > 0 ? `${h}:${pad2(mnt)}:${pad2(sec)}` : `${pad2(mnt)}:${pad2(sec)}`
}
const shorten = (t: string, n: number) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t)

/** Har bir buyurtma uchun alohida jonli xabar — eng ko'p kechikkani birinchi, keyin eng yaqin muddatlisi:
 *  • bugungi shoshilinch (aniq soati bor) — muddatgacha teskari sanoq, o'tsa — qancha kechikkani;
 *  • muddati o'tib ketgan (kechadan qolganlar ham) — qancha kechikkani. Soati yo'q buyurtmaning muddati —
 *    o'sha kun tugashi (ertasi 00:00). */
function countdownItems(orders: TickerOrder[]): Item[] {
  const today = dayKey(new Date())
  const now = Date.now()
  const out: Item[] = []
  for (const o of orders) {
    if (!o.deadline || DONE_STAGES.has(o.stage || '')) continue
    const d = String(o.deadline).slice(0, 10)
    const hhmm = o.deadline_time ? String(o.deadline_time).slice(0, 5) : null
    const at = hhmm
      ? Date.parse(`${d}T${hhmm}:00+05:00`)
      : Date.parse(`${d}T00:00:00+05:00`) + 86_400_000
    if (!Number.isFinite(at)) continue
    const urgentToday = d === today && hhmm !== null
    if (!urgentToday && at > now) continue
    const title = (o.order_items?.[0]?.name || o.order_name || '').trim()
    const num = o.order_number || undefined
    out.push({
      key: `cd-${o.id}`, tone: 'amber', icon: AlarmClock, count: null,
      // Nom 20 harfda «…» bilan kesilmaydi (egasi, 21.12): joy yetarli bo'lsa to'liq, sig'masa oxiri ohista so'nadi
      text: [num, shorten(title, 120)].filter(Boolean).join(' '), countdownTo: at, dueLabel: hhmm || undefined,
      orderId: o.id, orderNumber: num,
    })
  }
  return out.sort((a, b) => (a.countdownTo || 0) - (b.countdownTo || 0))
}

/** Kanbanda buyurtma kartasini ekran markaziga olib keladi (karta joyidan qo'zg'almaydi — faqat sahifa/taxta
 *  suriladi) va bir lahza ramka bilan belgilaydi. Bo'lingan bosqichda — birinchi ko'rinib turgan qismi. */
function scrollToOrderCard(orderId: string, reduce: boolean): boolean {
  const els = [
    document.getElementById(`order-card-${orderId}`),
    ...Array.from(document.querySelectorAll<HTMLElement>(`[id^="order-card-${orderId}--"]`)),
  ].filter((el): el is HTMLElement => Boolean(el && el.getClientRects().length))
  const el = els[0]
  if (!el) return false
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center', inline: 'center' })
  const body = (el.querySelector('[data-card-body="true"]') || el.firstElementChild) as HTMLElement | null
  body?.animate?.(
    [
      { outline: '3px solid rgba(59,130,246,0)', outlineOffset: '2px' },
      { outline: '3px solid rgba(59,130,246,0.9)', outlineOffset: '2px' },
      { outline: '3px solid rgba(59,130,246,0)', outlineOffset: '2px' },
    ],
    { duration: 900, delay: reduce ? 0 : 450, iterations: 2, easing: 'ease-in-out' },
  )
  return true
}

function buildItems(orders: TickerOrder[]): Item[] {
  const today = dayKey(new Date())
  const tmr = new Date(); tmr.setDate(tmr.getDate() + 1)
  const tomorrow = dayKey(tmr)
  let overdue = 0, dueToday = 0, dueTomorrow = 0, issues = 0, ready = 0, printing = 0, active = 0
  for (const o of orders) {
    const stage = o.stage || ''
    if (stage === 'ready') ready++
    // Taxtadagi jami ish: Tayyor (va topshirilgan/bekor qilingan) buyurtmalar kirmaydi
    if (!DONE_STAGES.has(stage)) active++
    if (o.has_issue) issues++
    const started = o.tracks_started || {}
    const doneSet = new Set([...(o.tracks_done || []), ...(o.postpress_done || [])])
    printing += Object.keys(started).filter((t) => !doneSet.has(t)).length
    if (!o.deadline || DONE_STAGES.has(stage)) continue
    const d = String(o.deadline).slice(0, 10)
    if (d < today) overdue++
    else if (d === today) dueToday++
    else if (d === tomorrow) dueTomorrow++
  }
  // Faqat soni bor xabarlar — "yo'q" degan gaplar yozilmaydi
  const items: Item[] = []
  if (overdue) items.push({ key: 'overdue', tone: 'red', icon: TimerOff, count: overdue, text: 'ta buyurtmaning muddati ötib ketgan' })
  if (dueToday) items.push({ key: 'today', tone: 'amber', icon: CalendarClock, count: dueToday, text: 'ta buyurtma bugun tayyor bölişi kerak' })
  // Qizil — faqat keçikiş (muddati ötgan). Muammo — diqqat talab qiladi, lekin keçikiş emas: sariq
  if (issues) items.push({ key: 'issues', tone: 'amber', icon: TriangleAlert, count: issues, text: 'ta buyurtmada muammo bor' })
  if (dueTomorrow) items.push({ key: 'tomorrow', tone: 'amber', icon: CalendarDays, count: dueTomorrow, text: 'ta buyurtmaning muddati ertaga' })
  if (printing) items.push({ key: 'printing', tone: 'blue', icon: Printer, count: printing, text: 'ta iş hozir bajarilmoqda' })
  if (ready) items.push({ key: 'ready', tone: 'green', icon: PackageCheck, count: ready, text: `ta ${hasFeature('mes_books') ? 'kitob' : 'buyurtma'} tayyor, mijozga topşiriş kutilmoqda` })
  if (active) items.push({ key: 'active', tone: 'slate', icon: Layers, count: active, text: 'ta buyurtma jarayonda' })
  return items
}

/** Qiymat ketma-ket tez o'zgarsa — oxirgisi, o'zgarishlar `ms` davomida to'xtagandan keyin qaytariladi */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const t = window.setTimeout(() => setSettled(value), ms)
    return () => window.clearTimeout(t)
  }, [value, ms])
  return settled
}

export function OrdersTicker({ orders }: { orders: TickerOrder[] }) {
  const role = (useDashboardUser()?.role || '').toLowerCase()
  const canManage = MANAGE_ROLES.has(role)
  const [custom, setCustom] = useState<CustomMessage[]>([])
  // Faqat ishlab chiqishda: teskari sanoqni sinash (window.__pfTickerCountdown(soniya, 'Kitob nomi'))
  const [fake, setFake] = useState<Item | null>(null)
  // "Bugun" har daqiqada qayta tekshiriladi: yarim tundan keyin ertangi shoshilinch buyurtmalar o'zi panelga chiqadi
  const [day, setDay] = useState(() => dayKey(new Date()))
  useEffect(() => {
    const t = setInterval(() => setDay(dayKey(new Date())), 60_000)
    return () => clearInterval(t)
  }, [])
  // Kanbanda karta sudralayotganda buyurtma bosqichi har ustun ustidan o'tganda vaqtincha o'zgaradi — sonlar soniyada
  // bir necha marta 1 → 2 → 1 bo'lib sakrardi va kafel animatsiyasi yarim yo'lda qiyshiq qotib qolardi.
  // Panel faqat taxta tinchiganda (o'zgarishlar 500 ms to'xtaganda) yangilanadi
  const settled = useSettled(orders, 500)
  const items = useMemo(() => [
    ...(fake ? [fake] : []),
    ...countdownItems(settled),
    ...buildItems(settled),
    ...custom.map((c): Item => ({ key: `msg-${c.id}`, tone: 'violet', icon: Megaphone, count: c.count, text: c.text, customId: c.id })),
  ], [settled, custom, fake, day]) // eslint-disable-line react-hooks/exhaustive-deps
  // Ekrandagi xabar kaliti bo'yicha (navbat raqami emas): ro'yxat orqa fonda o'zgarsa ham shu xabar joyida qoladi
  const [shownKey, setShownKey] = useState<string | null>(null)
  // Taymerni qaytadan boshlash (xabar qo'shilganda/o'chirilganda — keyingisi to'liq 3 soniya turadi)
  const [cycle, setCycle] = useState(0)
  const lastPosRef = useRef(0)
  // Qo'shish/o'chirishdan oldin yo'lga chiqqan ro'yxat so'rovi javobi e'tiborsiz (o'chirilgan xabar qaytib chiqmasin)
  const mutationRef = useRef(0)
  const deletedRef = useRef(new Set<string>())
  // To'xtash: sichqoncha ustida, klaviatura fokusi ichida yoki xabar qo'shish oynasi ochiq
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const paused = hovered || focused || formOpen
  const wrapRef = useRef<HTMLDivElement>(null)
  // Sichqoncha panel ustidami — sahifadagi haqiqiy harakatdan aniqlanadi. mouseenter/leave ishonchsiz: oyna yopilib
  // element o'chib ketganda "chiqdi" hodisasi kelmaydi va panel to'xtagancha qotib qolardi
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const inside = Boolean(wrapRef.current && e.target instanceof Node && wrapRef.current.contains(e.target))
      setHovered((prev) => (prev === inside ? prev : inside))
    }
    // Sichqoncha oynadan (brauzerdan) chiqib ketdi
    const onOut = (e: PointerEvent) => { if (!e.relatedTarget) setHovered(false) }
    document.addEventListener('pointermove', onMove, { passive: true })
    document.addEventListener('pointerout', onOut, { passive: true })
    return () => { document.removeEventListener('pointermove', onMove); document.removeEventListener('pointerout', onOut) }
  }, [])
  const closeForm = useCallback(() => {
    setFormOpen(false)
    // O'chib ketgan maydon fokusni olib ketadi — klaviatura fokusi panelda qolganmi, qayta tekshiriladi
    requestAnimationFrame(() => setFocused(Boolean(wrapRef.current?.querySelector(':focus-visible'))))
  }, [])
  const reduce = !!useReducedMotion()
  useEffect(() => {
    if (process.env.NODE_ENV === 'production') return
    ;(window as any).__pfTickerCountdown = (seconds: number | null, title = 'Sinov kitobi') => {
      if (seconds == null) { setFake(null); return }
      const at = Date.now() + seconds * 1000
      setFake({ key: 'cd-test', tone: 'red', icon: AlarmClock, count: null, text: `ORD-000 ${title}`, countdownTo: at,
        dueLabel: new Date(at).toLocaleTimeString('uz-UZ', { timeZone: 'Asia/Tashkent', hour: '2-digit', minute: '2-digit', hour12: false }) })
      setShownKey('cd-test')
    }
    return () => { delete (window as any).__pfTickerCountdown }
  }, [])

  // Qo'lda qo'shilgan xabarlar: ochilganda, kimdir qo'shganda/o'chirganda (Realtime signal), oynaga qaytganda
  // (ko'pi bilan daqiqada bir) va zaxira sifatida 10 daqiqada bir.
  // Oldin har 30 s da so'ralardi — Vercel CPU sarfining eng kattasi edi (HOLAT.md N7)
  const lastLoadRef = useRef(0)
  const loadCustom = useCallback(async () => {
    lastLoadRef.current = Date.now()
    const v = mutationRef.current
    try {
      const r = await fetch('/api/ticker-messages', { cache: 'no-store' })
      if (!r.ok || v !== mutationRef.current) return
      const j = await r.json()
      if (v !== mutationRef.current || !Array.isArray(j?.messages)) return
      setCustom((j.messages as CustomMessage[]).filter((m) => !deletedRef.current.has(m.id)))
    } catch { /* tarmoq yo'q — eskisi qoladi */ }
  }, [])
  useEffect(() => {
    void loadCustom()
    const t = setInterval(() => { if (!document.hidden) void loadCustom() }, POLL_MS)
    const onFocus = () => { if (Date.now() - lastLoadRef.current > 60_000) void loadCustom() }
    window.addEventListener('focus', onFocus)
    // Xabar qo'shilsa/o'chirilsa server bo'sh signal yuboradi (app/api/ticker-messages/route.ts) — darhol yangilanadi
    const supabase = createClient()
    const ch = supabase
      .channel('pf-ticker')
      .on('broadcast', { event: 'changed' }, () => void loadCustom())
      .subscribe()
    return () => { clearInterval(t); window.removeEventListener('focus', onFocus); void supabase.removeChannel(ch) }
  }, [loadCustom])

  // Ekrandagi xabar: kaliti bo'yicha; yo'qolgan bo'lsa (masalan soni 0 bo'ldi) — o'sha o'rindagisi
  let active = shownKey ? items.findIndex((it) => it.key === shownKey) : -1
  if (active < 0) active = items.length ? Math.min(lastPosRef.current, items.length - 1) : 0
  lastPosRef.current = active
  const current = items[active]
  const auto = items.length > 1 && !reduce
  const itemsRef = useRef(items)
  itemsRef.current = items

  // Teskari sanoq ekranda turganda — har soniyada yangilanadi (holat faqat soniya almashganda o'zgaradi)
  const liveTo = current?.countdownTo ?? null
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000))
  useEffect(() => {
    if (liveTo == null) return
    // Sahifa ko'rinmayotganda sanalmaydi: brauzer animatsiyalarni to'xtatadi va har soniyadagi eski raqamlar to'planib qolardi
    const tick = () => { if (!document.hidden) setNowSec(Math.floor(Date.now() / 1000)) }
    tick()
    const t = setInterval(tick, 250)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick) }
  }, [liveTo])
  const leftMs = liveTo == null ? 0 : liveTo - nowSec * 1000
  // Ekrandagi yozuv: teskari sanoqda — "qoldi:" yoki "keçikdi:" + buyurtma
  const shownText = !current ? '' : liveTo == null ? current.text : `${leftMs >= 0 ? 'qoldi:' : 'keçikdi:'} ${current.text}`
  // Teskari sanoq: vaqt bor ekan — sariq; muddat ötgan zahoti — qizil (qizil faqat keçikiş uçun)
  const tone: Tone | undefined = !current ? undefined : liveTo != null ? (leftMs < 0 ? 'red' : 'amber') : current.tone

  useEffect(() => {
    if (paused || !auto) return
    // Sahifa ko'rinmayotganda (boshqa vkladka, yig'ilgan oyna) aylanmaydi — animatsiyalar to'planib qolmasin
    const t = setInterval(() => {
      if (document.hidden) return
      const list = itemsRef.current
      if (!list.length) return
      setShownKey(list[(lastPosRef.current + 1) % list.length].key)
    }, ROTATE_MS)
    return () => clearInterval(t)
  }, [paused, auto, cycle])

  const addMessage = async (count: number | null, text: string) => {
    const r = await fetch('/api/ticker-messages', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ count, text }),
    })
    const j = await r.json().catch(() => null)
    if (!r.ok || !j?.message) throw new Error(j?.error || 'Saqlab bölmadi')
    const msg = j.message as CustomMessage
    mutationRef.current++
    setCustom((prev) => [...prev.filter((x) => x.id !== msg.id), msg])
    // Yangi xabar darhol ekranda ko'rinadi va to'liq 3 soniya turadi
    setShownKey(`msg-${msg.id}`)
    setCycle((c) => c + 1)
  }
  // Faqat qo'lda yozilgan xabar o'chadi; avtomatik xabarda bosish hech narsa qilmaydi
  const canRemove = Boolean(current?.customId)
  const removeCurrent = async () => {
    const id = current?.customId
    if (!id) return
    // Xabar hammaning ekranidan öçadi va qaytarib bölmaydi — tasdiq söraladi (oldin bir bosişda öçardi)
    const shown = current?.text || ''
    if (!(await confirmDialog({
      title: 'Xabar öçirilsinmi?',
      message: shown ? `«${shown}» — barça xodimlarning ekranidan öçadi.` : 'Xabar barça xodimlarning ekranidan öçadi.',
      tone: 'danger',
      confirmLabel: 'Öçiriş',
    }))) return
    // O'chirilganning o'rniga keyingisi chiqadi (oddiy almashinish animatsiyasi bilan) va taymer shu paytdan boshlanadi
    const rest = items.filter((it) => it.customId !== id)
    mutationRef.current++
    deletedRef.current.add(id)
    setCustom((prev) => prev.filter((x) => x.id !== id))
    setShownKey(rest.length ? rest[active % rest.length].key : null)
    setCycle((c) => c + 1)
    const r = await fetch(`/api/ticker-messages?id=${id}`, { method: 'DELETE' }).catch(() => null)
    if (!r || !r.ok) { deletedRef.current.delete(id); mutationRef.current++; void loadCustom() }
  }

  if (!current && !canManage) return null

  return (
    <MotionProvider>
      <div
        ref={wrapRef}
        // Faqat klaviatura fokusi to'xtatadi: sichqoncha bilan bosilgan tugma fokusni ushlab qolsa ham panel aylanaveradi
        onFocus={(e) => setFocused((e.target as HTMLElement).matches(':focus-visible'))}
        onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false) }}
        className="flex w-full max-w-[54rem] items-center justify-center gap-2"
      >
      {/* O'ngdagi tugmalar kengligidagi ko'rinmas joy — panelning o'zi aynan markazda turadi */}
      {/* Faqat keng ekranda — noutbukda bu bo'sh joy panelni behuda toraytirardi */}
      {canManage && current && <span aria-hidden="true" className="hidden 2xl:block w-[calc(80px+0.5rem)] shrink-0" />}
      {current && (
      <div
        // Shisha chekkasi: 1px yorug'lik gradienti (yuqori-chapdan tushgandek)
        className="tk-frame min-w-0 flex-1 rounded-[calc(12*var(--px))] p-px"
      >
        <div data-tone={tone} className="ticker-glass tk-glass relative h-[calc(38*var(--px))] overflow-hidden rounded-[calc(11*var(--px))] backdrop-blur-xl backdrop-saturate-150">
          {/* Xabar rangidagi nur — rang almashganda ohista o'tadi */}
          <AnimatePresence initial={false}>
            <m.span
              key={tone}
              data-tone={tone}
              aria-hidden="true"
              className="tk-aura pointer-events-none absolute -left-20 -top-[calc(66*var(--px))] h-[calc(184*var(--px))] w-[calc(460*var(--px))]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { duration: 0.7 } }}
              exit={{ opacity: 0, transition: { duration: 0.7 } }}
            />
          </AnimatePresence>
          {/* Yangi xabar kelganda shisha ustidan bir marta yaltiraydi */}
          {!reduce && (
            <span
              key={`glint-${current.key}`}
              aria-hidden="true"
              className="tk-glint pointer-events-none absolute inset-y-0 left-0 w-1/4"
              style={{ animation: 'ticker-glint 1.3s cubic-bezier(0.2, 0.7, 0.2, 1) forwards' }}
            />
          )}
          {/* Yuqori ichki chiziq — shisha qalinligi */}
          <span aria-hidden="true" className="tk-edge pointer-events-none absolute inset-x-4 top-0 h-px" />

          {/* Ekran o'quvchi uchun — faqat matn */}
          {/* Teskari sanoq har soniyada o'qilmasin — ekran o'quvchiga muddat soati aytiladi */}
          <span role="status" aria-live="polite" className="sr-only" suppressHydrationWarning>
            {liveTo == null
              ? `${current.count ?? ''} ${current.text}`
              : leftMs < 0
              ? `${current.text}: muddati ötib ketgan`
              : `${current.text}: muddat bugun ${current.dueLabel || ''}`}
          </span>

          <div className="relative flex h-full items-center gap-2.5 pl-[4px] pr-4">
            {/* Son joyi — kafellar soniga qarab kengayadi/torayadi (layout — transform orqali, sakramaydi) */}
            {/* Son joyi. Kafellar faqat CSS animatsiyasi bilan varaqlanadi (Motion'ning chiqish animatsiyasi emas):
                oldin u ba'zan yarim yo'lda to'xtab, kafelda ikki raqam qiyshiq ustma-ust qotib qolardi */}
            <span className="relative flex h-[calc(30*var(--px))] shrink-0 items-center" aria-hidden="true">
              {current.count === null && liveTo == null
                ? <IconTile key="icon" icon={current.icon} itemKey={current.key} />
                : <Flap key="flap" value={liveTo != null ? fmtCountdown(leftMs) : current.count!} itemKey={current.key} live={liveTo != null} />}
            </span>

            {/* Yozuv ekran o'quvchidan yashirin (yuqoridagi status o'qiydi) — faqat buyurtma raqami tugmasi ochiq */}
            <div className="relative h-full min-w-0 flex-1">
              <AnimatePresence mode="popLayout" initial={false}>
                <m.p
                  key={current.key}
                  variants={reduce ? LINE_CALM : LINE}
                  initial="hidden"
                  animate="show"
                  exit="exit"
                  // Tor ekranda sig'magan oxiri keskin kesilmaydi — ohista so'nadi (qisqa xabarga ta'sir qilmaydi)
                  className="tk-text absolute inset-0 flex items-center overflow-hidden whitespace-nowrap text-[length:calc(14*var(--px))] sm:text-[length:calc(15*var(--px))] 2xl:text-[length:calc(16*var(--px))] font-semibold tracking-[-0.01em] [mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)]"
                >
                  {shownText.split(' ').map((w, i) => {
                    const { orderId, orderNumber } = current
                    if (orderId && orderNumber && w === orderNumber) {
                      return (
                        <m.span key={i} variants={reduce ? WORD_CALM : WORD} className="inline-block mr-[0.3em]">
                          <button
                            type="button"
                            onClick={() => scrollToOrderCard(orderId, reduce)}
                            aria-label={`${orderNumber} buyurtmasini Kanbanda körsatiş`}
                            title="Kanbanda körsatiş"
                            className="cursor-pointer rounded-md underline decoration-dotted decoration-2 underline-offset-[4px] outline-none hover:decoration-solid focus-visible:ring-2 focus-visible:ring-blue-500"
                          >
                            {w}
                          </button>
                        </m.span>
                      )
                    }
                    return <m.span key={i} aria-hidden="true" variants={reduce ? WORD_CALM : WORD} className="inline-block mr-[0.3em]">{w}</m.span>
                  })}
                </m.p>
              </AnimatePresence>
            </div>

          </div>
        </div>
      </div>
      )}

      {canManage && (
        <div className="relative hidden sm:flex shrink-0 items-center gap-2">
          <button
            type="button"
            data-ticker-add="true"
            onClick={() => (formOpen ? closeForm() : setFormOpen(true))}
            aria-expanded={formOpen}
            aria-label="Xabar qöşiş"
            title="Xabar qöşiş"
            className="tk-btn grid h-10 w-10 place-items-center rounded-[calc(12*var(--px))] outline-none"
          >
            <Plus className="h-5 w-5" strokeWidth={2.3} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => void removeCurrent()}
            // Avtomatik xabarda tugma ko'rinishi o'zgarmaydi — faqat bosish ishlamaydi
            aria-disabled={!canRemove}
            aria-label={canRemove ? 'Ekrandagi xabarni öçiriş' : 'Avtomatik xabar — öçirilmaydi'}
            title={canRemove ? 'Ekrandagi xabarni öçiriş' : 'Avtomatik xabar — öçirilmaydi'}
            className="tk-btn grid h-10 w-10 place-items-center rounded-[calc(12*var(--px))] outline-none"
          >
            <Trash2 className="h-4 w-4" strokeWidth={2.1} aria-hidden="true" />
          </button>
          {formOpen && <AddForm onClose={closeForm} onSubmit={addMessage} />}
        </div>
      )}
      </div>
    </MotionProvider>
  )
}

/** Xabar qo'shish oynasi: son (ixtiyoriy) va yozuv. Enter — qo'shadi, Esc yoki tashqariga bosish — yopadi */
function AddForm({ onClose, onSubmit }: { onClose: () => void; onSubmit: (count: number | null, text: string) => Promise<void> }) {
  const [count, setCount] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const boxRef = useRef<HTMLFormElement>(null)
  const numRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    numRef.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement
      // "+" tugmasining o'zi oynani yopib-ochadi — bu yerda e'tiborsiz
      if (boxRef.current && !boxRef.current.contains(t) && !t.closest?.('[data-ticker-add]')) onClose()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown, true)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pointerdown', onDown, true) }
  }, [onClose])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const t = text.replace(/\s+/g, ' ').trim()
    if (!t) { setError('Yozuvni kiriting'); return }
    const n = count.trim() === '' ? null : Number(count)
    if (n !== null && (!Number.isInteger(n) || n < 0 || n > TICKER_COUNT_MAX)) { setError(`Son 0 dan ${TICKER_COUNT_MAX} gacha butun bölsin`); return }
    setBusy(true); setError(null)
    try {
      await onSubmit(n, t)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Saqlab bölmadi')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      ref={boxRef}
      onSubmit={submit}
      aria-label="Panelga xabar qöşiş"
      className="tk-pop absolute right-0 top-[calc(100%+8px)] z-50 w-[calc(340*var(--px))] rounded-2xl p-3.5 max-sm:fixed max-sm:inset-x-3 max-sm:top-20 max-sm:w-auto"
    >
      <div className="flex gap-2">
        <label className="w-24 shrink-0">
          <span className="tk-pop-label block text-xs font-medium">Son</span>
          <input
            ref={numRef}
            type="number"
            inputMode="numeric"
            min={0}
            max={TICKER_COUNT_MAX}
            value={count}
            onChange={(e) => setCount(e.target.value.replace(/\D/g, '').slice(0, String(TICKER_COUNT_MAX).length))}
            placeholder="5"
            className="tk-pop-input mt-1 h-10 w-full rounded-lg px-2.5 text-base font-semibold tabular-nums outline-none"
          />
        </label>
        <label className="min-w-0 flex-1">
          <span className="tk-pop-label block text-xs font-medium">Yozuv</span>
          <input
            type="text"
            value={text}
            maxLength={TICKER_TEXT_MAX}
            onChange={(e) => setText(e.target.value.slice(0, TICKER_TEXT_MAX))}
            placeholder={hasFeature('mes_books') ? 'ta kitob ertaga jönatiladi' : 'ta buyurtma ertaga jönatiladi'}
            className="tk-pop-input mt-1 h-10 w-full rounded-lg px-2.5 text-sm outline-none"
          />
        </label>
      </div>
      <div className="mt-1.5 flex items-start justify-between gap-3 text-2xs">
        <p className="tk-pop-label">Son ixtiyoriy. Xabar öçirilguncha panelda aylanib turadi.</p>
        {/* Qolgan belgilar — panelga sig'adigan chegara */}
        <span className={`shrink-0 tabular-nums font-medium ${text.length >= TICKER_TEXT_MAX ? 'text-rose-600' : 'tk-pop-label'}`} aria-live="polite">
          {text.length}/{TICKER_TEXT_MAX}
        </span>
      </div>
      {error && <p role="alert" className="mt-1.5 text-xs font-medium text-rose-600">{error}</p>}
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onClick={onClose} className="tk-pop-ghost h-9 rounded-lg px-3 text-sm font-medium outline-none">
          Bekor qiliş
        </button>
        <button type="submit" disabled={busy} className="tk-pop-primary h-9 rounded-lg px-4 text-sm font-semibold outline-none disabled:opacity-60">
          {busy ? 'Saqlanmoqda…' : 'Qöşiş'}
        </button>
      </div>
    </form>
  )
}

/**
 * Kafel yuzi: qiymat (kalit) almashganda eski yuzi pastga ag'darilib ketadi, yangisi yuqoridan tushadi.
 * Faqat CSS animatsiyasi (app/globals.css → .tk-flip-in / .tk-flip-out): u yarim yo'lda to'xtab qolmaydi —
 * oxirigacha boradi yoki (kadr berilmasa ham) yakuniy holatida turadi. Eski yuz tugagach olib tashlanadi;
 * olib tashlanmasa ham u shaffof holatda qoladi va ko'rinmaydi.
 */
function FlipFace({ faceKey, children, delayMs = 0, className, suppress }: {
  faceKey: string
  children: React.ReactNode
  delayMs?: number
  className: string
  suppress?: boolean
}) {
  const [prev, setPrev] = useState<{ key: string; node: React.ReactNode } | null>(null)
  const last = useRef<{ key: string; node: React.ReactNode }>({ key: faceKey, node: children })
  useLayoutEffect(() => {
    if (last.current.key !== faceKey) setPrev(last.current)
    last.current = { key: faceKey, node: children }
  })
  const delay = { animationDelay: `${delayMs}ms` }
  return (
    <>
      {prev && prev.key !== faceKey && (
        <span
          key={`out-${prev.key}`}
          className={cn(className, 'tk-flip-out')}
          style={{ animationDelay: `${Math.round(delayMs / 2)}ms` }}
          onAnimationEnd={() => setPrev((p) => (p && p.key === prev.key ? null : p))}
        >
          {prev.node}
        </span>
      )}
      <span key={`in-${faceKey}`} className={cn(className, 'tk-flip-in')} style={delay} suppressHydrationWarning={suppress}>
        {children}
      </span>
    </>
  )
}

/** Sonsiz xabar: kafel ichida ikonka (son kafeli o'rnida, xuddi shunday varaqlanadi) */
function IconTile({ icon: Icon, itemKey }: { icon: LucideIcon; itemKey: string }) {
  return (
    <span className="tk-fade-in flex shrink-0">
      <span className="tk-tile relative h-[calc(30*var(--px))] w-[calc(30*var(--px))] overflow-hidden rounded-[calc(7*var(--px))]">
        <FlipFace faceKey={itemKey} delayMs={50} className="tk-num absolute inset-0 grid place-items-center">
          <Icon className="h-4 w-4" strokeWidth={2.3} />
        </FlipFace>
        <span className="tk-shine pointer-events-none absolute inset-x-0 top-0 h-1/2" />
      </span>
    </span>
  )
}

/** Vokzal tablosidagidek son: har raqam o'z kafelida, xabar almashganda chapdan o'ngga varaqlanadi */
function Flap({ value, itemKey, live = false }: {
  /** Son yoki "1:05:32" kabi vaqt (":" — kafelsiz ajratgich) */
  value: number | string
  itemKey: string
  /** Jonli sanoq: raqam almashganda darhol varaqlanadi (navbat bilan kechiktirilmaydi) */
  live?: boolean
}) {
  const digits = String(value).split('')
  // Har bir kafelda raqam har almashganda yangi kalit oladi — raqam tez qaytsa ham (1 → 2 → 1) yangi yuz chiqadi
  const versions = useRef(new Map<string, { d: string; n: number }>())
  const flipKey = (slot: number, d: string) => {
    const k = `${itemKey}:${slot}`
    const v = versions.current.get(k)
    if (!v) { versions.current.set(k, { d, n: 0 }); return `${k}:0` }
    if (v.d !== d) { v.d = d; v.n += 1 }
    return `${k}:${v.n}`
  }
  return (
    <span className="tk-fade-in flex shrink-0 gap-1">
      {digits.map((d, i) => {
        // Kafel o'ngdan sanaladi — raqamlar soni o'zgarsa ham birliklar kafeli joyida qoladi.
        // Yangi kafel kichikdan kattalashib chiqadi (CSS); ortiqchasi darhol olib tashlanadi
        const slot = digits.length - 1 - i
        if (d === ':') {
          return <span key={`c${slot}`} className="tk-num grid h-[calc(30*var(--px))] w-[calc(6*var(--px))] place-items-center text-[length:calc(20*var(--px))] font-bold leading-none">:</span>
        }
        return (
          // Kafel panel chetidan har tomondan 4px ichkarida, burchagi 11 − 4 = 7px — panel burchagi bilan bir markazli
          <span key={slot} className="tk-tile tk-tile-in relative h-[calc(30*var(--px))] w-[calc(22*var(--px))] 2xl:w-[calc(25*var(--px))] overflow-hidden rounded-[calc(7*var(--px))]">
            <FlipFace
              faceKey={flipKey(slot, d)}
              delayMs={live ? 0 : 50 + i * 80}
              // Jonli sanoqda server va brauzer soniyasi farq qiladi — keyingi tikda o'zi to'g'rilanadi
              suppress={live}
              className="tk-num absolute inset-0 grid place-items-center text-[length:calc(18*var(--px))] 2xl:text-[length:calc(20*var(--px))] font-bold leading-none tabular-nums"
            >
              {d}
            </FlipFace>
            {/* Tablo kafelining o'rta chizig'i va yuqori yarmidagi yorug'lik */}
            <span className="tk-split pointer-events-none absolute inset-x-0 top-1/2 h-px" />
            <span className="tk-shine pointer-events-none absolute inset-x-0 top-0 h-1/2" />
          </span>
        )
      })}
    </span>
  )
}
