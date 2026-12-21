'use client'

// Tarix (faqat admin): kim, qachon (soniyasigacha), qaysi mijozning qaysi buyurtmasida nima qildi.
// Kun bo'yicha guruhlangan; qator bosilsa — shu joyda ochiladi: tafsilotlar va shu buyurtmaning to'liq tarixi.
// Jonli: yangi harakat bo'lsa, ro'yxat o'zi yangilanadi (yangi qatorlar qisqa vaqt ajralib turadi).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { isStaleData } from '@/lib/perf/freshness'
import Link from 'next/link'
import { ChevronDown, ExternalLink, History, Loader2, Search } from 'lucide-react'
import { SelectMenu } from '@/components/ui/select-menu'
import { DateRangePicker } from '@/components/activity/DateRangePicker'
import { createClient } from '@/lib/supabase/client'
import { POSTPRESS_LABELS, PRINT_TRACK_LABELS } from '@/lib/orders/workflow'
import { cn } from '@/lib/utils'
import { formatCurrency } from '@/lib/utils/format'

type Worker = { id: string; name?: string; count?: number | null }
type Row = {
  id: string
  created_at: string
  actor_id: string | null
  actor_name: string | null
  actor_role: string | null
  action: string
  order_id: string | null
  order_number: string | null
  client_label: string | null
  book_name: string | null
  track: string | null
  from_stage: string | null
  to_stage: string | null
  details: { workers?: Worker[]; note?: string | null; file?: string; kind?: string; replaced?: string[]; from?: number | null; to?: number | null; field?: string; clientChanged?: boolean; files?: number; changes?: string[]; money?: Money } | null
}
type Staff = { id: string; name: string; role: string; active: boolean }

/** Harakat nomi va rangi (rang — faqat kichik nuqta: ro'yxat sokin, ko'z harakat turini tez ajratadi) */
const ACTIONS: Record<string, { label: string; dot: string }> = {
  track_start: { label: 'Boşlandi (jarayonda)', dot: 'bg-amber-400' },
  track_done: { label: 'Bajarildi', dot: 'bg-emerald-500' },
  track_reopen: { label: 'Qaytarildi', dot: 'bg-amber-500' },
  issue: { label: 'Muammo bor', dot: 'bg-rose-500' },
  issue_clear: { label: 'Muammo hal qilindi', dot: 'bg-emerald-400' },
  stage_move: { label: 'Bosqiç özgardi', dot: 'bg-blue-500' },
  design_ready: { label: 'Tayyor — bosmaga', dot: 'bg-violet-500' },
  cancel: { label: 'Bekor qilindi', dot: 'bg-slate-500' },
  archive: { label: 'Arxivga', dot: 'bg-teal-500' },
  order_create: { label: 'Yangi buyurtma', dot: 'bg-sky-500' },
  order_edit: { label: 'Buyurtma tahrirlandi', dot: 'bg-sky-400' },
  spec_edit: { label: 'Texnik karta özgardi', dot: 'bg-sky-400' },
  order_delete: { label: 'Buyurtma öçirildi', dot: 'bg-slate-700' },
  defect: { label: 'Brak', dot: 'bg-rose-600' },
  edit_seen: { label: 'Tahrir körildi', dot: 'bg-amber-400' },
  file_upload: { label: 'Fayl yuklandi', dot: 'bg-indigo-400' },
  file_replace: { label: 'Fayl almaştirildi', dot: 'bg-indigo-400' },
  file_copy: { label: 'Fayl nusxalandi', dot: 'bg-indigo-400' },
  file_move: { label: 'Fayl köçirildi (eski buyurtmadan)', dot: 'bg-indigo-400' },
  file_delete: { label: 'Fayl öçirildi', dot: 'bg-slate-400' },
  file_upload_failed: { label: 'Fayl yuklanmadi', dot: 'bg-rose-500' },
  finance_create: { label: 'Kassa: yangi yozuv', dot: 'bg-emerald-500' },
  finance_edit: { label: 'Kassa: tahrirlandi', dot: 'bg-amber-500' },
  finance_delete: { label: 'Kassa: öçirildi', dot: 'bg-rose-600' },
  debt_create: { label: 'Qarzimiz: yangi', dot: 'bg-orange-400' },
  debt_pay: { label: 'Qarzimiz: tölandi', dot: 'bg-emerald-500' },
  debt_delete: { label: 'Qarzimiz: öçirildi', dot: 'bg-rose-600' },
  finance_lock: { label: 'Oy yopildi', dot: 'bg-slate-700' },
  finance_unlock: { label: 'Oy qayta oçildi', dot: 'bg-amber-500' },
  cash_close: { label: 'Kun yopildi (naqd kassa)', dot: 'bg-teal-500' },
}
/** Moliya yozuvi (lib/activity/finance.ts) */
type Money = {
  type: 'income' | 'expense' | 'debt'
  amount: number
  method?: 'cash' | 'card' | null
  date?: string | null
  description?: string | null
  before?: { amount?: number; date?: string | null; description?: string | null; method?: string | null } | null
  allocations?: { order_id: string; amount: number }[] | null
  snapshot?: Record<string, unknown> | null
}
const som = (n: number | undefined) => formatCurrency(n)
const MONEY_TYPE: Record<string, string> = { income: 'Kirim', expense: 'Çiqim', debt: 'Qarz', transfer: 'Ötkazma' }
const METHOD: Record<string, string> = { cash: 'naqd', card: 'karta' }
const STAGES: Record<string, string> = {
  reception: 'PDF buyurtma', design: 'Dizayn TB', design_ready: 'Dizayn TY', print: 'Bosma',
  cutting: 'Bosmadan keyingi', ready: 'Tayyor', delivered: 'Arxiv', cancelled: 'Bekor',
}
const ROLES: Record<string, string> = {
  admin: 'Administrator', manager: 'Menejer', sales: 'Sotuvçi', designer: 'Dizayner', printer: 'Bosmaçi', worker: 'Işçi', accountant: 'Hisobçi',
}
const FILE_KINDS: Record<string, string> = { pdf: 'PDF', cover: 'Muqova', design: 'Corel', approval: 'Tasdiq', reference: 'Namuna', photo: 'Rasm' }
const KINDS = [
  { value: '', label: 'Hamma harakatlar' },
  { value: 'track', label: 'Bajarildi va muammolar' },
  { value: 'stage', label: 'Bosqiç özgarişlari' },
  { value: 'order', label: 'Buyurtma amallari' },
  { value: 'file', label: 'Fayllar' },
  { value: 'defect', label: 'Brak' },
  { value: 'finance', label: 'Moliya' },
]

const trackLabel = (t: string | null) => (t ? (PRINT_TRACK_LABELS as Record<string, string>)[t] || (POSTPRESS_LABELS as Record<string, string>)[t] || t : '')
const tz = 'Asia/Tashkent'
const dayKey = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: tz })
/** 23.11.2026 09:52:18 (Toshkent vaqti) — yil kerak bo'lmasa withYear=false */
function stamp(iso: string, withYear = true) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]))
  return `${p.day}.${p.month}${withYear ? `.${p.year}` : ''} ${p.hour}:${p.minute}:${p.second}`
}
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('uz-UZ', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr']
function dayTitle(key: string) {
  const today = dayKey(new Date().toISOString())
  const y = new Date(); y.setDate(y.getDate() - 1)
  const [, m, d] = key.split('-').map(Number)
  const date = `${d}-${MONTHS[m - 1]}`
  if (key === today) return `Bugun, ${date}`
  if (key === dayKey(y.toISOString())) return `Keça, ${date}`
  return date
}
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return dayKey(d.toISOString()) }

/** Moliya yozuvining tafsilotlari: summa, usul, sana, izoh; tahrirda — oldingi qiymatlar */
function moneyFacts(m: Money): [string, React.ReactNode][] {
  const b = m.before
  const ch = (label: string, now: string, was: string | undefined) => (b && was !== undefined && was !== now ? `${was} → ${now}` : now)
  const out: [string, React.ReactNode][] = [
    ['Turi', MONEY_TYPE[m.type] || m.type],
    ['Summa', ch('Summa', som(m.amount), b?.amount !== undefined ? som(b.amount) : undefined)],
  ]
  if (m.method) out.push(['Usul', ch('Usul', METHOD[m.method] || m.method, b?.method ? METHOD[b.method] || b.method : undefined)])
  if (m.date) out.push(['Sana', ch('Sana', m.date, b?.date ?? undefined)])
  if (m.description || b?.description) out.push(['Izoh', ch('Izoh', m.description || '—', b?.description ?? undefined)])
  if (m.allocations?.length) out.push(['Buyurtmalarga', `${m.allocations.length} ta, jami ${som(m.allocations.reduce((s, a) => s + (Number(a.amount) || 0), 0))}`])
  if (m.snapshot) out.push(['Nusxa', 'Öçirilgan yozuvning töliq nusxasi saqlangan (kerak bölsa tiklaş mumkin)'])
  return out
}

/** Qatordagi qisqa izoh: ish nomi, bosqich o'tishi, fayl nomi ... */
function summary(r: Row): string {
  const d = r.details || {}
  if (r.track) return trackLabel(r.track)
  if (r.action === 'stage_move' || r.action === 'design_ready') return [STAGES[r.from_stage || ''], STAGES[r.to_stage || '']].filter(Boolean).join(' → ')
  if (r.action.startsWith('file_') && d.file) return `${FILE_KINDS[d.kind || ''] || 'Fayl'}: ${d.file}`
  if (r.action === 'order_edit' && d.changes?.length) return d.changes.length > 1 ? `${d.changes[0]} (+${d.changes.length - 1})` : d.changes[0]
  if (r.action === 'spec_edit') return `Karişok: ${d.from ?? '—'} → ${d.to ?? '—'} mm`
  if ((r.action === 'finance_lock' || r.action === 'finance_unlock' || r.action === 'cash_close') && d.note) return d.note
  if (d.money) {
    const m = d.money
    const amt = m.before && m.before.amount !== m.amount ? `${som(m.before.amount)} → ${som(m.amount)}` : som(m.amount)
    return `${MONEY_TYPE[m.type] || ''} ${amt}${m.description ? ` — ${m.description}` : ''}`.trim()
  }
  return ''
}

export function ActivityClient({ initial, financeOnly = false }: {
  /** Hisobçi: faqat moliya yozuvlari (harakat turi tanlovi yöq; server ham kind=finance ni majburlaydi) */
  financeOnly?: boolean
  /** Serverda tayyorlangan odatiy oraliq (oxirgi 7 kun) — sahifa ochilishi bilan ko'rinadi */
  initial?: { from: string; to: string; rows: Row[]; more: boolean; staff: Staff[]; generatedAt?: number }
} = {}) {
  const [from, setFrom] = useState(() => initial?.from ?? daysAgo(6))
  const [to, setTo] = useState(() => initial?.to ?? daysAgo(0))
  const [actor, setActor] = useState('')
  const [kind, setKind] = useState(financeOnly ? 'finance' : '')
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  const [rows, setRows] = useState<Row[] | null>(initial?.rows ?? null)
  const [more, setMore] = useState(Boolean(initial?.more))
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [staff, setStaff] = useState<Staff[]>(initial?.staff ?? [])
  const [open, setOpen] = useState<string | null>(null)
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  const knownIds = useRef<Set<string>>(new Set((initial?.rows || []).map((x) => x.id)))
  // Qaysi filtr uchun ro'yxat allaqachon bor — o'sha filtr qayta so'ralmaydi (serverdan kelgani ham)
  const loadedKey = useRef<string | null>(initial ? JSON.stringify([initial.from, initial.to, '', financeOnly ? 'finance' : '', '']) : null)

  // Qidiruv — yozib bo'lgach (har harfda so'rov yubormaslik uchun)
  useEffect(() => { const t = setTimeout(() => setQuery(q.trim()), 300); return () => clearTimeout(t) }, [q])

  const params = useCallback((extra: Record<string, string> = {}) => {
    const s = new URLSearchParams({ from, to, ...(actor ? { actor } : {}), ...(kind ? { kind } : {}), ...(query ? { q: query } : {}), ...extra })
    return s.toString()
  }, [from, to, actor, kind, query])

  const load = useCallback(async (opts: { live?: boolean } = {}) => {
    setError('')
    try {
      const r = await fetch(`/api/activity?${params(staff.length ? {} : { withStaff: '1' })}`, { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      const list = (j.rows || []) as Row[]
      if (opts.live) {
        const added = list.filter((x) => !knownIds.current.has(x.id)).map((x) => x.id)
        if (added.length) {
          setFresh((prev) => new Set([...Array.from(prev), ...added]))
          setTimeout(() => setFresh((prev) => { const n = new Set(prev); added.forEach((id) => n.delete(id)); return n }), 4000)
        }
      }
      knownIds.current = new Set(list.map((x) => x.id))
      setRows(list)
      setMore(Boolean(j.more))
      if (j.staff) setStaff(j.staff)
    } catch (e: any) {
      setError(e?.message || 'Yuklanmadi')
      setRows((prev) => prev ?? [])
    }
  }, [params, staff.length])

  useEffect(() => {
    const key = JSON.stringify([from, to, actor, kind, query])
    if (loadedKey.current === key) return
    loadedKey.current = key
    setRows(null); setOpen(null); void load()
  }, [from, to, actor, kind, query]) // eslint-disable-line react-hooks/exhaustive-deps

  // Jonli yangilanish: yangi yozuv kelsa — ro'yxat qayta so'raladi (filtrlar o'z joyida qoladi)
  const loadRef = useRef(load)
  loadRef.current = load
  useEffect(() => {
    const supabase = createClient()
    let t: ReturnType<typeof setTimeout> | null = null
    const ch = supabase
      .channel('activity-log')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'activity_log' }, () => {
        if (t) clearTimeout(t)
        t = setTimeout(() => void loadRef.current({ live: true }), 400)
      })
      .subscribe()
    // Fonda oldindan yuklangan (eski) ro'yxat — darhol ko'rinadi, keyin jimgina yangilanadi (HOLAT.md N2)
    if (isStaleData(initial?.generatedAt)) void loadRef.current({ live: true })
    return () => { if (t) clearTimeout(t); void supabase.removeChannel(ch) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function loadMore() {
    if (!rows?.length) return
    setLoadingMore(true)
    try {
      const r = await fetch(`/api/activity?${params({ before: rows[rows.length - 1].created_at })}`, { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      const next = [...rows, ...((j.rows || []) as Row[])]
      knownIds.current = new Set(next.map((x) => x.id))
      setRows(next)
      setMore(Boolean(j.more))
    } catch (e: any) {
      setError(e?.message || 'Yuklanmadi')
    } finally {
      setLoadingMore(false)
    }
  }

  const days = useMemo(() => {
    const out: { key: string; rows: Row[] }[] = []
    for (const r of rows || []) {
      const k = dayKey(r.created_at)
      const last = out[out.length - 1]
      if (last && last.key === k) last.rows.push(r)
      else out.push({ key: k, rows: [r] })
    }
    return out
  }, [rows])

  const actorOptions = useMemo(() => [
    { value: '', label: 'Hamma xodimlar' },
    ...staff.filter((s) => s.active).map((s) => ({ value: s.id, label: s.name })),
  ], [staff])

  return (
    <div className="px-4 sm:px-6 py-5 max-w-5xl mx-auto">
      <header>
        <div className="flex items-center gap-3.5">
        <span className="max-lg:hidden w-11 h-11 rounded-xl bg-slate-900 text-white flex items-center justify-center" aria-hidden="true">
          <History className="w-5 h-5" />
        </span>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Tarix</h1>
          <p className="mt-0.5 text-sm text-slate-500">{financeOnly ? 'Moliya: kim, qaçon, qaysi kirim yoki çiqimni qöşdi, özgartirdi yoki öçirdi' : 'Kim, qaçon va qaysi buyurtmada nima qildi'}</p>
        </div>
        </div>
      </header>

      {/* Filtrlar: davr (saytning o'z kalendari — brauzerning standart sana maydoni emas), xodim, harakat, qidiruv */}
      <div className="mt-3 flex flex-wrap items-center gap-2.5">
        <DateRangePicker from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b) }} />
        <SelectMenu value={actor} options={actorOptions} onChange={setActor} ariaLabel="Xodim" className="h-10 min-w-[calc(150*var(--px))] flex-1 sm:flex-none sm:min-w-[calc(190*var(--px))]" />
        {!financeOnly && <SelectMenu value={kind} options={KINDS} onChange={setKind} ariaLabel="Harakat turi" className="h-10 min-w-[calc(150*var(--px))] flex-1 sm:flex-none sm:min-w-[calc(200*var(--px))]" />}
        <label className="relative flex-1 min-w-[calc(220*var(--px))]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Mijoz, buyurtma raqami yoki kitob"
            aria-label="Qidiruv" className="h-10 w-full pl-9 pr-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
        </label>
      </div>

      <div className="mt-3">
        {rows === null ? (
          <div className="py-16 flex justify-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin" aria-label="Yuklanmoqda" /></div>
        ) : error && !rows.length ? (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-800">{error}</p>
        ) : !rows.length ? (
          <p className="rounded-xl border border-slate-200 bg-white px-5 py-10 text-sm text-slate-500 text-center">
            Bu davrda harakat yöq. Sanani yoki filtrlarni özgartirib köring.
          </p>
        ) : (
          <div className="space-y-4">
            {days.map((d) => (
              <section key={d.key} aria-label={dayTitle(d.key)}>
                {/* Kun sarlavhasi pastga surilganda tepada yopishib turadi — qaysi kun ekani doim ko'rinadi */}
                <h2 className="sticky top-2 z-10 mb-2 inline-flex items-baseline gap-2 rounded-lg bg-white/85 px-3 py-1.5 text-sm font-semibold text-slate-900 shadow-sm ring-1 ring-slate-200/70 backdrop-blur-md">
                  {dayTitle(d.key)}
                  <span className="font-normal text-slate-500 tabular-nums">{d.rows.length} ta harakat</span>
                </h2>
                <ul className="relative rounded-xl border border-slate-200 bg-white overflow-hidden">
                  {d.rows.map((r) => (
                    <ActivityRow key={r.id} row={r} open={open === r.id} fresh={fresh.has(r.id)} onToggle={() => setOpen(open === r.id ? null : r.id)} />
                  ))}
                </ul>
              </section>
            ))}
            {more && (
              <div className="flex justify-center">
                <button type="button" onClick={loadMore} disabled={loadingMore}
                  className="h-10 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 inline-flex items-center gap-1.5 outline-none focus-visible:ring-2 focus-visible:ring-blue-300 disabled:opacity-50">
                  {loadingMore && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />} Yana körsatiş
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * Qator — vaqt chizig'idagi bitta nuqta: chapda soat, o'rtada vertikal chiziq va harakat rangidagi nuqta,
 * o'ngda kim, nima qildi va qaysi buyurtmada. Chiziq kun bo'yi uzilmaydi — ketma-ketlik bir qarashda o'qiladi.
 */
function ActivityRow({ row: r, open, fresh, onToggle }: { row: Row; open: boolean; fresh: boolean; onToggle: () => void }) {
  const a = ACTIONS[r.action] || { label: r.action, dot: 'bg-slate-400' }
  const sub = summary(r)
  return (
    <li className={cn('relative transition-colors duration-700', fresh && 'bg-blue-50/70 dark:bg-blue-400/10')}>
      {/* Vaqt chizig'i (soat ustuni va nuqta orasida) */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-[calc(96*var(--px))] sm:left-[calc(104*var(--px))] w-px bg-slate-200" />
      <button type="button" onClick={onToggle} aria-expanded={open}
        className="relative w-full text-left flex items-start gap-3 px-4 sm:px-5 py-2.5 hover:bg-slate-50/80 focus-visible:bg-slate-50 outline-none">
        <time dateTime={r.created_at} className="w-[calc(64*var(--px))] shrink-0 pt-px text-sm font-medium text-slate-500 tabular-nums">{timeOf(r.created_at)}</time>
        <span className="relative w-[calc(9*var(--px))] shrink-0 self-stretch" aria-hidden="true">
          {/* Halqa — kartaning fon rangida (chiziqni nuqta atrofida "kesadi"); qorong'ida — to'q fon */}
          <span className={cn('absolute left-0 top-[calc(7*var(--px))] w-[calc(9*var(--px))] h-[calc(9*var(--px))] rounded-full ring-4 ring-white dark:ring-[#141d33]', a.dot)} />
        </span>
        <span className="min-w-0 flex-1 pl-1">
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-sm font-semibold text-slate-900">{a.label}</span>
            {sub && <span className="text-sm text-slate-600 truncate">{sub}</span>}
          </span>
          <span className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 text-sm">
            <span className="font-medium text-slate-700">{r.actor_name || 'Nomaʼlum'}</span>
            {r.actor_role && <span className="text-xs text-slate-400">{ROLES[r.actor_role] || r.actor_role}</span>}
          </span>
          {(r.order_number || r.client_label) && (
            <span className="mt-1 flex min-w-0 items-center gap-2 text-sm text-slate-500">
              {r.order_number && (
                <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-px text-xs font-semibold text-slate-700 tabular-nums">{r.order_number}</span>
              )}
              {r.client_label && <span className="shrink-0 text-slate-600">{r.client_label}</span>}
              {r.book_name && <span className="truncate">{r.book_name}</span>}
            </span>
          )}
        </span>
        <ChevronDown className={cn('w-4 h-4 mt-1 shrink-0 text-slate-300 transition-transform duration-200', open && 'rotate-180 text-slate-500')} aria-hidden="true" />
      </button>
      {open && <ActivityDetails row={r} />}
    </li>
  )
}

function ActivityDetails({ row: r }: { row: Row }) {
  const [timeline, setTimeline] = useState<Row[] | null>(null)
  // Yuklanmasa — bo'sh tarix emas, xato ko'rsatiladi (HOLAT.md I2)
  const [timelineErr, setTimelineErr] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!r.order_id) { setTimeline([]); return }
    let off = false
    setTimelineErr(false)
    fetch(`/api/activity?order=${r.order_id}`, { cache: 'no-store' })
      .then((x) => { if (!x.ok) throw new Error(String(x.status)); return x.json() })
      .then((j) => { if (!off) setTimeline(((j.rows || []) as Row[]).slice().reverse()) })
      .catch(() => { if (!off) { setTimelineErr(true); setTimeline([]) } })
    return () => { off = true }
  }, [r.order_id, attempt])

  const d = r.details || {}
  const facts: [string, React.ReactNode][] = [
    ['Vaqt', stamp(r.created_at)],
    ['Kim', `${r.actor_name || 'Nomaʼlum'}${r.actor_role ? ` (${ROLES[r.actor_role] || r.actor_role})` : ''}`],
    ...(r.client_label ? [['Mijoz', r.client_label] as [string, React.ReactNode]] : []),
    ...(r.order_number ? [['Buyurtma', r.order_number] as [string, React.ReactNode]] : []),
    ...(r.book_name ? [['Kitob', r.book_name] as [string, React.ReactNode]] : []),
    ...(r.track ? [['Iş', trackLabel(r.track)] as [string, React.ReactNode]] : []),
    ...(r.from_stage || r.to_stage ? [['Bosqiç', [STAGES[r.from_stage || ''], STAGES[r.to_stage || '']].filter(Boolean).join(' → ')] as [string, React.ReactNode]] : []),
    ...(d.workers?.length ? [[r.action === 'defect' ? 'Brak' : 'Kim işladi', d.workers.map((w) => `${w.name || '—'}${w.count ? ` — ${w.count} ta` : ''}`).join(', ')] as [string, React.ReactNode]] : []),
    ...(d.changes?.length ? [['Özgarişlar', <ul key="c" className="list-disc pl-4">{d.changes.map((c) => <li key={c}>{c}</li>)}</ul>] as [string, React.ReactNode]] : []),
    ...(d.note ? [['Izoh', d.note] as [string, React.ReactNode]] : []),
    ...(d.file ? [['Fayl', `${FILE_KINDS[d.kind || ''] ? `${FILE_KINDS[d.kind || '']}: ` : ''}${d.file}`] as [string, React.ReactNode]] : []),
    ...(d.replaced?.length ? [['Almaştirilgan', d.replaced.join(', ')] as [string, React.ReactNode]] : []),
    ...(d.money ? moneyFacts(d.money) : []),
  ]

  return (
    <div className="px-4 sm:px-5 pb-5 sm:pl-[calc(124*var(--px))] bg-slate-50/60 border-t border-slate-100">
      <dl className="pt-4 grid grid-cols-[110px_1fr] gap-x-4 gap-y-1.5 text-sm">
        {facts.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-slate-500">{k}</dt>
            <dd className="text-slate-900 break-words">{v}</dd>
          </div>
        ))}
      </dl>

      {r.order_id && (
        <div className="mt-5">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-700">Shu buyurtma tarixi</h3>
            <Link href={`/orders/${r.order_id}/tech-card`} className="inline-flex items-center gap-1 text-sm text-blue-600 hover:text-blue-700 hover:underline underline-offset-4">
              Texnik karta <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
          {timelineErr ? (
            <p role="alert" className="mt-3 text-sm text-rose-700">
              Buyurtma tarixi yuklanmadi.{' '}
              <button type="button" onClick={() => setAttempt((n) => n + 1)} className="font-semibold underline underline-offset-2">Qayta uriniş</button>
            </p>
          ) : timeline === null ? (
            <Loader2 className="mt-3 w-4 h-4 text-slate-400 animate-spin" aria-label="Yuklanmoqda" />
          ) : (
            <ol className="mt-3 relative border-l border-slate-200 ml-1.5 space-y-2.5">
              {timeline.map((t) => {
                const a = ACTIONS[t.action] || { label: t.action, dot: 'bg-slate-400' }
                const sub = summary(t)
                return (
                  <li key={t.id} className={cn('pl-4 relative text-sm', t.id === r.id && 'font-medium')}>
                    <span className={cn('absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-[#141d33]', a.dot)} aria-hidden="true" />
                    <span className="text-slate-500 tabular-nums">
                      {stamp(t.created_at, false)}
                    </span>
                    <span className="mx-1.5 text-slate-300">·</span>
                    <span className="text-slate-900">{a.label}</span>
                    {sub && <span className="text-slate-600"> — {sub}</span>}
                    <span className="text-slate-500"> ({t.actor_name || 'Nomaʼlum'})</span>
                  </li>
                )
              })}
            </ol>
          )}
        </div>
      )}
    </div>
  )
}
