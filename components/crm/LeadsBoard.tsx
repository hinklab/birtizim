'use client'

// CRM: Call center lidlari — kanban (5 bosqich). Reja: REJA-call-center-crm.md (2026-11-26).
// Ma'lumot: /api/leads (server), jonli yangilanish — Supabase Realtime (leads jadvali).
//
// Tezlik (qotmasin):
//  • Ustun — kanban-glass-col (bitta xiralashtirish); karta — liquid-glass, ustun ichida o'z xiralashtirishi o'chiq (globals.css).
//  • Kartalar memo: yangilanishda o'zgarmagan lid eski obyekt bo'lib qoladi — uning kartasi qayta chizilmaydi.
//  • Har ustun o'z ichida aylanadi — sahifa cho'zilmaydi, xira yuza kichik.
//  • Harakat faqat bitta joyda: yangi lid kelganda karta ohista paydo bo'ladi (CSS, transform/opacity).

import { useDashboardUser } from '@/components/layout/dashboard-shell'
import { usePersistentState } from '@/lib/hooks/usePersistentState'
import { moduleReady, takePreload } from '@/lib/moduleTransition'
import { downloadCsv, toCsv } from '@/lib/csv'
import { LeadImport } from '@/components/crm/LeadImport'
import { LeadTasks } from '@/components/crm/LeadTasks'
import { CallEntry, LeadCalls, useLeadCalls } from '@/components/crm/LeadCalls'
import { MyPenalties } from '@/components/crm/MyPenalties'
import { TalkTime } from '@/components/crm/TalkTime'
import { applyLeadForm, leadForm, visibleFields } from '@/lib/crm/fields'
import { hasFeature, manychatPage } from '@/lib/company/features'
import { useCompanyConfig } from '@/lib/company/context'
import { DateInput } from '@/components/ui/date-input'
import { PhoneInput } from '@/components/ui/phone-input'
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { RequestForm } from '@/components/design/RequestForm'
import { ChatPanel, chOf, type ChannelSpec, type ChatChannel, type ChatMsg } from '@/components/crm/ChatPanel'
import { SplitWindow, SPLIT_HEAD_H, useSplitClose, useWide } from '@/components/crm/SplitWindow'
import { MobileLeadShell } from '@/components/crm/MobileLeadSections'
import { MotionProvider } from '@/components/motion/MotionProvider'
import { useRouter, useSearchParams } from 'next/navigation'
import { DndContext, DragOverlay, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from '@dnd-kit/core'
import { LeftMouseSensor } from '@/lib/dnd/LeftMouseSensor'
import { InstagramLogo, TelegramLogo } from '@/components/crm/BrandIcons'
import { showToast, showUndoToast } from '@/components/ui/undo-toast'
import { formatDayTime, formatNumber } from '@/lib/utils/format'
import {
  AlertTriangle, Archive, CalendarClock, Loader2, MoreVertical, Phone, Plus, RefreshCw,
  Search, UserRound, X, ChevronDown, Download, Upload, SlidersHorizontal, Users, MessagesSquare, ClipboardList, History, } from 'lucide-react'
import Link from 'next/link'
import { cn } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'
import { formatClientLabel } from '@/lib/orders/displayNumber'
import dynamic from 'next/dynamic'
import { Modal } from '@/components/ui/modal'

// "Mijoz qöşiş" oynasi — mijozlar sahifasidagi bilan bir xil (bir xil qoidalar, ID); faqat kerak bölganda yuklanadi
const AddClientModal = dynamic(() => import('@/app/(dashboard)/clients/ClientsClient').then((m) => m.AddClientModal), { ssr: false })
import { SelectMenu } from '@/components/ui/select-menu'
import { DateRangePicker } from '@/components/activity/DateRangePicker'
import { alertDialog, confirmDialog } from '@/components/ui/app-dialog'
import { LEAD_RULES, LEAD_STAGES, LEAD_STAGE_LABELS, ORDER_STAGE_FOR_LEAD, applyStageConfig, attemptCounts, boardColumns, columnOfLead, orderedStages, stageLabelOfLead, type LeadStage } from '@/lib/crm/stages'
import { durationText, leadObligations, obligationState, setCrmWork, workDayEnd, type Obligation } from '@/lib/crm/obligations'

type Reason = { id: string; kind: 'thinking' | 'lost'; label: string; sort: number; active: boolean }
type Manager = { id: string; full_name: string; role: string }
export type Lead = {
  id: string
  /** 'main' | 'uv' — UV Instagram profilidan kelgan lid (2026-12-07) */
  line?: 'main' | 'uv' | null
  created_at: string
  source: string
  phone: string | null
  telegram: string | null
  instagram: string | null
  contact_raw: string | null
  first_message: string | null
  messages: { text: string; at: string; from?: 'client' | 'bot' | 'manager'; channel?: 'telegram' | 'instagram' }[]
  /** Röyxatda yozişma to'liq emas (har kanalning oxirgi xabari, 2026-12-14): jami xabarlar soni va «to'liq emas» belgisi.
   *  To'liq yozişma lid oçilganda olinadi — useLeadMessages */
  msg_count?: number
  msgs_partial?: boolean
  updated_at?: string | null
  /** Joriy bosqiçga qaçon tuşgan (server, aloqa tarixidan) — majburiyat muddati uçun */
  stage_since?: string | null
  /** Sörov tafsiloti: maydon kaliti → qiymat (maydonlar — kompaniya sozlamasi, lib/crm/fields.ts) */
  request: { product?: string | null; qty?: number | null; details?: string | null; amount?: number | null; [key: string]: string | number | null | undefined }
  stage: LeadStage
  /** Kompaniya qöşgan bosqiç (bölsa) — taxtada alohida ustun; asosiy bosqiç özgarmaydi */
  substage?: string | null
  reason_id: string | null
  reason_note: string | null
  next_contact_at: string | null
  attempts: number
  last_attempt_at: string | null
  first_contact_at: string | null
  assigned_to: string | null
  repeat_count: number
  last_inbound_at: string
  order_id: string | null
  archived_at: string | null
  result: string | null
  /** Eng yaqin oçiq vazifa muddati va oxirgi bajarilgan vazifa vaqti ("Jarayon"dagi lidlar uçun, server qöşadi) */
  open_task_due?: string | null
  task_done_at?: string | null
  /** Telegram Business chati (L23) — bor bo'lsa saytdan yozish mumkin */
  telegram_chat_id?: number | null
  /** ManyChat kontakti (Instagram suhbati, L23) va bot jim turgan vaqt (menejer suhbatni olgan) */
  manychat_contact_id?: string | null
  /** Mijozning Telegram / Instagram'dagi ismi (suhbat sarlavhasida) */
  tg_name?: string | null
  ig_name?: string | null
  bot_paused_until?: string | null
  reason: { id: string; kind: string; label: string } | null
  assignee: { id: string; full_name: string } | null
  order: { id: string; order_number: string; order_name: string | null; stage: string } | null
  client: { id: string; first_name?: string | null; last_name?: string | null; company_name?: string | null } | null
  client_label: string | null
  client_orders: number
}
type LeadEvent = { id: string; created_at: string; type: string; from_stage: string | null; to_stage: string | null; note: string | null; details?: { supervisor?: boolean } | null; actor: { full_name: string } | null }

/** Ustun rangi — buyurtmalar Kanbani bilan bir xil shisha uslubida */
const COLUMN_STYLE: Record<LeadStage, { tint: string; head: string; dot: string }> = {
  new: { tint: '', head: 'text-slate-900', dot: 'bg-sky-500' },
  no_answer: { tint: '', head: 'text-slate-900', dot: 'bg-amber-500' },
  thinking: { tint: '', head: 'text-slate-900', dot: 'bg-violet-500' },
  in_progress: { tint: '', head: 'text-slate-900', dot: 'bg-teal-500' },
  won: { tint: '', head: 'text-slate-900', dot: 'bg-emerald-600' },
  lost: { tint: '', head: 'text-slate-900', dot: 'bg-slate-400' },
}
const EMPTY_HINT: Record<LeadStage, string> = {
  new: "Yangi kelgan lidlar şu yerga tuşadi",
  no_answer: "Javob bermaganlarni şu yerga sudrang",
  thinking: "Öylab körayotganlar — sabab va aloqa sanasi bilan",
  in_progress: "Kelişilayotganlar — sotuv hali yopilmagan",
  won: "Buyurtma berganlar — sotuv yopilganda şu yerga sudrang",
  lost: 'Töğri kelmaganlar — sabab bilan',
}

type Period = 'all' | 'today' | 'week' | 'month' | 'custom'
const PERIODS: { value: Period; label: string }[] = [
  { value: 'all', label: 'Vaqt' },
  { value: 'today', label: 'Bugun' },
  { value: 'week', label: 'Oxirgi 7 kun' },
  { value: 'month', label: 'Oxirgi 30 kun' },
  { value: 'custom', label: 'Oraliqni tanlaş' },
]

const tashkentDay = (d: Date | string | number) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' })
const tashkentToday = () => tashkentDay(new Date())
const plusDays = (n: number) => tashkentDay(new Date(Date.now() + n * 86_400_000))
const fmtPhone = (p: string) => p.replace(/^\+998(\d{2})(\d{3})(\d{2})(\d{2})$/, '+998 $1 $2 $3 $4')
const fmtDate = (d: string) => d.split('-').reverse().join('.')
/** Mijozning ismi (Yozişmalar, 2026-12-10): mijozlar bazasidagi ism → Telegram / Instagram'dagi nomi → formada yozgan ismi.
 *  Yöq bölsa — null (unda raqam yoki username körsatiladi) */
export function leadName(l: Lead): string | null {
  const c = l.client
  const base = c ? ([c.first_name, c.last_name].filter(Boolean).join(' ').trim() || (c.company_name || '').trim()) : ''
  if (base) return base
  const net = (l.tg_name || l.ig_name || '').trim()
  if (net) return net
  const m = /(?:^|\n|\.\s*)Ism:\s*([^\n.]{2,60})/.exec(l.first_message || '')
  return m ? m[1].trim() : null
}
export const leadTitle = (l: Lead) => (l.phone ? fmtPhone(l.phone) : l.instagram ? `@${l.instagram}` : l.telegram ? `@${l.telegram}` : l.contact_raw || '—')
/** Sörov qisqaça (L8): "Ertak · A5 · 200 nusxa · ~3 000 000 söm" */
function requestLine(r: Lead['request'], exact = false) {
  const parts: string[] = []
  if (r?.product) parts.push(String(r.product))
  if (r?.details) parts.push(String(r.details))
  if (r?.qty) parts.push(`${formatNumber(r.qty)} ta`)
  if (r?.amount) parts.push(`${exact ? '' : '~'}${formatNumber(r.amount)} söm`)
  return parts.join(' · ')
}
/** Aloqadan keyingi natija tugmalari (L5) — bosqiç bilan bir xil */
const OUTCOMES: { stage: LeadStage; label: string }[] = [
  { stage: 'no_answer', label: 'Kötarmadi' },
  { stage: 'thinking', label: 'Öylab köradi' },
  { stage: 'in_progress', label: 'Jarayon' },
  { stage: 'won', label: 'Buyurtma berdi' },
  { stage: 'lost', label: 'Bekor' },
]
/** "Natija kutilmoqda" — aloqa tugmasi bosilgan, lekin natija hali belgilanmagan lidlar (şu kompyuterda, 12 soat) */
const AWAIT_KEY = 'leads.awaiting'
function readAwaiting(): Record<string, number> {
  try {
    const o = JSON.parse(localStorage.getItem(AWAIT_KEY) || '{}') as Record<string, unknown>
    const now = Date.now()
    return Object.fromEntries(Object.entries(o).filter((e): e is [string, number] => typeof e[1] === 'number' && now - e[1] < 12 * 3600_000))
  } catch { return {} }
}
/** Kompyuterda `tel:` hech narsa qilmaydi — menejer raqamni körib, öz telefonidan qönğiroq qiladi (egasi, 28.11) */
const isTouchPhone = () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
export function ago(iso: string, now: number) {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000))
  if (m < 1) return 'hozirgina'
  if (m < 60) return `${m} daq.`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} soat`
  return `${Math.round(h / 24)} kun`
}
const stamp = (iso: string) => formatDayTime(iso)
/** Raqamni nusxalaş — natija bildirişnomada (oldin hech qanday javob yöq edi) */
function copyText(text: string, done = 'Raqam nusxalandi') {
  if (!navigator.clipboard) { showToast("Nusxalab bölmadi — raqamni qölda belgilang"); return }
  navigator.clipboard.writeText(text).then(() => showToast(done), () => showToast("Nusxalab bölmadi — raqamni qölda belgilang"))
}

/** Muddat vaqti: bugun bo'lsa "14:35", boşqa kun — "01.12, 09:15" */
function dueClock(due: number, now: number) {
  const s = stamp(new Date(due).toISOString())
  return tashkentDay(due) === tashkentDay(now) ? s.slice(-5) : s
}
const OBL_TONE = {
  overdue: 'bg-rose-100 text-rose-700',
  soon: 'bg-amber-100 text-amber-800',
  ok: 'bg-slate-100 text-slate-600',
} as const
/** Majburiyat (nazorat, 1-bosqiç): "Aloqa va natija — 14:35 gaça" / "… — 25 daq. kechikdi" */
function ObligationChip({ o, now, big }: { o: Obligation; now: number; big?: boolean }) {
  const s = obligationState(o, now)
  const left = o.due - now
  return (
    <span title={`Muddat: ${stamp(new Date(o.due).toISOString())} (ish vaqti bo'yiça)`}
      className={cn('inline-flex items-center gap-1 rounded-md font-medium tabular-nums', OBL_TONE[s], big ? 'px-2 py-1 text-xs' : 'px-1.5 py-0.5 text-2xs')}>
      <CalendarClock className={big ? 'w-3.5 h-3.5' : 'w-3 h-3'} aria-hidden="true" />
      {o.label} — {s === 'overdue' ? `${durationText(left)} kechikdi` : `${dueClock(o.due, now)} gaça${s === 'soon' ? `, ${durationText(left)} qoldi` : ''}`}
    </span>
  )
}

/** api() kabi, lekin javob ma'lumoti ham qaytadi */
async function apiData(body: Record<string, unknown>): Promise<{ err: string | null; data: any }> {
  try {
    const r = await fetch('/api/leads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const j = await r.json().catch(() => ({}))
    return r.ok ? { err: null, data: j } : { err: j?.error || `Xato (${r.status})`, data: null }
  } catch (e: any) {
    return { err: e?.message || 'Tarmoq xatosi', data: null }
  }
}

async function api(body: Record<string, unknown>): Promise<string | null> {
  try {
    const r = await fetch('/api/leads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const j = await r.json().catch(() => ({}))
    return r.ok ? null : j?.error || `Xato (${r.status})`
  } catch (e: any) {
    return e?.message || 'Tarmoq xatosi'
  }
}

/** Yangilanişda o'zgarmagan lid — eski obyekt (memo qilingan kartasi qayta çizilmaydi) */
function shareUnchanged(prev: Lead[] | null, next: Lead[]): Lead[] {
  if (!prev) return next
  const old = new Map(prev.map((l) => [l.id, l]))
  return next.map((l) => {
    const p = old.get(l.id)
    return p && JSON.stringify(p) === JSON.stringify(l) ? p : l
  })
}

export function LeadsBoard() {
  const [leads, setLeads] = useState<Lead[] | null>(null)
  const [reasons, setReasons] = useState<Reason[]>([])
  // Sozlama özgarsa taxta qayta çiziladi (nomlar modul darajasida turadi — lib/crm/stages.ts)
  const [stagesKey, setStagesKey] = useState('')
  const [importing, setImporting] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  /** Birlaştiriş uçun tanlaş oynasi: şu lidga boşqasi qöşiladi */
  const [mergeFor, setMergeFor] = useState<Lead | null>(null)
  const [managers, setManagers] = useState<Manager[]>([])
  const [me, setMe] = useState<{ id: string | null; all: boolean; line?: 'main' | 'uv'; uv?: boolean; sup?: boolean }>({ id: null, all: false })
  // UV CRM (2026-12-07): UV xodim — doim UV lidlari; admin «<asosiy> / UV» ni almaştiradi
  const { mainLineName } = useCompanyConfig()
  const [crmLine, setCrmLine] = usePersistentState<'main' | 'uv'>('leads.line', 'main',
    (v): v is 'main' | 'uv' => v === 'main' || v === 'uv')
  const isUvUser = (useDashboardUser()?.role || '').toLowerCase() === 'uv'
  const isAdminCrm = me.all && !me.uv && !isUvUser
  const [archived, setArchived] = useState(false)
  const [loadErr, setLoadErr] = useState('')
  // Filtrlar
  const [q, setQ] = useState('')
  // Filtrlar eslab qolinadi (qidiruv matni — yöq)
  // "Bugungi ishlar" qatori: sarlavhasi bosilsa yopiladi/ochiladi (tanlov eslab qolinadi)
  const [tasksOpen, setTasksOpen] = usePersistentState('leads.tasksOpen', true)
  const [fManager, setFManager] = usePersistentState('leads.manager', '')
  const [fSource, setFSource] = usePersistentState('leads.source', '')
  const [fReason, setFReason] = usePersistentState('leads.reason', '')
  const [period, setPeriod] = usePersistentState<Period>('leads.period', 'all')
  const [range, setRange] = useState<{ from: string; to: string }>(() => ({ from: plusDays(-6), to: tashkentToday() }))
  const [onlyOverdue, setOnlyOverdue] = usePersistentState('leads.overdue', false)
  // Oynalar
  const [moving, setMoving] = useState<{ lead: Lead; to: LeadStage; substage?: string; label?: string } | null>(null)
  // Lidni bazadagi mijozga boğlaş oynasi (lid kartasidan yoki sotuv yopilgaç mijoz topilmasa)
  const [linkFor, setLinkFor] = useState<{ lead: Lead; afterWon?: boolean } | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  // Har daqiqada: "15 daqiqa", "bugun", "muddati o'tgan" belgilari yangilansin
  const [now, setNow] = useState(() => Date.now())
  // Birinçi yuklanişdagi lidlar — ular "kelib tuşiş" harakatisiz körinadi
  const seenRef = useRef<Set<string> | null>(null)
  const [arrived, setArrived] = useState<Set<string>>(new Set())

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams()
      if (archived) qs.set('archived', '1')
      if (crmLine === 'uv') qs.set('line', 'uv')
      // Boş ekrandan kirilganda sörov kartochka bosilgan zahoti ketgan böladi (lib/moduleTransition.ts) — tayyorini olamiz
      const pre = qs.size ? undefined : takePreload('/api/leads')
      const r = pre ? await pre : await fetch(`/api/leads${qs.size ? `?${qs}` : ''}`, { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      const list = j.leads as Lead[]
      if (seenRef.current) {
        const fresh = list.filter((l) => !seenRef.current!.has(l.id)).map((l) => l.id)
        if (fresh.length) setArrived(new Set(fresh))
      }
      seenRef.current = new Set(list.map((l) => l.id))
      // Bosqiç nomlari va ustun tartibi (kompaniya sozlamasi) — kartalar çizilişidan oldin qöyiladi
      applyStageConfig(j.stages)
      applyLeadForm(j.leadForm)
      setCrmWork(j.crmWork)
      setStagesKey(JSON.stringify(j.stages || ''))
      setLeads((prev) => shareUnchanged(prev, list))
      setReasons(j.reasons)
      setManagers(j.managers)
      setMe(j.me)
      setLoadErr('')
    } catch (e: any) {
      setLoadErr(e?.message || 'Yuklanmadi')
    } finally {
      // Kiriş ötişi şu signalni kutadi: lidlar çizilgaç qatlam kötariladi (xato bölsa ham — osilib qolmasin)
      requestAnimationFrame(() => moduleReady())
    }
  }, [archived, crmLine])

  useEffect(() => { seenRef.current = null; setLeads(null); void load() }, [load])
  // Realtime (2026-12-14, tezlik 2-bosqiç): faqat özgargan lid kartasi yangilanadi. Avval istalgan lidda istalgan
  // özgariş (har kelgan xabar) butun röyxatni qayta yuklardi. Birdan ko'p lid özgarsa (import) — to'liq yangilaş.
  const viewRef = useRef({ archived, uv: crmLine === 'uv' })
  viewRef.current = { archived, uv: me.line ? me.line === 'uv' : crmLine === 'uv' } // me.line — server aytgan haqiqiy körinişi
  useEffect(() => {
    const supabase = createClient()
    let t: ReturnType<typeof setTimeout> | null = null
    const pending = new Set<string>()
    let full = false
    const one = async (id: string) => {
      const r = await fetch(`/api/leads?id=${id}&part=card`, { cache: 'no-store' })
      if (r.status !== 200 && r.status !== 404) throw new Error(String(r.status))
      const lead = r.status === 200 ? ((await r.json()).lead as Lead | undefined) : undefined
      const v = viewRef.current
      // Bu körinişga tegişli emas (arxivga ötdi, boşqa CRM, boşqa menejerga berildi, öçirildi) — röyxatdan çiqadi
      const show = Boolean(lead) && Boolean(lead!.archived_at) === v.archived && ((lead!.line ?? 'main') === 'uv') === v.uv
      setLeads((prev) => {
        if (!prev) return prev
        const i = prev.findIndex((x) => x.id === id)
        if (!show) return i < 0 ? prev : prev.filter((x) => x.id !== id)
        if (i < 0) return [lead!, ...prev]
        if (JSON.stringify(prev[i]) === JSON.stringify(lead)) return prev
        const next = prev.slice(); next[i] = lead!
        return next
      })
      if (show && seenRef.current && !seenRef.current.has(id)) { seenRef.current.add(id); setArrived(new Set([id])) }
    }
    const flush = () => {
      t = null
      const ids = Array.from(pending); pending.clear()
      if (full || ids.length > 4) { full = false; void load(); return }
      void Promise.all(ids.map(one)).catch(() => void load())
    }
    const ch = supabase.channel('crm_leads')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'leads' }, (p) => {
        const id = ((p.new as { id?: string } | null)?.id || (p.old as { id?: string } | null)?.id) as string | undefined
        if (id) pending.add(id); else full = true
        if (t) clearTimeout(t)
        t = setTimeout(flush, 600)
      })
      .subscribe()
    return () => { if (t) clearTimeout(t); supabase.removeChannel(ch) }
  }, [load])
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(i) }, [])

  const today = tashkentDay(now)
  const sources = useMemo(() => Array.from(new Set((leads || []).map((l) => l.source))).sort(), [leads])
  const [pFrom, pTo] = useMemo((): [string, string] => {
    if (period === 'today') return [today, today]
    if (period === 'week') return [tashkentDay(now - 6 * 86_400_000), today]
    if (period === 'month') return [tashkentDay(now - 29 * 86_400_000), today]
    if (period === 'custom') return [range.from, range.to]
    return ['', '']
  }, [period, range, today, now])

  // Bugungi ishlar (nazorat, 1-bosqiç): barcha majburiyatlar — muddati bugun ish oxirigaça yoki ötib ketgan, eng şoşilinçi tepada.
  // Menejerda — o'zining va biriktirilmaganlar (server şularni beradi), adminda — hammasi, mas'ul ismi bilan
  const tasks = useMemo(() => {
    if (archived) return []
    const end = workDayEnd(today)
    return (leads || []).flatMap((l) => leadObligations(l, now).map((o) => ({ l, o })))
      .filter((t) => t.o.due <= end).sort((a, b) => a.o.due - b.o.due)
  }, [leads, now, today, archived])
  const overdueIds = useMemo(() => new Set(tasks.filter((t) => obligationState(t.o, now) === 'overdue').map((t) => t.l.id)), [tasks, now])

  // Xabar matni bo'yiça qidiruv serverda (2026-12-14): röyxatda har lidning faqat oxirgi xabarlari bor.
  // 3 ta belgidan boşlab, yozib bölgaç (350 ms) so'raladi; javob kelguniça röyxatdagi ma'lumot bo'yiça qidiriladi
  const [found, setFound] = useState<{ q: string; ids: Set<string> }>({ q: '', ids: new Set() })
  useEffect(() => {
    const s = q.trim().toLowerCase().replace(/^[@+]/, '').replace(/\s/g, '')
    if (s.length < 3) return
    let live = true
    const t = setTimeout(() => {
      const qs = new URLSearchParams({ find: s })
      if (archived) qs.set('archived', '1')
      if (crmLine === 'uv') qs.set('line', 'uv')
      fetch(`/api/leads?${qs}`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => { if (live && Array.isArray(j?.ids)) setFound({ q: s, ids: new Set(j.ids as string[]) }) })
        .catch(() => { /* tarmoq xatosi — röyxatdagi ma'lumot bo'yiça qidiruv qoladi */ })
    }, 350)
    return () => { live = false; clearTimeout(t) }
  }, [q, archived, crmLine])

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase().replace(/^[@+]/, '').replace(/\s/g, '')
    return (leads || []).filter((l) => {
      if (fManager && (l.assigned_to || '') !== fManager) return false
      if (fSource && l.source !== fSource) return false
      if (fReason && l.reason_id !== fReason) return false
      if (pFrom) {
        const day = tashkentDay(l.created_at)
        if (day < pFrom || day > pTo) return false
      }
      if (onlyOverdue && !overdueIds.has(l.id)) return false
      if (!s) return true
      // Xabar matni bo'yiça — serverdan (röyxatda yozişma to'liq emas): found.ids şu sörovga tegişli bölsa
      if (found.q === s && found.ids.has(l.id)) return true
      return [l.phone, l.telegram, l.instagram, l.contact_raw, l.first_message, l.client_label, ...(l.messages || []).map((m) => m.text)]
        .some((x) => (x || '').toLowerCase().replace(/\s/g, '').includes(s))
    })
  }, [leads, q, found, fManager, fSource, fReason, pFrom, pTo, onlyOverdue, overdueIds])
  // Takror bölişi mumkin lidlar: bir xil telefon, Instagram, Telegram yoki bazadagi bitta mijozga boğlangan faol lidlar.
  // Har juftlikda eskirog'i qoladi (tarixi uzunroq), yangisi unga qöşiladi.
  const duplicates = useMemo(() => {
    const active = (leads || []).filter((l) => !l.archived_at && !l.result)
    const byKey = new Map<string, Lead[]>()
    const put = (k: string | null | undefined, l: Lead) => { if (k) byKey.set(k, [...(byKey.get(k) || []), l]) }
    for (const l of active) {
      put(l.phone ? `p:${l.phone.replace(/\D/g, '')}` : null, l)
      put(l.instagram ? `i:${l.instagram.toLowerCase()}` : null, l)
      put(l.telegram ? `t:${l.telegram.toLowerCase()}` : null, l)
      put(l.client?.id ? `c:${l.client.id}` : null, l)
    }
    const pairs = new Map<string, { keep: Lead; from: Lead }>()
    for (const group of Array.from(byKey.values())) {
      if (group.length < 2) continue
      const sorted = [...group].sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')))
      for (const other of sorted.slice(1)) pairs.set([sorted[0].id, other.id].sort().join(':'), { keep: sorted[0], from: other })
    }
    return Array.from(pairs.values())
  }, [leads])

  /** Körinib turgan (filtrlangan) lidlarni Excel uçun yuklab oliş */
  const exportLeads = useCallback(() => {
    // Sörov maydonlari — kompaniya sozlamasidagi tartibda
    const fields = visibleFields(leadForm())
    const rows = filtered.map((l) => [
      l.phone || '', l.instagram || '', l.telegram || '', l.source || '', stageLabelOfLead(l), l.reason?.label || '',
      l.assignee?.full_name || '', ...fields.map((f) => l.request?.[f.key] ?? ''), l.first_message || '',
      l.created_at ? String(l.created_at).slice(0, 10) : '',
    ])
    downloadCsv(`lidlar-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(
      ['Telefon', 'Instagram', 'Telegram', 'Manba', 'Bosqiç', 'Sabab', 'Masʼul', ...fields.map((f) => f.label), 'Birinçi xabar', 'Kelgan sana'], rows))
  }, [filtered])
  const byStage = useMemo(() => {
    // Kalit — ustun: asosiy bosqiç yoki kompaniya qöşgan bosqiç (lib/crm/stages.ts columnOfLead)
    const m: Record<string, Lead[]> = Object.fromEntries(boardColumns().map((c) => [c.id, [] as Lead[]]))
    for (const l of filtered) (m[columnOfLead(l)] ||= []).push(l)
    return m
  }, [filtered])

  const waitingNew = useMemo(() => (leads || []).filter((l) => l.stage === 'new' && !l.first_contact_at).length, [leads])

  // Sichqoncha — faqat çap tugma; barmoq — kechikish bilan (telefonda ustunni surish kartani sudrab ketmasin, L3)
  const sensors = useSensors(useSensor(LeftMouseSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } }))

  // Taxta balandligi = oynaning taxtadan pastdagi qismi: sahifa aylanmaydi, ustunlar öz içida aylanadi (L16).
  // Tepadagi panel (filtrlar, "Bugun boğlaniş kerak") özgarsa ham qayta hisoblanadi
  const pageRootRef = useRef<HTMLDivElement>(null)
  const [boardEl, setBoardEl] = useState<HTMLDivElement | null>(null)
  const [boardHeight, setBoardHeight] = useState<number | null>(null)
  useLayoutEffect(() => {
    if (!boardEl) return
    const measure = () => {
      const r = boardEl.getBoundingClientRect()
      const top = r.top + window.scrollY
      const root = pageRootRef.current
      const below = root ? Math.max(0, root.getBoundingClientRect().bottom - r.bottom) : 16
      const minH = window.innerWidth < 640 ? 320 : 360
      const h = Math.max(minH, Math.floor(window.innerHeight - top - below))
      setBoardHeight((prev) => (prev === h ? prev : h))
    }
    measure()
    const ro = new ResizeObserver(measure)
    if (pageRootRef.current) ro.observe(pageRootRef.current)
    window.addEventListener('resize', measure)
    return () => { ro.disconnect(); window.removeEventListener('resize', measure) }
  }, [boardEl])

  // Kartalarga barqaror funksiyalar (memo buzilmasin)
  const leadsRef = useRef(leads)
  leadsRef.current = leads
  // Aloqa tugmasi bosilgan, natija hali yöq lidlar (L5) — kartada "Natija qanday?" qatori
  const [awaiting, setAwaiting] = useState<Record<string, number>>({})
  useEffect(() => { setAwaiting(readAwaiting()) }, [])
  const setAwait = useCallback((id: string, on: boolean) => {
    setAwaiting((a) => {
      if (on === Boolean(a[id])) return a
      const next = { ...a }
      if (on) next[id] = Date.now(); else delete next[id]
      try { localStorage.setItem(AWAIT_KEY, JSON.stringify(next)) } catch { /* jim */ }
      return next
    })
  }, [])
  /** Aloqa: tarixga yoziladi va natija sörovi oçiladi. Kompyuterda "Qönğiroq" raqamni nusxalaydi (L2) */
  const contact = useCallback((l: Lead, via: 'phone' | 'telegram' | 'instagram', e?: React.MouseEvent) => {
    if (via === 'phone' && l.phone && !isTouchPhone()) {
      e?.preventDefault()
      copyText(l.phone, `${fmtPhone(l.phone)} — nusxalandi. Telefoningizdan qönğiroq qiling`)
    }
    logContact(l.id, via)
    setAwait(l.id, true)
  }, [setAwait])

  const doMove = useCallback(async (lead: Lead, to: LeadStage, extra: Record<string, unknown>) => {
    const prev = leadsRef.current
    const counted = to === 'no_answer' && attemptCounts(lead.last_attempt_at)
    setLeads((ls) => (ls || []).map((l) => (l.id === lead.id ? {
      ...l, stage: to, substage: (extra.substage as string | undefined) ?? null, attempts: counted ? l.attempts + 1 : l.attempts,
      result: to === 'won' ? 'won' : null, request: to === 'won' && extra.amount ? { ...l.request, amount: Number(extra.amount) } : l.request,
    } : l)))
    const { err, data } = await apiData({ action: 'move', id: lead.id, toStage: to, ...extra })
    if (err) { setLeads(prev); void alertDialog({ title: "Köçirib bölmadi", message: err, tone: 'error' }); return false }
    setAwait(lead.id, false)
    void load()
    // Sotuv yopildi, bazada mos mijoz topilmadi — mijozni tanlaş yoki bazaga qöşiş taklif qilinadi (sotuv tarixi uçun)
    if (to === 'won' && !data?.clientId) setLinkFor({ lead, afterWon: true })
    // Xato köçiriş (tasodifiy sudraş ham) 10 soniya içida qaytariladi: bosqiç, urinişlar soni, sabab, sana (L10)
    const snap = { stage: lead.stage, substage: lead.substage ?? null, attempts: lead.attempts, last_attempt_at: lead.last_attempt_at, reason_id: lead.reason_id,
      reason_note: lead.reason_note, next_contact_at: lead.next_contact_at, first_contact_at: lead.first_contact_at }
    showUndoToast({
      message: `${leadTitle(lead)} → ${(extra.substage && boardColumns().find((c) => c.id === extra.substage)?.label) || LEAD_STAGE_LABELS[to]}`,
      onUndo: async () => { const e = await api({ action: 'undo_move', id: lead.id, prev: snap }); void load(); return e },
    })
    return true
  }, [load, setAwait])
  const requestMove = useCallback((lead: Lead, to: LeadStage) => {
    // "Kötarmadi" qayta bosilsa — yana bitta uriniş (bosqiç özgarmaydi)
    // "Kötarmadi" — yana bitta uriniş; "Öylab köraman" — aloqadan keyin yangi sana (qayta aloqa majburiyati yopiladi)
    if (lead.stage === to && to !== 'no_answer' && to !== 'thinking') return
    // Urinişlar orasida kamida 2 soat (nazorat): sanoqni bir daqiqada töldirib bo'lmaydi
    if (lead.stage === 'no_answer' && to === 'no_answer' && !attemptCounts(lead.last_attempt_at)) {
      showToast(`Keyingi uriniş ${LEAD_RULES.minAttemptGapHours} soatdan keyin sanaladi (oxirgisi ${stamp(lead.last_attempt_at!)})`)
      return
    }
    // Sabab/sana (Öylab köraman, Bekor) yoki summa (Buyurtma berdi) kerak bo'lgan bosqiçlar — oyna; qolgani darhol.
    // Jarayon — faqat buyurtma yoki dizayn qöşimçasi yoqilgan kompaniyada oyna ("Buyurtma yoziş", "Dizayn kerak")
    if (to === 'thinking' || to === 'lost' || to === 'won' || (to === 'in_progress' && (hasFeature('crm_orders') || hasFeature('crm_design')))) { setMoving({ lead, to }); return }
    void doMove(lead, to, {})
  }, [doMove])
  /** Asosiy bosqiç içida ustundan ustunga (qöşimça bosqiç): darhol körinadi, xato bölsa qaytadi; 10 soniya içida bekor qilinadi */
  const setSubstage = useCallback(async (lead: Lead, substage: string | null, label: string) => {
    const prev = leadsRef.current
    const before = lead.substage ?? null
    setLeads((ls) => (ls || []).map((l) => (l.id === lead.id ? { ...l, substage } : l)))
    const err = await api({ action: 'substage', id: lead.id, substage })
    if (err) { setLeads(prev); void alertDialog({ title: 'Köçirib bölmadi', message: err, tone: 'error' }); return }
    void load()
    showUndoToast({
      message: `${leadTitle(lead)} → ${label}`,
      onUndo: async () => { const e = await api({ action: 'substage', id: lead.id, substage: before }); void load(); return e },
    })
  }, [load])

  /** Ikki lidni birlaştiriş: `keep` qoladi, `from` unga qöşilib öçadi. Qaytarib bölmaydi — şuning uçun aniq tasdiq */
  const mergeLeads = useCallback(async (keep: Lead, from: Lead) => {
    const ok = await confirmDialog({
      title: 'Lidlarni birlaştiriş',
      message: `${leadTitle(from)} lidi ${leadTitle(keep)} lidiga qöşiladi: yozişma, aloqa tarixi va vazifalar ötadi, ${leadTitle(from)} kartasi öçadi. Buni qaytarib bölmaydi.`,
      confirmLabel: 'Birlaştiriş', tone: 'warning',
    })
    if (!ok) return false
    const err = await api({ action: 'merge', id: keep.id, from: from.id })
    if (err) { void alertDialog({ title: 'Birlaştirib bölmadi', message: err, tone: 'error' }); return false }
    showToast(`${leadTitle(from)} → ${leadTitle(keep)}: birlaştirildi`)
    void load()
    return true
  }, [load])

  /** Lidni ustunga köçiriş (sudraş yoki lid oynasidagi tugma): asosiy yoki kompaniya qöşgan bosqiç */
  const moveToColumn = useCallback((lead: Lead, colId: string) => {
    const col = boardColumns().find((c) => c.id === colId)
    // Öz ustuniga qaytib tuşsa — hech narsa (urinişlar soni oşib ketmasin)
    if (!col || col.id === columnOfLead(lead)) return
    // Asosiy bosqiç özgarmaydi (masalan Jarayon ↔ Taklif yuborildi) — faqat ustun almaşadi, oyna va sabab söralmaydi
    if (col.base === lead.stage) { void setSubstage(lead, col.custom ? col.id : null, col.label); return }
    // Boşqa asosiy bosqiçdagi qöşimça ustunga: "Jarayon" turi — töğridan-töğri; "Öylayapti"/"Yöqotildi" turi —
    // asosiy bosqiç kabi oyna (sabab, qayta aloqa sanasi), lid şu qöşimça ustunga tuşadi
    if (col.custom && col.base === 'in_progress') { void doMove(lead, col.base, { substage: col.id }); return }
    if (col.custom) { setMoving({ lead, to: col.base, substage: col.id, label: col.label }); return }
    requestMove(lead, col.base)
  }, [requestMove, doMove, setSubstage])

  // Sudralayotgan lid: nusxasi ustunlar USTIDA suzadi (DragOverlay), boriladigan ustunda xira soyasi körinadi
  const [dragLead, setDragLead] = useState<Lead | null>(null)
  const onDragStart = useCallback((e: DragStartEvent) => {
    setDragLead((leadsRef.current || []).find((l) => l.id === e.active.id) || null)
  }, [])
  const onDragCancel = useCallback(() => setDragLead(null), [])
  const onDragEnd = useCallback((e: DragEndEvent) => {
    setDragLead(null)
    const lead = (leadsRef.current || []).find((l) => l.id === e.active.id)
    if (lead && e.over) moveToColumn(lead, String(e.over.id))
  }, [moveToColumn])
  /** Arxivga (qölda, asosan "Bekor" lidlar — L13), 10 soniya qaytariş bilan */
  const archiveLead = useCallback(async (l: Lead, back = false) => {
    // Darhol taxtadan olinadi (server javobini kutmasdan); xato bölsa — qaytadi
    const prev = leadsRef.current
    setOpenId(null)
    setLeads((ls) => (ls || []).filter((x) => x.id !== l.id))
    const err = await api({ action: back ? 'unarchive' : 'archive', id: l.id })
    if (err) { setLeads(prev); void alertDialog({ title: back ? 'Arxivdan qaytmadi' : 'Arxivga ötmadi', message: err, tone: 'error' }); return }
    void load()
    if (back) { showToast(`${leadTitle(l)} — arxivdan qaytarildi`); return }
    showUndoToast({
      message: `${leadTitle(l)} — arxivga ötkazildi`,
      onUndo: async () => { const e = await api({ action: 'unarchive', id: l.id }); void load(); return e },
    })
  }, [load])

  /** Lidni butunlay öçiriş — qaytarib bo'lmaydi, shuning uçun aniq tasdiq (nima öçadi va qaytmasligi) */
  const deleteLead = useCallback(async (l: Lead) => {
    if (l.order) { void alertDialog({ title: "Öçirib bo'lmaydi", message: `Bu lidga ${l.order.order_number} buyurtmasi boğlangan. Kerak bo'lmasa arxivga ötkazing.`, tone: 'warning' }); return }
    const ok = await confirmDialog({
      title: `${leadTitle(l)} — lidni öçiriş`,
      message: "Lid, uning aloqa tarixi va izohlari butunlay öçiriladi. Buni qaytarib bo'lmaydi. Faqat keraksiz yoki spam lidlarni öçiring — qolganini arxivga ötkazing.",
      tone: 'danger', confirmLabel: 'Öçiriş', cancelLabel: 'Bekor qiliş',
    })
    if (!ok) return
    const prev = leadsRef.current
    setOpenId((cur) => (cur === l.id ? null : cur))
    setLeads((ls) => (ls || []).filter((x) => x.id !== l.id))
    const err = await api({ action: 'delete', id: l.id })
    if (err) { setLeads(prev); void alertDialog({ title: 'Öçirilmadi', message: err, tone: 'error' }); return }
    setAwait(l.id, false)
    void load()
    showToast(`${leadTitle(l)} — lid öçirildi`)
  }, [load, setAwait])

  // Oçiq lid manzilda (L11): /leads?lead=<id> — yangilansa ham, bildirişnomadan kelsa ham öşa lid oçiladi
  const searchParams = useSearchParams()
  const urlLead = searchParams.get('lead')
  // ?arxiv=1 — arxivdagi lid (mijoz kartasidagi sotuv tarixidan): taxta arxiv körinişida oçiladi
  const urlArchived = searchParams.get('arxiv') === '1'
  useEffect(() => { if (urlLead) { if (urlArchived) setArchived(true); setOpenId(urlLead) } }, [urlLead, urlArchived])
  const firstUrlSync = useRef(true)
  useEffect(() => {
    // Birinçi çizişda openId hali URL'dan olinmagan — manzildagi ?lead= öçirib yuborilmasin
    if (firstUrlSync.current) { firstUrlSync.current = false; if (!openId) return }
    const want = openId ? `?lead=${openId}` : ''
    if (window.location.search !== want) window.history.replaceState(null, '', `${window.location.pathname}${want}`)
  }, [openId])

  const openLead = (leads || []).find((l) => l.id === openId) || null
  const openAdd = useCallback(() => setAdding(true), [])
  // Klaviatura: "+" (asosiy qator yoki raqamlar paneli) — yangi lid (Mijozlar sahifasidagi kabi).
  // Matn yozilayotganda, ochiq oyna/menyu bo'lsa yoki Ctrl/Alt bilan (masshtab) bosilsa — ishlamaydi.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '+' || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.defaultPrevented) return
      const t = e.target instanceof HTMLElement ? e.target : null
      if (t?.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return
      e.preventDefault()
      setAdding(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const hasFilters = !!(q || fManager || fSource || fReason || period !== 'all' || onlyOverdue)
  const resetFilters = () => { setQ(''); setFManager(''); setFSource(''); setFReason(''); setPeriod('all'); setOnlyOverdue(false) }

  return (
    <MotionProvider>
    <div ref={pageRootRef} className="p-4 sm:p-6 space-y-2 sm:space-y-4">
      {/* Sarlavha: nima kutilyapti — menejer birinçi navbatda şuni körsin */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            {archived ? 'Arxiv' : 'Lidlar'}
            {me.line === 'uv' && <span className="rounded-md bg-fuchsia-100 px-2 py-0.5 text-sm font-bold text-fuchsia-800">UV</span>}
          </h1>
          <p className="mt-1 text-[length:calc(15*var(--px))] text-slate-600">
            {leads === null ? 'Yuklanmoqda…' : archived ? `Arxivda ${filtered.length} ta lid` : (
              <>
                {waitingNew > 0 ? <span className="font-semibold text-slate-900">{waitingNew} ta lid qönğiroqni kutyapti</span> : 'Hamma yangi lidlar bilan boğlanilgan'}
                {overdueIds.size > 0 && <>, <span className="font-semibold text-rose-700">{overdueIds.size} ta lidda muddat ötgan</span></>}
                {!me.all && <span className="text-slate-400"> (faqat sizga biriktirilganlar)</span>}
                {me.line === 'uv' && <span className="text-slate-400"> · UV Instagram profilidan kelgan lidlar</span>}
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Asosiy / UV CRM — admin (2026-12-07). UV lidlari asosiy menejerlarga körinmaydi; nom — kompaniya sozlamasidan */}
          {hasFeature('crm_lines') && isAdminCrm && (
            <div role="radiogroup" aria-label="CRM" className="inline-flex rounded-xl border border-slate-200 bg-white/70 p-0.5">
              {([['main', mainLineName], ['uv', 'UV']] as const).map(([k, label]) => (
                <button key={k} type="button" role="radio" aria-checked={crmLine === k} onClick={() => setCrmLine(k)}
                  className={cn('h-9 px-3 rounded-lg text-sm font-medium transition-colors',
                    crmLine === k ? (k === 'uv' ? 'bg-fuchsia-600 text-white' : 'bg-slate-900 text-white') : 'text-slate-600 hover:text-slate-900')}>
                  {label}
                </button>
              ))}
            </div>
          )}
          {/* Instagram natijasi (admin): bot suhbatlari, qoldirilgan raqamlar, eslatma, buyurtmalar */}
          {hasFeature('crm_ig_report') && isAdminCrm && me.line !== 'uv' && (
            <Link href="/leads/instagram" className="h-10 px-3.5 rounded-xl border border-slate-200 bg-white/70 text-slate-700 hover:bg-white text-sm font-medium inline-flex items-center gap-1.5 transition-colors">
              <InstagramLogo className="w-4 h-4" /> Natija
            </Link>
          )}
          {isAdminCrm && !archived && (
            <button type="button" onClick={() => setImporting(true)} title="Lidlarni Excel (CSV) fayldan qöşiş"
              className="max-sm:hidden h-10 sm:h-11 w-10 sm:w-auto sm:px-4 justify-center rounded-lg border border-slate-200 bg-white text-[length:calc(15*var(--px))] font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-2 transition-colors">
              <Upload className="w-4 h-4" aria-hidden="true" /> <span className="max-sm:sr-only">Import</span>
            </button>
          )}
          {isAdminCrm && (
            <button type="button" onClick={exportLeads} disabled={!filtered.length} title="Körinib turgan lidlarni Excel uçun yuklab oliş"
              className="max-sm:hidden h-10 sm:h-11 w-10 sm:w-auto sm:px-4 justify-center rounded-lg border border-slate-200 bg-white text-[length:calc(15*var(--px))] font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40 inline-flex items-center gap-2 transition-colors">
              <Download className="w-4 h-4" aria-hidden="true" /> <span className="max-sm:sr-only">Eksport</span>
            </button>
          )}
          {/* Menejer: öz jarimalari va e'tiroz (Nazorat sahifasi o'rniga, 2026-12-12) */}
          {/* Menejer: bugungi gaplaşiş vaqti va «bajara olmadim» sababi (2026-12-12) */}
          {me.id && !me.all && !me.uv && !isUvUser && <TalkTime />}
          {me.id && !me.all && !me.uv && !isUvUser && <MyPenalties />}
          <button type="button" onClick={() => setArchived((a) => !a)} aria-pressed={archived}
            title="Arxiv" className={cn('h-10 sm:h-11 w-10 sm:w-auto sm:px-4 justify-center rounded-lg border text-[length:calc(15*var(--px))] font-semibold inline-flex items-center gap-2 transition-colors',
              archived ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50')}>
            <Archive className="w-4 h-4" aria-hidden="true" /> <span className="max-sm:sr-only">Arxiv</span>
          </button>
          <button type="button" onClick={() => setAdding(true)} title="Lid qöşiş (+)" aria-keyshortcuts="+"
            className="h-10 sm:h-11 px-3.5 sm:px-5 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-[length:calc(15*var(--px))] font-semibold inline-flex items-center gap-2 transition-colors">
            <Plus className="w-5 h-5" aria-hidden="true" /> Lid qöşiş
          </button>
        </div>
      </div>

      {importing && <LeadImport onClose={() => setImporting(false)} onDone={() => void load()} />}
      {mergeFor && (
        <MergePicker lead={mergeFor} others={(leads || []).filter((x) => x.id !== mergeFor.id && !x.archived_at && !x.result)}
          onClose={() => setMergeFor(null)}
          onPick={async (from) => { const keep = mergeFor; setMergeFor(null); if (await mergeLeads(keep, from)) setOpenId(keep.id) }} />
      )}

      {/* Takror lidlar: bitta odam ikki kartada — bir bosişda birlaştiriladi */}
      {!archived && duplicates.length > 0 && (
        <section aria-label="Takror lidlar" className="rounded-xl border border-slate-200 bg-white px-5 py-4">
          <p className="flex items-center gap-2 text-base font-bold tracking-tight text-slate-900">
            <Users className="w-5 h-5" aria-hidden="true" /> {duplicates.length} ta takror lid
          </p>
          <p className="mt-0.5 text-sm text-slate-600">Bu lidlar bitta odamga öxşaydi (bir xil telefon, username yoki mijoz).</p>
          <ul className="mt-3 space-y-2">
            {duplicates.slice(0, 5).map(({ keep, from }) => (
              <li key={`${keep.id}:${from.id}`} className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 text-[length:calc(15*var(--px))] text-slate-800">
                  <button type="button" onClick={() => setOpenId(keep.id)} className="font-bold tabular-nums underline-offset-2 hover:underline">{leadTitle(keep)}</button>
                  <span className="text-slate-500"> va </span>
                  <button type="button" onClick={() => setOpenId(from.id)} className="font-bold tabular-nums underline-offset-2 hover:underline">{leadTitle(from)}</button>
                </span>
                <button type="button" onClick={() => void mergeLeads(keep, from)} className={cn(btnGhost, 'h-10 shrink-0')}>Birlaştiriş</button>
              </li>
            ))}
          </ul>
          {duplicates.length > 5 && <p className="mt-2 text-sm text-slate-600">Yana {duplicates.length - 5} ta — yuqoridagilar birlaştirilgaç körinadi.</p>}
        </section>
      )}

      {/* Filtrlar — bitta shisha panel */}
      <div data-open={filtersOpen} className="rounded-xl border border-slate-200 bg-white p-2 flex flex-wrap items-center gap-2 max-sm:[&>*]:!min-w-[9rem] max-sm:[&>*]:flex-1 max-sm:[&:not([data-open=true])>*:not(:first-child):not([data-toggle])]:hidden">
        <label className="relative flex-1 min-w-[calc(220*var(--px))]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Telefon, @username yoki xabar matni"
            aria-label="Qidiriş" className="h-10 w-full pl-9 pr-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 outline-none" />
        </label>
        {/* Telefonda filtrlar yiğilgan: bitta tugma bilan oçiladi (aks holda yarim ekranni egallaydi) */}
        <button type="button" data-toggle="" onClick={() => setFiltersOpen((v) => !v)} aria-expanded={filtersOpen}
          className="sm:hidden !flex-none h-10 px-3.5 rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-800 inline-flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4" aria-hidden="true" /> Filtrlar{hasFilters && !q ? ' ●' : ''}
        </button>
        {isAdminCrm && (
          <SelectMenu value={fManager} onChange={setFManager} ariaLabel="Menejer" className="h-10 min-w-[calc(170*var(--px))]"
            options={[{ value: '', label: 'Menejerlar' }, ...managers.map((m) => ({ value: m.id, label: m.full_name }))]} />
        )}
        <SelectMenu value={fSource} onChange={setFSource} ariaLabel="Manba" className="h-10 min-w-[calc(150*var(--px))]"
          options={[{ value: '', label: 'Manbalar' }, ...sources.map((s) => ({ value: s, label: s }))]} />
        <SelectMenu value={fReason} onChange={setFReason} ariaLabel="Sabab" className="h-10 min-w-[calc(170*var(--px))]"
          options={[{ value: '', label: 'Sabablar' }, ...reasons.map((r) => ({ value: r.id, label: `${r.kind === 'lost' ? 'Bekor' : 'Öylab'}: ${r.label}` }))]} />
        <SelectMenu value={period} onChange={setPeriod} ariaLabel="Davr" className="h-10 min-w-[calc(150*var(--px))]" options={PERIODS} />
        {period === 'custom' && <DateRangePicker from={range.from} to={range.to} onChange={(from, to) => setRange({ from, to })} />}
        <button type="button" onClick={() => setOnlyOverdue((v) => !v)} aria-pressed={onlyOverdue}
          className={cn('h-10 px-3 rounded-lg border text-sm font-medium inline-flex items-center gap-1.5 transition-colors',
            onlyOverdue ? 'border-rose-300 bg-rose-50 text-rose-700' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50')}>
          <CalendarClock className="w-4 h-4" aria-hidden="true" /> Muddati ötgan
        </button>
        {hasFilters && (
          <button type="button" onClick={resetFilters} className="h-10 px-2.5 rounded-lg text-sm text-slate-500 hover:text-slate-900">Tozalaş</button>
        )}
      </div>

      {loadErr && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
          <span>Lidlar yuklanmadi: {loadErr}</span>
          <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1 font-medium"><RefreshCw className="w-4 h-4" aria-hidden="true" /> Qayta uriniş</button>
        </div>
      )}

      {/* Bugun qayta bog'laniş kerak bo'lganlar — eng muhim ro'yxat, bitta bosişda lid oçiladi */}
      {!archived && tasks.length > 0 && (
        <section aria-label="Bugungi ishlar" className="relative overflow-hidden rounded-xl border border-slate-200 bg-white pl-5 pr-3 py-2 sm:py-3">
          <span className={cn('absolute inset-y-0 left-0 w-1', overdueIds.size ? 'bg-rose-500' : 'bg-amber-400')} aria-hidden="true" />
          <button type="button" onClick={() => setTasksOpen((v) => !v)} aria-expanded={tasksOpen} aria-controls="leads-today"
            title={tasksOpen ? 'Yopiş' : 'Oçiş'}
            className="flex w-full items-center gap-2 text-left text-base font-bold text-slate-900">
            <CalendarClock className="w-5 h-5" aria-hidden="true" /> {me.all ? 'Bugungi ishlar' : 'Mening bugungi ishlarim'}
            <span className="font-normal text-slate-500 tabular-nums">· {tasks.length} ta{overdueIds.size ? `, ${overdueIds.size} ta lidda kechikiş` : ''}</span>
            <ChevronDown className={cn('ml-auto w-4 h-4 text-slate-400 transition-transform', tasksOpen && 'rotate-180')} aria-hidden="true" />
          </button>
          {tasksOpen && (
          <ul id="leads-today" className="mt-2 flex flex-wrap gap-2 max-h-[5.5rem] overflow-y-auto">
            {tasks.map(({ l, o }) => {
              const s = obligationState(o, now)
              return (
                <li key={`${l.id}:${o.kind}`}>
                  <button type="button" onClick={() => setOpenId(l.id)} title={`Muddat: ${stamp(new Date(o.due).toISOString())}`}
                    className={cn('h-8 px-2.5 rounded-lg text-xs font-medium border tabular-nums transition-colors',
                      s === 'overdue' ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                        : s === 'soon' ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100')}>
                    {leadTitle(l)} · {o.label} · {s === 'overdue' ? `${durationText(o.due - now)} kechikdi` : dueClock(o.due, now)}
                    {me.all && <span className="opacity-60"> · {l.assignee?.full_name || "mas'ul yöq"}</span>}
                  </button>
                </li>
              )
            })}
          </ul>
          )}
        </section>
      )}

      {leads === null ? (
        <div className="flex gap-3 overflow-hidden" aria-busy="true" aria-label="Yuklanmoqda">
          {orderedStages().map((s) => (
            <div key={s} className={cn('w-[calc(288*var(--px))] shrink-0 h-[calc(360*var(--px))] rounded-2xl kanban-glass-col animate-pulse', COLUMN_STYLE[s].tint)} />
          ))}
        </div>
      ) : leads.length === 0 && !archived && !hasFilters ? (
        // Hali bitta ham lid yöq (yangi kompaniya) — böş ustunlar örniga birinçi qadam
        <section aria-labelledby="leads-empty" className="rounded-xl border border-slate-200 bg-white px-6 py-12 sm:px-10 sm:py-16">
          <h2 id="leads-empty" className="text-2xl font-bold tracking-tight text-slate-900">Hali lid yöq</h2>
          <p className="mt-2 max-w-xl text-[length:calc(15*var(--px))] text-slate-600">
            Birinçi lidni qölda qöşing yoki mavjud röyxatni Excel fayldan yuklang. Qöşilgan lidlar bosqiçlar böyiça şu yerda körinadi.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <button type="button" onClick={openAdd} className={btnPrimary}><Plus className="w-5 h-5" aria-hidden="true" /> Lid qöşiş</button>
            {isAdminCrm && (
              <button type="button" onClick={() => setImporting(true)} className={cn(btnGhost, 'inline-flex items-center gap-2')}>
                <Upload className="w-4 h-4" aria-hidden="true" /> Excel’dan import
              </button>
            )}
          </div>
        </section>
      ) : (
        <DndContext key={stagesKey} sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={onDragCancel}>
          <div ref={setBoardEl} style={boardHeight ? { height: boardHeight } : undefined}
            className="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1 snap-x min-h-[calc(320*var(--px))]">
            {boardColumns().map((col) => (
              <Column key={col.id} colId={col.id} label={col.label} stage={col.base} leads={byStage[col.id] || []} today={today} now={now} arrived={arrived}
                showAssignee={me.all} onOpen={setOpenId} onMove={requestMove} readOnly={archived} filtered={hasFilters}
                awaiting={awaiting} onContact={contact} onDismissAwait={setAwait} onArchive={archiveLead} onDelete={deleteLead}
                onAdd={col.id === 'new' && !archived ? openAdd : undefined} dragLead={dragLead} />
            ))}
          </div>
          {/* Uşlangan karta: ustun çegarasidan taşqarida, öngga burilgan holda kursor bilan yuradi */}
          <DragOverlay dropAnimation={null} zIndex={60}>
            {dragLead && <LeadGhost lead={dragLead} variant="held" />}
          </DragOverlay>
        </DndContext>
      )}

      {moving && (
        <MoveDialog lead={moving.lead} to={moving.to} label={moving.label} reasons={reasons.filter((r) => r.kind === (moving.to === 'lost' ? 'lost' : 'thinking') && r.active)}
          onClose={() => setMoving(null)}
          onSubmit={async (extra) => {
            const ok = await doMove(moving.lead, moving.to, moving.substage ? { ...extra, substage: moving.substage } : extra)
            if (ok) setMoving(null)
            return ok
          }} />
      )}
      {openLead && (
        <LeadDetail key={openLead.id} lead={openLead} managers={managers} canAssign={isAdminCrm} onClose={() => setOpenId(null)} onChanged={() => void load()}
          others={(leads || []).filter((x) => x.id !== openLead.id && !x.archived_at && !x.result)}
          onStartMerge={() => { setMergeFor(openLead); setOpenId(null) }}
          onMove={(to) => requestMove(openLead, to)} onColumn={(colId) => moveToColumn(openLead, colId)} awaiting={Boolean(awaiting[openLead.id])} onContact={contact}
          onDismissAwait={setAwait} onArchive={archiveLead} onLinkClient={() => setLinkFor({ lead: openLead })} />
      )}
      {linkFor && (
        <ClientLinkDialog lead={linkFor.lead} afterWon={linkFor.afterWon} onClose={() => setLinkFor(null)}
          onLinked={(label) => { setLinkFor(null); void load(); showToast(`${leadTitle(linkFor.lead)} → ${label}`) }} />
      )}
      {adding && <AddLeadDialog line={me.line === 'uv' ? 'uv' : 'main'} onClose={() => setAdding(false)} onDone={(id, existing) => {
        setAdding(false)
        void load()
        // Şu kontakt bilan lid allaqaçon bor (L4) — ikkinçi karta oçilmaydi, borini körsatamiz
        if (existing) { setArchived(false); setOpenId(id); showToast('Bu lid allaqaçon bor — öşa karta oçildi') }
      }} />}
    </div>
    </MotionProvider>
  )
}

type CardActions = {
  onOpen: (id: string) => void; onMove: (l: Lead, to: LeadStage) => void
  onContact: (l: Lead, via: 'phone' | 'telegram' | 'instagram', e?: React.MouseEvent) => void
  onDismissAwait: (id: string, on: boolean) => void
  onArchive: (l: Lead, back?: boolean) => void
  /** Butunlay öçiriş (tasdiq bilan) — öng tugma menyusidan */
  onDelete: (l: Lead) => void
}
const Column = memo(function Column({ colId, label, stage, leads, today, now, arrived, showAssignee, onOpen, onMove, readOnly, filtered, onAdd, awaiting, onContact, onDismissAwait, onArchive, onDelete, dragLead }: CardActions & {
  /** Ustun kaliti (asosiy bosqiç yoki kompaniya qöşgan bosqiç) va körinadigan nomi; `stage` — asosiy bosqiçi (rang, qoida) */
  colId: string; label: string
  stage: LeadStage; leads: Lead[]; today: string; now: number; arrived: Set<string>; showAssignee: boolean; readOnly: boolean; filtered: boolean
  awaiting: Record<string, number>
  /** "Yangi so'rov" ustunida: qo'lda lid qo'shish — saqlangan lid shu ustunga tushadi */
  onAdd?: () => void
  /** Hozir sudralayotgan lid (bo'lsa) — shu ustun ustida tursa, soyasi ko'rsatiladi */
  dragLead?: Lead | null
}) {
  const { setNodeRef, isOver } = useDroppable({ id: colId, disabled: readOnly })
  // Boşqa ustundan kelayotgan karta şu ustun ustida — tuşadigan joyida xira soyasi
  const incoming = isOver && dragLead && columnOfLead(dragLead) !== colId ? dragLead : null
  const st = COLUMN_STYLE[stage]
  // Bo'sh ustun — tor tik chiziq (L15): kiçik ekranda (MacBook) taxta eni behuda band bo'lmaydi. Karta unga ham tashlanadi
  if (leads.length === 0) {
    return (
      <section ref={setNodeRef} aria-label={`${label}: böş`} title={filtered ? 'Filtrga mos lid yöq' : colId === stage ? EMPTY_HINT[stage] : 'Lidlarni şu yerga sudrang'}
        className={cn('kanban-glass-col flex-none w-14 min-h-0 rounded-2xl py-3 flex flex-col items-center gap-3 transition-[box-shadow] duration-150', st.tint,
          isOver && 'ring-2 ring-slate-900/70 ring-offset-1')}>
        <span className="bg-white/70 w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center ring-1 ring-white/80 text-slate-500 tabular-nums" aria-hidden="true">0</span>
        {onAdd && (
          <button type="button" onClick={onAdd} title="Yangi lid qöşiş" aria-label="Yangi lid qöşiş"
            className="h-7 w-7 inline-flex items-center justify-center rounded-full bg-white/70 ring-1 ring-white/80 text-slate-700 hover:bg-white transition-colors">
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
        <h2 className={cn('flex items-center gap-2 text-sm font-bold whitespace-nowrap [writing-mode:vertical-rl] rotate-180', st.head)}>
          <span className={cn('w-2 h-2 rounded-full', st.dot)} aria-hidden="true" />{label}
        </h2>
      </section>
    )
  }
  return (
    <section ref={setNodeRef} aria-label={label}
      className={cn('kanban-glass-col flex-1 min-w-[calc(260*var(--px))] max-w-[calc(360*var(--px))] min-h-0 snap-start rounded-xl p-2.5 flex flex-col transition-[box-shadow] duration-150', st.tint,
        isOver && 'ring-2 ring-slate-900/70 ring-offset-1')}>
      <header className="flex items-center justify-between gap-2 px-1.5 pt-1 pb-3">
        <h2 className={cn('flex items-center gap-2 text-base font-bold tracking-tight', st.head)}>
          <span className={cn('w-2.5 h-2.5 rounded-full', st.dot)} aria-hidden="true" />{label}
        </h2>
        <span className="flex items-center gap-1.5">
          {onAdd && (
            <button type="button" onClick={onAdd} title="Yangi lid qöşiş" aria-label="Yangi lid qöşiş"
              className="h-6 w-6 inline-flex items-center justify-center rounded-full bg-white/70 ring-1 ring-white/80 text-slate-700 hover:bg-white transition-colors">
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
          <span className="px-1 text-base font-bold tabular-nums text-slate-500" aria-label={`${leads.length} ta lid`}>{leads.length}</span>
        </span>
      </header>
      {/* Ustun öz içida aylanadi: sahifa çözilmaydi, xira yuza kiçik qoladi.
          overscroll-Y-contain: faqat tik aylanish ushlanadi — trackpad'da yonga surish taxtaga ötadi (oldin overscroll-contain
          ikkala yönalişni ham yutib, MacBook'da taxtani surib bo'lmasdi) */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain space-y-2 -mr-1 pr-1">
        {incoming && <LeadGhost lead={incoming} variant="shadow" />}
        {leads.map((l) => (
          <LeadCard key={l.id} lead={l} today={today} now={now} fresh={arrived.has(l.id)} showAssignee={showAssignee} onOpen={onOpen} onMove={onMove} readOnly={readOnly}
            awaiting={Boolean(awaiting[l.id])} onContact={onContact} onDismissAwait={onDismissAwait} onArchive={onArchive} onDelete={onDelete} />
        ))}
      </div>
    </section>
  )
})

/**
 * Instagram havolasi: username bo'lsa — profil. Bo'lmasa va ManyChat qo'shimchasi yoqilgan bo'lsa (Instagram ko'p yangi
 * mijozning username'ini ManyChat'ga bermaydi) — ManyChat'dagi shu mijoz bilan suhbat (yozishma, ovoz, rasm)
 */
const instagramLink = (l: Lead) => (l.instagram ? `https://instagram.com/${l.instagram}`
  : hasFeature('crm_manychat') && manychatPage() && l.manychat_contact_id ? `https://app.manychat.com/${manychatPage()}/chat/${l.manychat_contact_id}` : null)
function contactActions(l: Lead) {
  return {
    tel: l.phone ? `tel:${l.phone}` : null,
    tg: l.telegram ? `https://t.me/${l.telegram}` : l.phone ? `https://t.me/${l.phone}` : null,
    ig: instagramLink(l),
  }
}
const logContact = (id: string, via: string) => { void api({ action: 'contact', id, via }) }

/** "Natija qanday?" — aloqadan keyin bir bosişda bosqiç (L5). Bloklamaydi: yopib qöysa ham böladi */
function OutcomeRow({ lead: l, onMove, onDismiss, big }: { lead: Lead; onMove: (l: Lead, to: LeadStage) => void; onDismiss: () => void; big?: boolean }) {
  return (
    <div className="mt-2 rounded-lg bg-amber-50 ring-1 ring-amber-200 p-1.5" role="group" aria-label="Aloqa natijasi">
      <div className="flex items-center justify-between gap-2 px-1">
        <p className={cn('font-semibold text-amber-900', big ? 'text-sm' : 'text-xs')}>Natija qanday?</p>
        <button type="button" onClick={onDismiss} aria-label="Natija sörovini yopiş" title="Keyinroq"
          className="h-6 w-6 inline-flex items-center justify-center rounded-md text-amber-800/70 hover:bg-amber-100"><X className="w-3.5 h-3.5" aria-hidden="true" /></button>
      </div>
      <div className="mt-1 flex flex-wrap gap-1">
        {OUTCOMES.filter((o) => o.stage !== l.stage || o.stage === 'no_answer' || o.stage === 'thinking').map((o) => (
          <button key={o.stage} type="button" onClick={() => onMove(l, o.stage)}
            className={cn('grow rounded-md bg-white ring-1 ring-slate-200 hover:bg-slate-50 font-medium text-slate-800 inline-flex items-center justify-center gap-1.5 px-2 whitespace-nowrap transition-colors',
              big ? 'h-10 text-sm' : 'h-8 text-xs')}>
            <span className={cn('w-2 h-2 rounded-full shrink-0', COLUMN_STYLE[o.stage].dot)} aria-hidden="true" />{o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

/**
 * Sudraş paytidagi karta nusxasi (ixçam: raqam, manba, summa, birinçi xabar).
 *  held   — kursor bilan yuradigan nusxa: öngga burilgan, soyali (qaysi karta uşlangani birdan körinadi)
 *  shadow — boriladigan ustundagi xira soya: karta şu yerga tuşadi
 */
function LeadGhost({ lead: l, variant }: { lead: Lead; variant: 'held' | 'shadow' }) {
  return (
    <div aria-hidden="true"
      className={cn('rounded-lg border bg-white pl-4 pr-3 py-3 text-sm select-none',
        variant === 'held' ? 'lead-held border-slate-300 shadow-2xl cursor-grabbing' : 'lead-shadow border-dashed border-slate-400 opacity-45')}>
      <p className="truncate text-[length:calc(17*var(--px))] font-bold leading-tight tracking-tight text-slate-900 tabular-nums">{leadTitle(l)}</p>
      <p className="mt-1 inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-2xs text-slate-600">
        {/instagram/i.test(l.source) ? <InstagramLogo className="w-3 h-3" /> : /telegram/i.test(l.source) ? <TelegramLogo className="w-3 h-3" /> : null}{l.source}
      </p>
      {requestLine(l.request) && <p className="mt-2 text-[length:calc(15*var(--px))] font-bold text-slate-900 tabular-nums break-words">{requestLine(l.request)}</p>}
      {l.first_message && <p className="mt-1.5 text-[length:calc(13*var(--px))] leading-snug text-slate-600 line-clamp-2 break-words">{l.first_message}</p>}
    </div>
  )
}

const LeadCard = memo(function LeadCard({ lead: l, today, now, fresh, showAssignee, onOpen, onMove, readOnly, awaiting, onContact, onDismissAwait, onArchive, onDelete }: CardActions & {
  lead: Lead; today: string; now: number; fresh: boolean; showAssignee: boolean; readOnly: boolean; awaiting: boolean
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: l.id, disabled: readOnly })
  // Bosqiç menyusi — body'ga portal (L1): karta içida bo'lsa umumiy "shisha panel" qoidasi (globals.css) unga
  // position: relative berib, kartani 2 barobar çözib, "Qönğiroq"ni siqib qöyardi; ustun overflow'i ham kesardi
  const [menu, setMenu] = useState<{ left: number; top: number; up: boolean } | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menu) return
    const close = (e: MouseEvent) => {
      const t = e.target as Node
      if (!menuRef.current?.contains(t) && !popRef.current?.contains(t)) setMenu(null)
    }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(null) }
    // Ustun yoki sahifa aylansa menyu tugmadan ajralib qolmasin — yopiladi
    const off = (e: Event) => { if (!popRef.current?.contains(e.target as Node)) setMenu(null) }
    const offResize = () => setMenu(null)
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    window.addEventListener('scroll', off, true)
    window.addEventListener('resize', offResize)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', esc)
      window.removeEventListener('scroll', off, true)
      window.removeEventListener('resize', offResize)
    }
  }, [menu])
  // Öng tugma menyusi: lid haqida qisqa ma'lumot va amallar (oçiş, bosqiç, nusxa, arxiv, öçiriş)
  const [ctx, setCtx] = useState<{ x: number; y: number } | null>(null)
  const ctxRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!ctx) return
    const close = (e: MouseEvent) => { if (!ctxRef.current?.contains(e.target as Node)) setCtx(null) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setCtx(null) }
    const off = (e: Event) => { if (!ctxRef.current?.contains(e.target as Node)) setCtx(null) }
    const offResize = () => setCtx(null)
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    window.addEventListener('scroll', off, true)
    window.addEventListener('resize', offResize)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', esc)
      window.removeEventListener('scroll', off, true)
      window.removeEventListener('resize', offResize)
    }
  }, [ctx])
  // Menyu çizilgaç haqiqiy balandligi ölçanadi: ekran pastidan çiqsa yuqoriga suriladi (izohlar uzun bölsa ham)
  useLayoutEffect(() => {
    const el = ctxRef.current
    if (!ctx || !el) return
    const h = el.offsetHeight
    const y = Math.max(8, Math.min(ctx.y, window.innerHeight - h - 8))
    if (y !== ctx.y) setCtx({ x: ctx.x, y })
  }, [ctx])
  const openCtx = (e: React.MouseEvent) => {
    e.preventDefault()
    setMenu(null)
    const W = 288, H = 460
    setCtx({ x: Math.max(8, Math.min(e.clientX, window.innerWidth - W - 8)), y: Math.max(8, Math.min(e.clientY, window.innerHeight - H - 8)) })
  }
  const toggleMenu = () => {
    if (menu) { setMenu(null); return }
    const r = menuRef.current?.getBoundingClientRect()
    if (!r) return
    const H = (LEAD_STAGES.length - (l.stage === 'lost' || l.stage === 'won' ? 0 : 1)) * 37 + 10 // menyu balandligi (bandlar soni bo'yiça)
    const up = window.innerHeight - r.bottom < H + 12 && r.top > H + 12
    const W = 224
    setMenu({ left: Math.max(8, Math.min(window.innerWidth - W - 8, r.right - W)), top: up ? r.top - 6 : r.bottom + 6, up })
  }

  const a = contactActions(l)
  // Majburiyatlar (nazorat, 1-bosqiç) — ish vaqti bo'yiça muddat; eng yaqini kartada
  const obls = readOnly ? [] : leadObligations(l, now)
  const late = obls.some((o) => obligationState(o, now) === 'overdue')
  const due = l.stage === 'thinking' && l.next_contact_at ? (l.next_contact_at < today ? 'over' : l.next_contact_at === today ? 'today' : null) : null
  const stale = l.stage === 'thinking' && now - new Date(l.last_attempt_at || l.first_contact_at || l.created_at).getTime() > LEAD_RULES.staleDays * 86_400_000
  const urgent = late || due === 'over'

  return (
    <article ref={setNodeRef} onContextMenu={openCtx}
      className={cn('liquid-glass relative rounded-lg border pl-4 pr-3 py-3 text-sm select-none',
        isDragging ? 'opacity-35' : fresh && 'lead-arrive')}>
      {/* Shoşilinç: 15 daqiqadan oşdi yoki aloqa muddati ötdi — çap tomonda qizil çiziq */}
      {urgent && <span className="absolute inset-y-0 left-0 w-1 rounded-l-lg bg-rose-600" aria-hidden="true" />}
      <div {...listeners} {...attributes} role="button" tabIndex={0} aria-label={`${leadTitle(l)} — oçiş`}
        onClick={() => onOpen(l.id)} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(l.id) }}
        className={cn('outline-none rounded-md focus-visible:ring-2 focus-visible:ring-blue-400', !readOnly && 'cursor-grab')}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-2">
          <p className="min-w-0 truncate text-[length:calc(17*var(--px))] font-bold leading-tight tracking-tight text-slate-900 tabular-nums">{leadTitle(l)}</p>
          {!late && <span className="text-2xs text-slate-400 whitespace-nowrap tabular-nums" title={stamp(l.last_inbound_at)}>{ago(l.last_inbound_at, now)}</span>}
        </div>
        {/* Instagram username (egasi: ism örniga) — sarlavha telefon bo'lsa, ostida */}
        {l.instagram && l.phone && (
          <p className="mt-0.5 text-xs font-medium text-pink-700 inline-flex items-center gap-1 break-all"><InstagramLogo className="w-3.5 h-3.5 shrink-0" />{l.instagram}</p>
        )}
        <div className="mt-1 flex flex-wrap items-center gap-1 text-2xs">
          <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 inline-flex items-center gap-1">
            {/instagram/i.test(l.source) ? <InstagramLogo className="w-3 h-3" /> : /telegram/i.test(l.source) ? <TelegramLogo className="w-3 h-3" /> : null}{l.source}
          </span>
          {l.repeat_count > 0 && <span className="px-1.5 py-0.5 rounded-md bg-sky-100 text-sky-800 font-medium">qayta yozdi{l.repeat_count > 1 ? ` ${l.repeat_count} marta` : ''}</span>}
        </div>
        {obls.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1">{obls.slice(0, 2).map((o) => <ObligationChip key={o.kind} o={o} now={now} />)}</div>
        )}
        {requestLine(l.request, l.stage === 'won') && <p className="mt-2 text-[length:calc(15*var(--px))] font-bold text-slate-900 tabular-nums break-words">{requestLine(l.request, l.stage === 'won')}</p>}
        {l.first_message && <p className="mt-1.5 text-[length:calc(13*var(--px))] leading-snug text-slate-600 line-clamp-2 break-words">{l.first_message}</p>}
        {l.client_label && <p className="mt-1.5 text-xs text-emerald-700">Mijoz: {l.client_label}{hasFeature('crm_orders') ? `, ${l.client_orders} ta buyurtma` : ''}</p>}

        {l.stage === 'no_answer' && (
          <p className="mt-1.5 text-xs font-medium text-amber-700 tabular-nums">{l.attempts}-uriniş{l.last_attempt_at ? `, ${stamp(l.last_attempt_at)}` : ''}</p>
        )}
        {l.stage === 'thinking' && (
          <p className={cn('mt-1.5 text-xs', due === 'over' ? 'text-rose-700 font-semibold' : due === 'today' ? 'text-amber-700 font-semibold' : 'text-violet-700')}>
            {l.reason?.label}{l.next_contact_at ? `, aloqa: ${due === 'today' ? 'bugun' : fmtDate(l.next_contact_at)}` : ''}
            {stale && ', 30 kundan beri aloqasiz'}
          </p>
        )}
        {l.stage === 'lost' && l.reason && <p className="mt-1.5 text-xs text-slate-500">{l.reason.label}</p>}
        {l.order && (
          <p className="mt-1.5 text-xs text-slate-700"><span className="font-semibold tabular-nums">{l.order.order_number}</span>: {ORDER_STAGE_FOR_LEAD[l.order.stage] || l.order.stage}</p>
        )}
        {hasFeature('crm_orders') && l.stage === 'in_progress' && !l.order && <p className="mt-1.5 text-xs font-medium text-amber-700">Buyurtma hali yozilmagan</p>}
        {showAssignee && (
          <p className="mt-1.5 text-2xs text-slate-400 inline-flex items-center gap-1"><UserRound className="w-3 h-3" aria-hidden="true" />{l.assignee?.full_name || 'Biriktirilmagan'}</p>
        )}
      </div>

      {l.stage === 'no_answer' && l.attempts >= LEAD_RULES.maxAttempts && !readOnly && (
        <button type="button" onClick={() => onMove(l, 'lost')}
          className="mt-2 w-full inline-flex items-center justify-center gap-1.5 h-8 rounded-lg bg-slate-900/5 text-xs font-medium text-slate-700 hover:bg-slate-900/10">
          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" /> {l.attempts} marta javob yöq. Bekor qilinsinmi?
        </button>
      )}

      {awaiting && !readOnly && <OutcomeRow lead={l} onMove={onMove} onDismiss={() => onDismissAwait(l.id, false)} />}

      {/* Aloqa tugmalari: asosiysi — qönğiroq (kompyuterda — raqamni nusxalaydi, L2) */}
      {/* Kartaning eni ustun eniga bog'liq (MacBook'da tor): tugma matni sig'masa — faqat ikonka qoladi, matn tugmadan chiqib ketmaydi */}
      <div className="mt-2.5 flex items-center gap-1 [container-type:inline-size]">
        {a.tel && (
          <a href={a.tel} onClick={(e) => onContact(l, 'phone', e)} title="Qönğiroq" aria-label="Qönğiroq"
            className="flex-1 min-w-0 overflow-hidden inline-flex items-center justify-center gap-1.5 h-10 px-2 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-bold whitespace-nowrap transition-colors">
            <Phone className="w-4 h-4 shrink-0" aria-hidden="true" /><span className="truncate [@container(max-width:219px)]:hidden">Qönğiroq</span>
          </a>
        )}
        {a.tg && (a.tel ? (
          <IconLink href={a.tg} title="Telegram'da yoziş" tone="sky" onClick={() => onContact(l, 'telegram')}><TelegramLogo className="w-5 h-5" /></IconLink>
        ) : (
          <a href={a.tg} target="_blank" rel="noreferrer" onClick={() => onContact(l, 'telegram')}
            title="Telegram'da yoziş" aria-label="Telegram'da yoziş"
            className="flex-1 min-w-0 overflow-hidden inline-flex items-center justify-center gap-1.5 h-9 px-2 rounded-lg bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold whitespace-nowrap transition-colors">
            <TelegramLogo className="w-5 h-5 shrink-0 rounded-full ring-1 ring-white/70" /><span className="truncate [@container(max-width:159px)]:hidden">Telegram'da yoziş</span>
          </a>
        ))}
        {a.ig && (a.tel || a.tg ? (
          <IconLink href={a.ig} title="Instagram'da oçiş" tone="pink" onClick={() => onContact(l, 'instagram')}><InstagramLogo className="w-5 h-5" /></IconLink>
        ) : (
          <a href={a.ig} target="_blank" rel="noreferrer" onClick={() => onContact(l, 'instagram')}
            title="Instagram'da oçiş" aria-label="Instagram'da oçiş"
            className="flex-1 min-w-0 overflow-hidden inline-flex items-center justify-center gap-1.5 h-9 px-2 rounded-lg bg-pink-600 hover:bg-pink-700 text-white text-xs font-semibold whitespace-nowrap transition-colors">
            <InstagramLogo className="w-5 h-5 shrink-0 rounded-md ring-1 ring-white/70" /><span className="truncate [@container(max-width:159px)]:hidden">Instagram'da oçiş</span>
          </a>
        ))}
        {!readOnly && (
          <div className="relative" ref={menuRef}>
            <IconBtn title="Bosqiçga ötkaziş" onClick={toggleMenu} expanded={!!menu}><MoreVertical className="w-4 h-4" aria-hidden="true" /></IconBtn>
            {menu && createPortal(
              <div ref={popRef} role="menu" aria-label="Bosqiçga ötkaziş"
                style={{ position: 'fixed', left: menu.left, top: menu.top, transform: menu.up ? 'translateY(-100%)' : undefined }}
                className="z-[60] w-56 rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
                {orderedStages().filter((s) => s !== l.stage).map((s) => (
                  <button key={s} role="menuitem" type="button" onClick={() => { setMenu(null); onMove(l, s) }}
                    className="w-full flex items-center gap-2 text-left px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
                    <span className={cn('w-2 h-2 rounded-full', COLUMN_STYLE[s].dot)} aria-hidden="true" />{LEAD_STAGE_LABELS[s]}
                  </button>
                ))}
                {/* Yopilgan lid (Bekor, Buyurtma berdi) — arxivga faqat qölda (egasi 28.11, L13) */}
                {(l.stage === 'lost' || l.stage === 'won') && (
                  <button role="menuitem" type="button" onClick={() => { setMenu(null); onArchive(l) }}
                    className="w-full flex items-center gap-2 text-left px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 border-t border-slate-100">
                    <Archive className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />Arxivga ötkaziş
                  </button>
                )}
              </div>,
              document.body,
            )}
          </div>
        )}
      </div>
      {ctx && createPortal(
        <div ref={ctxRef} role="menu" aria-label={`${leadTitle(l)} — amallar`} style={{ position: 'fixed', left: ctx.x, top: ctx.y, maxHeight: 'calc(100dvh - 16px)' }}
          className="z-[60] w-72 rounded-xl border border-slate-200 bg-white shadow-xl overflow-y-auto overscroll-contain text-sm"
          onContextMenu={(e) => e.preventDefault()}>
          {/* Ma'lumot */}
          <div className="px-3.5 py-3 border-b border-slate-100 bg-slate-50/70 space-y-1">
            <p className="font-semibold text-slate-900 tabular-nums break-all">{leadTitle(l)}</p>
            <p className="text-xs text-slate-500 inline-flex items-center gap-1.5 flex-wrap">
              <span className={cn('inline-flex items-center gap-1 font-medium', COLUMN_STYLE[l.stage].head)}><span className={cn('w-1.5 h-1.5 rounded-full', COLUMN_STYLE[l.stage].dot)} aria-hidden="true" />{LEAD_STAGE_LABELS[l.stage]}</span>
              <span>· {l.source} · {stamp(l.created_at)}</span>
            </p>
            {(l.phone || l.instagram || l.telegram) && (
              <p className="text-xs text-slate-600 break-all">
                {[l.phone && fmtPhone(l.phone), l.instagram && `IG @${l.instagram}`, l.telegram && `TG @${l.telegram}`].filter(Boolean).join(' · ')}
              </p>
            )}
            {requestLine(l.request) && <p className="text-xs text-slate-700">{requestLine(l.request)}</p>}
            <p className="text-xs text-slate-500">Mas'ul: {l.assignee?.full_name || 'Biriktirilmagan'}{l.attempts ? ` · ${l.attempts}-uriniş` : ''}</p>
            {l.reason && <p className="text-xs text-slate-500">Sabab: {l.reason.label}{l.next_contact_at ? ` · aloqa: ${fmtDate(l.next_contact_at)}` : ''}</p>}
            {(l.messages?.length ? l.messages[l.messages.length - 1]?.text : l.first_message) && (
              <p className="text-xs text-slate-600 line-clamp-2 break-words">«{l.messages?.length ? l.messages[l.messages.length - 1].text : l.first_message}»</p>
            )}
          </div>
          {/* Amallar */}
          <div className="py-1">
            <button role="menuitem" type="button" onClick={() => { setCtx(null); onOpen(l.id) }} className="w-full text-left px-3.5 py-2 text-slate-700 hover:bg-slate-50">Kartani oçiş</button>
            {!readOnly && orderedStages().filter((s2) => s2 !== l.stage).map((s2) => (
              <button key={s2} role="menuitem" type="button" onClick={() => { setCtx(null); onMove(l, s2) }}
                className="w-full flex items-center gap-2 text-left px-3.5 py-2 text-slate-700 hover:bg-slate-50">
                <span className={cn('w-2 h-2 rounded-full', COLUMN_STYLE[s2].dot)} aria-hidden="true" />{LEAD_STAGE_LABELS[s2]} — ötkaziş
              </button>
            ))}
            {/* Menejer — faqat yopilgan lidni arxivlaydi, öçirmaydi (nazorat); admin (showAssignee) — hammasi */}
            {!readOnly && (l.stage === 'lost' || l.stage === 'won' || showAssignee) && (
              <button role="menuitem" type="button" onClick={() => { setCtx(null); onArchive(l) }} className="w-full flex items-center gap-2 text-left px-3.5 py-2 text-slate-700 hover:bg-slate-50 border-t border-slate-100">
                <Archive className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />Arxivga ötkaziş
              </button>
            )}
            {showAssignee && (
              <button role="menuitem" type="button" onClick={() => { setCtx(null); onDelete(l) }} className="w-full text-left px-3.5 py-2 font-medium text-rose-600 hover:bg-rose-50 border-t border-slate-100">
                Lidni öçiriş…
              </button>
            )}
          </div>
        </div>,
        document.body,
      )}
    </article>
  )
})

function IconBtn({ title, onClick, expanded, children }: { title: string; onClick: () => void; expanded?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" title={title} aria-label={title} onClick={onClick} {...(expanded !== undefined ? { 'aria-haspopup': 'menu' as const, 'aria-expanded': expanded } : {})}
      className="h-9 w-8 shrink-0 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white/60 text-slate-600 hover:bg-white transition-colors">
      {children}
    </button>
  )
}
function IconLink({ href, title, tone, onClick, children }: { href: string; title: string; tone: 'sky' | 'pink'; onClick: () => void; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" title={title} aria-label={title} onClick={onClick}
      className={cn('h-9 w-8 shrink-0 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white/60 hover:bg-white transition-colors', tone === 'sky' ? 'text-sky-600' : 'text-pink-600')}>
      {children}
    </a>
  )
}

/** Oyna qobig'i: sarlavha, yopiş, mazmun — hamma oynalarda bir xil */
function DialogShell({ title, subtitle, width = 'max-w-md', onClose, children, footer, side, closing }: {
  title: string; subtitle?: React.ReactNode; width?: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode
  /** Yonidagi suhbat (lid oynasi, L22) — keng ekranda ekran teng ikkiga: chapda karta, o'ngda suhbat (SplitWindow) */
  side?: React.ReactNode
  /** Yopilmoqda — keng ekranda karta chapga, suhbat o'ngga siljib ketadi (keyin oyna yopiladi) */
  closing?: boolean
}) {
  const body = (
    <>
      <div className={cn('flex justify-between gap-3 px-5 border-b border-slate-100', side ? cn(SPLIT_HEAD_H, 'shrink-0 items-center') : 'items-start pt-5 pb-3')}>
        <div className="min-w-0">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 tabular-nums break-words">{title}</h2>
          {subtitle && <div className="mt-1 text-[length:calc(15*var(--px))] text-slate-600">{subtitle}</div>}
        </div>
        <button type="button" onClick={onClose} aria-label="Yopiş" className="p-1.5 -mr-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"><X className="w-5 h-5" /></button>
      </div>
      <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
      {footer && <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/60 flex flex-wrap justify-end gap-2">{footer}</div>}
    </>
  )
  if (!side) {
    // z-[110]: lid oynasi (SplitWindow) ustidan ochiladi — uning suhbat yarmi z-[101] da, oddiy Modal (z-[100]) uning
    // ostida qolib, tugmalari körinmay qolardi (2026-12-09, "Jarayon ga ötkaziş")
    return <Modal isOpen onClose={onClose} className="z-[110]" contentClassName={cn('bg-white rounded-2xl w-full shadow-2xl max-h-[90dvh] flex flex-col overflow-hidden', width)}>{body}</Modal>
  }
  return <SplitWindow left={body} right={side} onClose={onClose} closing={closing} narrowWidth={width} />
}

/** To'liq yozişmalar xotirasi: lid qayta oçilganda darhol körinadi, fonda yangilanadi */
const fullMsgs = new Map<string, { key: string; messages: Lead['messages'] }>()
/**
 * Lidning to'liq yozişmasi. Röyxatda har lidning faqat oxirgi xabarlari keladi (tezlik uçun) — suhbat oçilganda
 * to'liq yozişma serverdan olinadi. Yangi xabar kelsa (röyxatdagi oxirgi xabar yoki soni özgarsa) — qayta olinadi;
 * ungaça eski to'liq yozişma + yangi kelgan oxirgi xabar körsatiladi (xabar keçikmasin).
 */
function useLeadMessages(l: Lead): Lead['messages'] {
  const tail = l.messages || []
  const key = `${l.msg_count ?? tail.length}|${tail[tail.length - 1]?.at || ''}`
  const [, bump] = useState(0)
  useEffect(() => {
    if (!l.msgs_partial || fullMsgs.get(l.id)?.key === key) return
    let live = true
    fetch(`/api/leads?id=${l.id}&part=messages`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!j || !Array.isArray(j.messages)) return
        if (fullMsgs.size > 40) fullMsgs.delete(fullMsgs.keys().next().value as string)
        fullMsgs.set(l.id, { key, messages: j.messages })
        if (live) bump((n) => n + 1)
      })
      .catch(() => { /* tarmoq xatosi — oxirgi xabarlar körinib turadi */ })
    return () => { live = false }
  }, [l.id, key, l.msgs_partial])
  if (!l.msgs_partial) return tail
  const hit = fullMsgs.get(l.id)
  if (!hit) return tail
  if (hit.key === key) return hit.messages
  const lastAt = hit.messages[hit.messages.length - 1]?.at || ''
  return [...hit.messages, ...tail.filter((m) => (m.at || '') > lastAt)]
}

/**
 * Lid suhbati (L22, egasi 28.11): lid oynasining o'ng yarmida. Kanallar — Instagram va (lid Telegram'da yozişgan
 * bo'lsa yoki Telegram username'i bo'lsa) Telegram. Ma'lumot — `leads.messages`; panel — umumiy ChatPanel.
 */
export function LeadChat({ lead: l, onSent, compact }: { lead: Lead; onSent: () => void; compact?: boolean }) {
  const msgs = useLeadMessages(l)
  const all: ChatMsg[] = (msgs.length ? msgs : l.first_message ? [{ text: l.first_message, at: l.created_at }] : []) as ChatMsg[]
  const has = (c: ChatChannel) => all.some((m) => chOf(m) === c)
  // Kanal körinadi: yozişma bor bo'lsa yoki lidda şu kanal username'i bo'lsa (Instagram — manbasi Instagram bo'lsa ham)
  // Kanali yozilmagan xabar (masalan qönğiroq lidining birinçi izohi) Instagram deb sanalmaydi
  const ids = (['instagram', 'telegram'] as ChatChannel[]).filter((c) => (c === 'instagram'
    ? Boolean(l.instagram) || Boolean(l.manychat_contact_id) || /instagram/i.test(l.source) || all.some((m) => m.channel === 'instagram')
    : has(c) || Boolean(l.telegram)))
  // Heç qaysi tarmoqqa aloqasi yöq lid (qönğiroq, ofisga keldi…) — tarmoqsiz oddiy panel
  const plain = ids.length === 0
  if (plain) ids.push('instagram')
  // Instagram boti: menejer yozsa 12 soat jim; qölda ham töxtatib/yoqib qöysa böladi
  const botPausedUntil = l.bot_paused_until && new Date(l.bot_paused_until).getTime() > Date.now() ? l.bot_paused_until : null
  const [botBusy, setBotBusy] = useState(false)
  const [botErr, setBotErr] = useState('')
  async function toggleBot(paused: boolean) {
    setBotBusy(true); setBotErr('')
    const err = await api({ action: 'bot', id: l.id, paused })
    setBotBusy(false)
    if (err) { setBotErr(err); return }
    onSent()
  }
  // Instagram suhbati bog'lanmagan (suhbat yozilishidan oldin tushgan lid) — menejer ManyChat'dagi suhbat manzilini qo'yadi
  const [mcLink, setMcLink] = useState('')
  const [mcBusy, setMcBusy] = useState(false)
  const [mcErr, setMcErr] = useState('')
  async function linkManychat() {
    if (!mcLink.trim() || mcBusy) return
    setMcBusy(true); setMcErr('')
    const err = await api({ action: 'link_manychat', id: l.id, contact: mcLink.trim() })
    setMcBusy(false)
    if (err) { setMcErr(err); return }
    setMcLink('')
    onSent()
  }
  const channels: ChannelSpec[] = ids.map((c) => plain
    ? {
        id: c, canWrite: false, plain: { title: 'Xabarlar', sub: l.source || undefined },
        cantWriteNote: l.phone
          ? "Bu lid Instagram yoki Telegram'da yozişmagan — u bilan telefon orqali boğlaning."
          : "Bu lid Instagram yoki Telegram'da yozişmagan. Lid kartasiga telefon yoki username qöşing.",
      }
    : c === 'instagram'
    ? {
        id: c, name: l.ig_name, handle: l.instagram,
        openHref: instagramLink(l), openTitle: l.instagram ? undefined : "ManyChat'dagi suhbatni oçiş (Instagram username yo'q)",
        canWrite: Boolean(l.manychat_contact_id),
        cantWriteNote: l.manychat_contact_id ? undefined : !(hasFeature('crm_manychat') && manychatPage()) ? (
          l.instagram
            ? "Instagram hali saytga ulanmagan. Javobni Instagram'ning özida yozing — yuqoridagi «Oçiş» tugmasi mijoz profilini oçadi."
            : "Instagram hali saytga ulanmagan va bu lidning username'i yöq. Lid kartasiga username qöşing."
        ) : (
          <span className="block space-y-2">
            <span className="block">
              Bu lidning Instagram suhbati saytga hali boğlanmagan. <a href={`https://app.manychat.com/${manychatPage()}/chat`} target="_blank" rel="noreferrer" className="font-medium text-pink-700 hover:underline">ManyChat</a>'da
              shu mijoz suhbatini oching va manzilini shu yerga qöying — keyin yozişma va javob yoziş şu yerda.
            </span>
            <span className="flex items-center gap-2">
              <input value={mcLink} onChange={(e) => setMcLink(e.target.value)} placeholder="app.manychat.com/…/chat/…" aria-label="ManyChat suhbati manzili"
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void linkManychat() } }}
                className="flex-1 min-w-0 h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none" />
              <button type="button" onClick={() => void linkManychat()} disabled={!mcLink.trim() || mcBusy}
                className="h-9 px-3 shrink-0 rounded-lg bg-pink-600 hover:bg-pink-700 text-white text-xs font-semibold disabled:opacity-40 inline-flex items-center gap-1.5">
                {mcBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}Boğlaş
              </button>
            </span>
            {mcErr && <span role="alert" className="block font-medium text-rose-600">{mcErr}</span>}
          </span>
        ),
        hint: "Instagram'da boradi; bot shu mijozga 12 soat jim turadi.",
        extra: l.manychat_contact_id ? (
          <div className="px-4 py-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
            <span className={cn('inline-flex items-center gap-1.5', botErr ? 'text-rose-600' : botPausedUntil ? 'text-amber-700' : 'text-emerald-700')}>
              <span className={cn('w-1.5 h-1.5 rounded-full', botPausedUntil ? 'bg-amber-500' : 'bg-emerald-500')} aria-hidden="true" />
              {botErr || (botPausedUntil ? `Bot jim — ${stamp(botPausedUntil)} gaça (menejer yozişyapti)` : 'Bot javob beryapti')}
            </span>
            <button type="button" disabled={botBusy} onClick={() => void toggleBot(!botPausedUntil)}
              className="h-7 px-2 rounded-md border border-slate-200 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              {botPausedUntil ? 'Botni yoqiş' : "Botni töxtatiş"}
            </button>
          </div>
        ) : undefined,
      }
    : {
        id: c, name: l.tg_name, handle: l.telegram,
        openHref: l.telegram ? `https://t.me/${l.telegram}` : null,
        canWrite: Boolean(l.telegram_chat_id),
        composeHref: l.telegram ? (t: string) => `https://t.me/${l.telegram}?text=${encodeURIComponent(t)}` : undefined,
        cantWriteNote: "Mijoz kompaniyaning Telegram akkauntiga yozgaç, suhbat şu yerda körinadi va saytdan javob yozsa böladi.",
        hint: "Kompaniya akkaunti nomidan Telegram'da boradi.",
      })
  return (
    <ChatPanel messages={all} channels={channels} onSent={onSent} compact={compact} forward={{ clientId: l.client?.id ?? null, orderId: l.order_id ?? null }}
      onSend={(ch, text) => api({ action: 'send_message', id: l.id, channel: ch, text })}
      onSendFile={(ch, media, caption) => api({ action: 'send_message', id: l.id, channel: ch, text: caption, media })}
      emptyText={(label) => (plain ? 'Bu lid bilan yozişma yöq' : `Bu lid bilan ${label}'da yozişma yöq`)} />
  )
}
const btnGhost = 'h-11 px-4 rounded-lg border border-slate-200 bg-white text-[length:calc(15*var(--px))] font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50'
const btnPrimary = 'h-11 px-5 rounded-lg bg-[#373435] hover:bg-[#4a4748] text-white text-[length:calc(15*var(--px))] font-bold disabled:opacity-50 inline-flex items-center gap-2'
const inputCls = 'mt-1 w-full h-11 rounded-lg border border-slate-200 bg-white px-3 text-[length:calc(15*var(--px))] text-slate-900 outline-none'

function MoveDialog({ lead, to, label, reasons, onClose, onSubmit }: {
  /** Qo'shimcha bosqich nomi (unga o'tkazilayotganda) */
  label?: string
  lead: Lead; to: LeadStage; reasons: Reason[]; onClose: () => void; onSubmit: (extra: Record<string, unknown>) => Promise<boolean>
}) {
  const router = useRouter()
  // UV xodim buyurtma yozmaydi — buyurtmani menejer/admin yozadi (2026-12-07)
  const isUvUser = (useDashboardUser()?.role || '').toLowerCase() === 'uv'
  const [reasonId, setReasonId] = useState('')
  const [note, setNote] = useState('')
  const [date, setDate] = useState(plusDays(1))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  // "Dizayn kerak" — lid Jarayon'ga ötgach dizayn sörovi formasi (buyurtmasiz dizayn, A)
  const [designFor, setDesignFor] = useState(false)
  // "Buyurtma berdi": sotuv summasi (faqat raqamlar) — lidning taxminiy summasidan boşlanadi
  const [amount, setAmount] = useState(lead.request?.amount ? String(lead.request.amount) : '')
  const needsReason = to === 'thinking' || to === 'lost'

  async function submit(extra: Record<string, unknown>, after?: () => void) {
    setErr('')
    if (needsReason && !reasonId) { setErr('Sababni tanlang'); return }
    if (to === 'thinking' && !date) { setErr('Keyingi aloqa sanasini tanlang'); return }
    setBusy(true)
    const ok = await onSubmit(extra)
    setBusy(false)
    // Köçiriş bölmasa — buyurtma formasiga ötilmaydi (oldin xato bölsa ham ötib ketardi)
    if (ok) after?.()
  }

  if (designFor) {
    return <RequestForm leadId={lead.id} clientId={lead.client?.id ?? null} contactLabel={leadTitle(lead)} onClose={onClose} />
  }
  return (
    <DialogShell title={lead.stage === to && to === 'thinking' && !label ? 'Yangi aloqa sanasi' : `«${label || LEAD_STAGE_LABELS[to]}» ga ötkaziş`} subtitle={<span className="tabular-nums">{leadTitle(lead)}</span>} onClose={onClose}
      footer={(
        <>
          <button type="button" onClick={onClose} className={btnGhost}>Bekor qiliş</button>
          {to === 'in_progress' ? (
            <>
              <button type="button" disabled={busy} onClick={() => void submit({ note })} className={btnGhost}>Faqat ötkaziş</button>
              {/* Buyurtmasiz dizayn (A): avval dizayn, mijoz rozi bölsa — buyurtma. Buyurtma yozib keyin bekor qiliş shart emas */}
              {/* UV lidi: dizayn sörovi yöq; buyurtmani menejer/admin UV formada yozadi (UV xodim yozmaydi, 2026-12-07) */}
              {hasFeature('crm_design') && lead.line !== 'uv' && (
              <button type="button" disabled={busy} onClick={() => void submit({ note }, () => setDesignFor(true))} className={btnGhost}
                title="Mijoz avval dizaynni körmoqçi — buyurtma yozilmasdan dizaynerga">
                Dizayn kerak
              </button>
              )}
              <button type="button" disabled={busy} onClick={() => router.push(`/leads/vazifalar?lead=${lead.id}`)} className={btnGhost}
                title="Şu lid böyiça muddatli vazifa qöşiş">
                Vazifa
              </button>
              {hasFeature('crm_orders') && !isUvUser && (
              <button type="button" disabled={busy} onClick={() => void submit({ note }, () => router.push(lead.line === 'uv' ? `/orders/new?kind=uv&lead=${lead.id}` : `/orders/new?lead=${lead.id}`))} className={btnPrimary}>
                <Plus className="w-4 h-4" aria-hidden="true" /> Buyurtma yoziş
              </button>
              )}
            </>
          ) : to === 'won' ? (
            <button type="button" disabled={busy} onClick={() => void submit({ note, amount: amount || undefined })} className={btnPrimary}>
              {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}Sotuvni yopiş
            </button>
          ) : (
            <button type="button" disabled={busy}
              onClick={() => void submit({ reasonId: reasonId || undefined, reasonNote: note, nextContactAt: to === 'thinking' ? date : undefined })}
              className={btnPrimary}>
              {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}Ötkaziş
            </button>
          )}
        </>
      )}>
      <div className="space-y-4">
        {needsReason && (
          <fieldset>
            <legend className="text-sm font-medium text-slate-800 mb-2">Sabab <span className="text-rose-600">*</span></legend>
            <div className="grid gap-1.5">
              {reasons.map((r) => (
                <label key={r.id} className={cn('flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm cursor-pointer transition-colors',
                  reasonId === r.id ? 'border-slate-900 bg-slate-50 text-slate-900' : 'border-slate-200 text-slate-700 hover:bg-slate-50')}>
                  <input type="radio" name="reason" value={r.id} checked={reasonId === r.id} onChange={() => setReasonId(r.id)} className="accent-slate-900" />
                  {r.label}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {to === 'thinking' && (
          <div className="block">
            <span className="text-sm font-medium text-slate-800">Keyingi aloqa sanasi <span className="text-rose-600">*</span></span>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {[['Ertaga', 1], ['3 kundan keyin', 3], ['Bir haftadan keyin', 7]].map(([lab, n]) => (
                <button key={lab} type="button" onClick={() => setDate(plusDays(n as number))}
                  className={cn('h-8 px-2.5 rounded-lg border text-xs font-medium', date === plusDays(n as number) ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 text-slate-700 hover:bg-slate-50')}>{lab}</button>
              ))}
            </div>
            <DateInput value={date} min={tashkentToday()} onChange={setDate} aria-label="Keyingi aloqa sanasi" className={inputCls} />
          </div>
        )}
        {to === 'won' && (
          <label className="block">
            <span className="text-sm font-medium text-slate-800">Sotuv summasi, söm <span className="text-slate-400 font-normal">(ixtiyoriy)</span></span>
            <input value={amount ? formatNumber(Number(amount)) : ''} onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 13))}
              inputMode="numeric" autoFocus placeholder="Masalan: 1 500 000" className={cn(inputCls, 'tabular-nums')} />
            <span className="mt-1 block text-xs text-slate-500">Hisobotdagi savdo summasi şundan yiğiladi.</span>
          </label>
        )}
        {to === 'in_progress' && hasFeature('crm_orders') && (
          <p className="text-sm leading-relaxed text-slate-600">
            Mijoz rozi böldi. Buyurtma yozing: u şu lidga boğlanadi, holati (dizayn, çop etiş) kartada avtomatik körinadi.
          </p>
        )}
        <label className="block">
          <span className="text-sm font-medium text-slate-800">Izoh <span className="text-slate-400 font-normal">(ixtiyoriy)</span></span>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className={cn(inputCls, 'h-auto py-2')} />
        </label>
        {err && <p role="alert" className="text-sm font-medium text-rose-600">{err}</p>}
      </div>
    </DialogShell>
  )
}

/** Birlaştiriş uçun lid tanlaş: telefon yoki username böyiça qidiriladi; tanlangan lid joriy lidga qöşiladi */
function MergePicker({ lead, others, onClose, onPick }: { lead: Lead; others: Lead[]; onClose: () => void; onPick: (from: Lead) => void }) {
  const [q, setQ] = useState('')
  const needle = q.trim().toLowerCase().replace(/\s/g, '')
  const list = others
    .filter((o) => !needle || [o.phone, o.instagram, o.telegram, o.contact_raw, o.first_message].some((x) => (x || '').toLowerCase().replace(/\s/g, '').includes(needle)))
    .slice(0, 30)
  return (
    <DialogShell title="Boşqa lid bilan birlaştiriş" subtitle={<>Tanlangan lid <b className="tabular-nums">{leadTitle(lead)}</b> ga qöşiladi va öçadi.</>} onClose={onClose}>
      <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Telefon yoki username" aria-label="Lidni qidiriş" className={inputCls} />
      <ul className="mt-3 max-h-[50vh] overflow-y-auto divide-y divide-slate-200 rounded-lg border border-slate-200">
        {list.map((o) => (
          <li key={o.id}>
            <button type="button" onClick={() => onPick(o)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50">
              <span className="min-w-0">
                <span className="block truncate text-[length:calc(15*var(--px))] font-bold tabular-nums text-slate-900">{leadTitle(o)}</span>
                <span className="block truncate text-sm text-slate-600">{[o.instagram && o.phone ? `@${o.instagram}` : '', o.source, o.first_message].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="shrink-0 text-sm font-semibold text-slate-700">{stageLabelOfLead(o)}</span>
            </button>
          </li>
        ))}
        {list.length === 0 && <li className="px-4 py-6 text-sm text-slate-600">Mos lid topilmadi. Telefon yoki username’ning bir qismini yozib köring.</li>}
      </ul>
    </DialogShell>
  )
}

function LeadDetail({ lead: l, managers, canAssign, onClose, onChanged, onMove, onColumn, others, onStartMerge, awaiting, onContact, onDismissAwait, onArchive, onLinkClient }: {
  lead: Lead; managers: Manager[]; canAssign: boolean; onClose: () => void; onChanged: () => void; onMove: (to: LeadStage) => void
  /** Ustunga köçiriş (kompaniya qöşgan bosqiç yoki öşa asosiy bosqiçga qaytiş) */
  onColumn: (colId: string) => void
  /** Boşqa faol lidlar bormi (birlaştiriş tugmasi uçun) va tanlaş oynasini oçiş — oyna lid oynasi yopilgaç alohida oçiladi
   *  (lid oynasining öng yarmi — yozişma — uning ustini yopib qöyardi) */
  others: Lead[]
  onStartMerge: () => void
  awaiting: boolean; onContact: CardActions['onContact']; onDismissAwait: CardActions['onDismissAwait']; onArchive: CardActions['onArchive']
  /** Bazadagi mijozga boğlaş yoki almaştiriş oynasi */
  onLinkClient: () => void
}) {
  const [events, setEvents] = useState<LeadEvent[] | null>(null)
  // Yopiliş — avval siljib ketiş harakati, keyin oyna yopiladi; harakatni kamaytirish yoqilgan bo'lsa — darhol
  const { closing, close } = useSplitClose(onClose)
  const wide = useWide()
  // Qöng‘iroqlar (Moi zvonki): "Lid" bölimida röyxat, "Tarix"da — vaqt çizigida, yozuvi bilan (egasi, 2026-12-12)
  const calls = useLeadCalls(l.id)
  const [note, setNote] = useState('')
  // Kontakt tahriri (L7): telefon, Instagram username (egasi: ism örniga), Telegram
  const contactInit = { phone: l.phone || '', instagram: l.instagram || '', telegram: l.telegram || '' }
  const [cnt, setCnt] = useState(contactInit)
  const cntDirty = (['phone', 'instagram', 'telegram'] as const).some((k) => k === 'phone'
    ? cnt.phone.replace(/\D/g, '') !== contactInit.phone.replace(/\D/g, '')
    : cnt[k].trim().replace(/^@/, '') !== contactInit[k])
  // Sörov tafsiloti — kompaniya sozlagan maydonlar (Sozlamalar → CRM nazorati → Lid maydonlari)
  const fields = visibleFields(leadForm())
  const reqInit = Object.fromEntries(fields.map((f) => [f.key, l.request?.[f.key] == null ? '' : String(l.request[f.key])])) as Record<string, string>
  const [req, setReq] = useState(reqInit)
  const reqDirty = fields.some((f) => (req[f.key] ?? '').trim() !== (reqInit[f.key] ?? '').trim())
  // Lid serverda özgarsa (masalan "Buyurtma berdi"da summa yozildi) — maydonlar yangi qiymatni körsatsin
  const reqKey = JSON.stringify(l.request || {})
  useEffect(() => { setReq(reqInit) }, [reqKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const [saving, setSaving] = useState(false)
  // Tarix yuklanmasa — "bo'sh" emas, xato va "Qayta uriniş" (HOLAT.md I2)
  const [eventsErr, setEventsErr] = useState(false)
  const loadEvents = useCallback(async () => {
    try {
      const r = await fetch(`/api/leads?id=${l.id}`, { cache: 'no-store' })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(String(r.status))
      setEvents(j.events || [])
      setEventsErr(false)
    } catch {
      setEventsErr(true)
      setEvents((prev) => prev ?? [])
    }
  }, [l.id])
  useEffect(() => { void loadEvents() }, [loadEvents, l.stage, l.attempts])

  const a = contactActions(l)
  // Oyna oçiq turganda ham muddat yangilanib tursin
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(i) }, [])
  const obls = leadObligations(l, now)
  async function act(body: Record<string, unknown>) {
    setSaving(true)
    const err = await api({ id: l.id, ...body })
    setSaving(false)
    if (err) { void alertDialog({ title: 'Saqlanmadi', message: err, tone: 'error' }); return false }
    onChanged(); void loadEvents()
    return true
  }
  // Tarix: lid hodisalari + qöng‘iroqlar, vaqt böyiça (yangisi tepada)
  const timeline = useMemo(() => {
    const items: { at: string; call?: NonNullable<typeof calls>[number]; e?: LeadEvent }[] = [
      ...(events || []).map((e) => ({ at: e.created_at, e })),
      ...(calls || []).map((call) => ({ at: call.started_at, call })),
    ]
    return items.sort((x, y) => Date.parse(y.at) - Date.parse(x.at))
  }, [events, calls])
  const EVENT_LABEL: Record<string, string> = { created: 'Lid tuşdi', repeat: 'Qayta yozdi', call: 'Aloqa', note: 'Izoh', stage: 'Bosqiç', assign: 'Biriktirildi', order_link: 'Buyurtmaga boğlandi', won: 'Sotuv yopildi', reminder: 'Eslatma', violation: 'Qoidabuzarlik', penalty_cancel: 'Jarima bekor qilindi' }
  const st = COLUMN_STYLE[l.stage]

  const subtitle = (
        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className={cn('inline-flex items-center gap-1.5 font-bold', st.head)}><span className={cn('w-2.5 h-2.5 rounded-full', st.dot)} aria-hidden="true" />{stageLabelOfLead(l)}</span>
          <span>{l.source}, {stamp(l.created_at)}</span>
        </span>
  )
  const contactRow = (
          // Telefonda uçala tugma bitta qatorda (egasi, 2026-12-12): teng ustunlar, kiçikroq bo'şliq, "Qönğiroq"
          <div className="flex gap-1.5 sm:flex-wrap sm:gap-2 [&>*]:max-sm:flex-1 [&>*]:max-sm:min-w-0 [&>*]:max-sm:justify-center [&>*]:max-sm:px-1.5 [&>*]:max-sm:gap-1 [&>*]:max-sm:text-[length:calc(13*var(--px))]">
            {a.tel && <a href={a.tel} onClick={(e) => onContact(l, 'phone', e)} className="h-11 px-5 inline-flex items-center gap-2 rounded-lg bg-[#373435] hover:bg-[#4a4748] text-white text-[length:calc(15*var(--px))] font-bold"><Phone className="w-5 h-5" />Qönğiroq<span className="max-sm:hidden">&nbsp;qiliş</span></a>}
            {/* "Nusxalaş" örniga — Instagram (egasi, 2026-11-28). Username yöq bo'lsa — kulrang, Kontakt'da kiritiladi */}
            {a.ig
              ? <a href={a.ig} target="_blank" rel="noreferrer" onClick={() => onContact(l, 'instagram')} className={cn(btnGhost, 'inline-flex items-center gap-1.5 px-3 text-pink-700')}><InstagramLogo className="w-5 h-5" />Instagram</a>
              : <button type="button" disabled title={hasFeature('crm_manychat') ? "Instagram username ham, ManyChat suhbati ham yo'q — pastda Kontakt'da username yozing" : "Instagram username yo'q — pastda Kontakt'da yozing"} className={cn(btnGhost, 'inline-flex items-center gap-1.5 px-3 text-slate-400 cursor-not-allowed')}><InstagramLogo className="w-5 h-5 opacity-50" />Instagram</button>}
            {a.tg && <a href={a.tg} target="_blank" rel="noreferrer" onClick={() => onContact(l, 'telegram')} className={cn(btnGhost, 'inline-flex items-center gap-1.5 px-3 text-sky-700')}><TelegramLogo className="w-5 h-5" />Telegram</a>}
          </div>
  )
  const outcome = awaiting && !l.archived_at ? <OutcomeRow big lead={l} onMove={(_, to) => onMove(to)} onDismiss={() => onDismissAwait(l.id, false)} /> : null
  const leadPart = (
    <>
          {/* Majburiyat (nazorat): nima va qaçongaça qilinişi kerak — ish vaqti bo'yiça */}
          {obls.length > 0 && (
            <div className="rounded-lg border border-slate-200 p-4">
              <p className="text-base font-bold tracking-tight text-slate-900 mb-2">Majburiyat</p>
              <div className="flex flex-wrap gap-1.5">{obls.map((o) => <ObligationChip key={o.kind} big o={o} now={now} />)}</div>
            </div>
          )}
          {!l.archived_at && l.stage !== 'lost' && l.stage !== 'won' && <LeadTasks leadId={l.id} onChanged={onChanged} />}
          <LeadCalls leadId={l.id} calls={calls} />

          <fieldset className="min-w-0 rounded-lg border border-slate-200 p-4">
            <legend className="px-1.5 text-base font-bold tracking-tight text-slate-900">Kontakt</legend>
            <div className="grid gap-2">
              <label className="block text-[length:calc(13*var(--px))] font-medium text-slate-600">Telefon
                <PhoneInput value={cnt.phone} onValueChange={(v) => setCnt((c) => ({ ...c, phone: v }))} className={cn(inputCls, 'tabular-nums')} />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-[length:calc(13*var(--px))] font-medium text-slate-600">Instagram username
                  <input value={cnt.instagram} onChange={(e) => setCnt((c) => ({ ...c, instagram: e.target.value }))} placeholder="username" className={inputCls} />
                </label>
                <label className="block text-[length:calc(13*var(--px))] font-medium text-slate-600">Telegram
                  <input value={cnt.telegram} onChange={(e) => setCnt((c) => ({ ...c, telegram: e.target.value }))} placeholder="username" className={inputCls} />
                </label>
              </div>
            </div>
            {cntDirty && (
              <div className="mt-2.5 flex justify-end gap-2">
                <button type="button" onClick={() => setCnt(contactInit)} className={cn(btnGhost, 'h-9 px-3 text-xs')}>Qaytariş</button>
                <button type="button" disabled={saving} onClick={() => void act({ action: 'update', phone: cnt.phone, instagram: cnt.instagram, telegram: cnt.telegram })}
                  className={cn(btnPrimary, 'h-9 px-3 text-xs')}>Kontaktni saqlaş</button>
              </div>
            )}
          </fieldset>

          {/* Bazadagi mijoz: boğlangan bo'lsa — kim (almaştiriş mumkin); bo'lmasa — boğlaş tugmasi (mijoz kartasidagi sotuv tarixi uçun) */}
          <div className="rounded-lg border border-slate-200 p-4 space-y-1 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {l.client_label
                ? <p className="text-emerald-700 min-w-0">Bazadagi mijoz: <b>{l.client_label}</b>{hasFeature('crm_orders') ? `, ${l.client_orders} ta buyurtma` : ''}</p>
                : <p className="text-slate-600">Mijozlar bazasiga boğlanmagan</p>}
              {/* Arxivdagi lid ham boğlanadi — yopilgan sotuv mijoz tarixida körinsin */}
              <button type="button" onClick={onLinkClient} className={cn(btnGhost, 'h-9 px-3 text-xs inline-flex items-center gap-1.5')}>
                <Users className="w-3.5 h-3.5" aria-hidden="true" />{l.client_label ? 'Almaştiriş' : 'Mijozga boğlaş'}
              </button>
            </div>
            {l.order && <p className="text-slate-700">Buyurtma <b className="tabular-nums">{l.order.order_number}</b>{l.order.order_name ? `, ${l.order.order_name}` : ''}: {ORDER_STAGE_FOR_LEAD[l.order.stage] || l.order.stage}</p>}
          </div>

          <div>
            <p className="text-base font-bold tracking-tight text-slate-900 mb-2">Bosqiçni özgartiriş</p>
            <div className="flex flex-wrap gap-1.5">
              {boardColumns().filter((c) => c.id !== columnOfLead(l) || c.id === 'thinking').map((c) => (
                // Qöşimça bosqiç yoki öz asosiy bosqiçiga qaytiş — faqat ustun almaşadi; boşqasi — odatdagi ötkaziş (sabab, sana)
                <button key={c.id} type="button" onClick={() => (c.custom || (c.base === l.stage && c.id !== columnOfLead(l)) ? onColumn(c.id) : onMove(c.base))}
                  className="h-10 px-3.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-2">
                  <span className={cn('w-2 h-2 rounded-full', COLUMN_STYLE[c.base].dot)} aria-hidden="true" />{c.id === columnOfLead(l) ? 'Yangi aloqa sanasi' : c.label}
                </button>
              ))}
              {(l.stage === 'lost' || l.stage === 'won') && !l.archived_at && (
                <button type="button" onClick={() => onArchive(l)}
                  className="h-10 px-3.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-2">
                  <Archive className="w-4 h-4" aria-hidden="true" />Arxivga ötkaziş
                </button>
              )}
              {!l.archived_at && others.length > 0 && (
                <button type="button" onClick={onStartMerge} title="Şu odamning boşqa kartasi bölsa — ikkalasini bittaga keltiriş"
                  className="h-10 px-3.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-2">
                  <Users className="w-4 h-4" aria-hidden="true" />Boşqa lid bilan birlaştiriş
                </button>
              )}
              {l.archived_at && (!l.result || l.stage === 'won') && (
                <button type="button" onClick={() => onArchive(l, true)}
                  className="h-8 px-2.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5">
                  <Archive className="w-3.5 h-3.5" aria-hidden="true" />Arxivdan qaytariş
                </button>
              )}
            </div>
          </div>

          {canAssign && (
            <div>
              <p className="text-base font-bold tracking-tight text-slate-900 mb-2">Mas'ul menejer</p>
              <SelectMenu value={l.assigned_to || ''} onChange={(v) => void act({ action: 'assign', employeeId: v || null })} ariaLabel="Mas'ul menejer" className="h-10 w-full"
                options={[{ value: '', label: 'Biriktirilmagan' }, ...managers.map((m) => ({ value: m.id, label: m.full_name }))]} />
            </div>
          )}

          <fieldset className="min-w-0 rounded-lg border border-slate-200 p-4">
            <legend className="px-1.5 text-base font-bold tracking-tight text-slate-900">Sörov tafsiloti</legend>
            <div className="grid grid-cols-2 gap-2">
              {fields.map((f) => {
                const set = (v: string) => setReq((r) => ({ ...r, [f.key]: v }))
                const v = req[f.key] ?? ''
                return (
                  // Sana — öz qatorida (kalendar tugmasi bilan yarim kenglikka "kk.oo.yyyy" sığmaydi)
                  <div key={f.key} className={cn('block text-[length:calc(13*var(--px))] font-medium text-slate-600', f.type === 'date' && 'col-span-2')}>
                    <span id={`lf-${f.key}`}>{f.label}</span>
                    {f.type === 'date'
                      ? <DateInput value={v} onChange={set} aria-label={f.label} className={cn(inputCls, 'max-w-[13rem]')} />
                      : f.type === 'select'
                        ? <SelectMenu value={v} onChange={set} ariaLabel={f.label} className="mt-1 h-10 w-full"
                            options={[{ value: '', label: '—' }, ...(v && !(f.options || []).includes(v) ? [{ value: v, label: v }] : []), ...(f.options || []).map((o) => ({ value: o, label: o }))]} />
                        : <input value={v} aria-labelledby={`lf-${f.key}`} inputMode={f.type === 'number' || f.type === 'money' ? 'numeric' : undefined}
                            onChange={(e) => set(e.target.value)} className={cn(inputCls, (f.type === 'number' || f.type === 'money') && 'tabular-nums')} />}
                  </div>
                )
              })}
            </div>
            <div className="mt-2.5 flex justify-end">
              <button type="button" disabled={saving || !reqDirty} onClick={() => void act({ action: 'update', request: req })} className={cn(btnPrimary, 'h-9 px-3 text-xs')}>Saqlaş</button>
            </div>
          </fieldset>
    </>
  )
  const historyPart = (
    <>
          <div>
            <p className="text-base font-bold tracking-tight text-slate-900 mb-2">Aloqa tarixi</p>
            <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (note.trim() && await act({ action: 'note', note })) setNote('') }}>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Izoh yozing" aria-label="Izoh" className={cn(inputCls, 'mt-0 h-9')} />
              <button type="submit" disabled={!note.trim() || saving} className={cn(btnPrimary, 'h-9 px-3 text-xs shrink-0')}>Qöşiş</button>
              {/* Rahbar izohi: tarixda alohida rangda, mas'ul operatorga bildirişnoma boradi (admin va call center rahbari) */}
              {canAssign && (
                <button type="button" disabled={!note.trim() || saving} title="Rahbar izohi — tarixda ajratib körsatiladi, mas'ul operatorga bildirişnoma boradi"
                  onClick={async () => { if (note.trim() && await act({ action: 'sup_note', note })) setNote('') }}
                  className="h-9 shrink-0 rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-40">
                  Rahbar izohi
                </button>
              )}
            </form>
            {eventsErr && (
              <p role="alert" className="mt-3 text-sm text-rose-700">
                Aloqa tarixi yuklanmadi.{' '}
                <button type="button" onClick={() => void loadEvents()} className="font-semibold underline underline-offset-2">Qayta uriniş</button>
              </p>
            )}
            {events === null ? (
              <div className="py-6 flex justify-center text-slate-400"><Loader2 className="w-4 h-4 animate-spin" aria-label="Yuklanmoqda" /></div>
            ) : (
              <ol className="mt-3 space-y-2.5 border-l border-slate-200 ml-1">
                {/* Hodisalar va qöng‘iroqlar bitta vaqt çizigida (yangisi tepada); qöng‘iroq ostida — yozuvi */}
                {timeline.map(({ call, e }) => call ? (
                  <li key={`c-${call.id}`} className="relative pl-4 text-sm">
                    <span className="absolute -left-[4.5px] top-1.5 w-2 h-2 rounded-full bg-slate-300" aria-hidden="true" />
                    <CallEntry call={call} />
                  </li>
                ) : !e ? null : e.type === 'note' && e.details?.supervisor ? (
                  <li key={e.id} className="relative pl-4 text-sm">
                    <span className="absolute -left-[4.5px] top-3 w-2 h-2 rounded-full bg-amber-500" aria-hidden="true" />
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
                      <p className="text-xs font-semibold text-amber-900">Rahbar izohi</p>
                      <p className="mt-0.5 text-slate-900 whitespace-pre-wrap break-words">{e.note}</p>
                      <p className="mt-0.5 text-xs text-slate-500 tabular-nums">{stamp(e.created_at)}{e.actor?.full_name ? `, ${e.actor.full_name}` : ''}</p>
                    </div>
                  </li>
                ) : (
                  <li key={e.id} className="relative pl-4 text-sm">
                    <span className="absolute -left-[4.5px] top-1.5 w-2 h-2 rounded-full bg-slate-300" aria-hidden="true" />
                    <p className="text-slate-800">
                      <span className="font-medium">{EVENT_LABEL[e.type] || e.type}</span>
                      {e.type === 'stage' && e.to_stage && <span className="text-slate-600">: {LEAD_STAGE_LABELS[e.to_stage as LeadStage] || e.to_stage}</span>}
                      {e.note && <span className="text-slate-600">. {e.note}</span>}
                    </p>
                    <p className="text-xs text-slate-400 tabular-nums">{stamp(e.created_at)}{e.actor?.full_name ? `, ${e.actor.full_name}` : ''}</p>
                  </li>
                ))}
              </ol>
            )}
          </div>
    </>
  )
  const chat = <LeadChat lead={l} onSent={onChanged} />
  // Telefon: 3 ta katta bölim (egasi, 2026-12-12) — components/crm/MobileLeadSections.tsx
  if (!wide) {
    const lastMsg = l.messages?.length ? l.messages[l.messages.length - 1]?.text : l.first_message
    return (
      <MobileLeadShell title={leadTitle(l)} subtitle={subtitle} onClose={onClose}
        top={contactRow || outcome ? <div className="space-y-3">{contactRow}{outcome}</div> : null}
        sections={[
          { id: 'chat', label: 'Yozişma', icon: MessagesSquare, fill: true, hint: lastMsg ? `«${lastMsg}»` : 'Mijoz bilan suhbat', content: chat },
          { id: 'lead', label: 'Lid', icon: ClipboardList, hint: obls.length ? `Majburiyat: ${obls.length} ta · kontakt, vazifalar, bosqiç` : 'Kontakt, vazifalar, bosqiç, sörov', content: <div className="space-y-4">{leadPart}</div> },
          { id: 'history', label: 'Tarix', icon: History, hint: timeline.length ? `${timeline.length} ta yozuv${calls?.length ? ` · ${calls.length} ta qönğiroq` : ''}` : 'Qönğiroqlar va izohlar', content: <div className="space-y-4">{historyPart}</div> },
        ]} />
    )
  }

  return (
    <DialogShell width="max-w-3xl" onClose={close} closing={closing} title={leadTitle(l)} side={chat} subtitle={subtitle}>
      <div className="grid gap-5 xl:grid-cols-[1fr_1fr]">
        {/* Çap: kontakt, buyurtma, sörov */}
        <div className="space-y-4 min-w-0">
          {contactRow}
          {outcome}
          {leadPart}
        </div>
        {/* Öng: aloqa tarixi (mijoz yozganlari — yondagi Instagram panelida, L22) */}
        <div className="space-y-4 min-w-0">
          {historyPart}
        </div>
      </div>
    </DialogShell>
  )
}

type ClientHit = { id: string; client_code: string | null; first_name: string | null; last_name: string | null; company_name: string | null; phone_primary: string | null; telegram_username: string | null }

/** Qidiruv matni PostgREST or() filtri uçun: vergul, qavs va % tozalanadi */
const cleanQ = (s: string) => s.replace(/[,()%*\\]/g, ' ').trim().slice(0, 60)

/**
 * Lidni bazadagi mijozga boğlaş: ism, ID, telefon yoki Telegram bo'yiça qidiriş; topilmasa — odatdagi "Mijoz qöşiş"
 * oynasi (telefon va Telegram lidan töldirilgan), saqlangan mijozga lid boğlanadi. Sotuv yopilgaç mijoz bazada
 * topilmasa ham şu oyna oçiladi (afterWon) — "Keyinroq" bilan yopsa böladi.
 */
function ClientLinkDialog({ lead, afterWon, onClose, onLinked }: { lead: Lead; afterWon?: boolean; onClose: () => void; onLinked: (label: string) => void }) {
  const digits = (lead.phone || '').replace(/\D/g, '')
  const [q, setQ] = useState(digits ? digits.slice(-9) : lead.telegram || '')
  const [hits, setHits] = useState<ClientHit[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState('')
  const [adding, setAdding] = useState(false)

  useEffect(() => {
    const s = cleanQ(q).replace(/^@/, '')
    if (s.length < 2) { setHits([]); return }
    let alive = true
    const t = setTimeout(async () => {
      const d = s.replace(/\D/g, '')
      // Telefon bazada turli körinişda (+998 90 123 45 67, 901234567 ...) — raqamlar orasida istalgan belgi
      const or = d.length >= 4 && d.length === s.replace(/[\s+\-]/g, '').length
        ? `phone_primary.ilike.%${d.split('').join('%')}%,phone_secondary.ilike.%${d.split('').join('%')}%`
        : ['first_name', 'last_name', 'company_name', 'client_code', 'telegram_username'].map((c) => `${c}.ilike.%${s}%`).join(',')
      const { data, error } = await createClient().from('clients')
        .select('id, client_code, first_name, last_name, company_name, phone_primary, telegram_username').or(or).order('client_code').limit(15)
      if (!alive) return
      if (error) { setErr(error.message); setHits([]) } else { setErr(''); setHits((data || []) as ClientHit[]) }
    }, 250)
    return () => { alive = false; clearTimeout(t) }
  }, [q])

  async function link(c: ClientHit) {
    setBusy(c.id); setErr('')
    const { err: e } = await apiData({ action: 'link_client', id: lead.id, clientId: c.id })
    setBusy(null)
    if (e) { setErr(e); return }
    onLinked(formatClientLabel(c, c.client_code || '—'))
  }

  return (
    <>
      <DialogShell title={afterWon ? 'Sotuv yopildi' : 'Mijozga boğlaş'} width="max-w-lg"
        subtitle={afterWon
          ? 'Bu odam mijozlar bazasida topilmadi. Mijozni tanlang yoki bazaga qöşing — sotuv uning tarixida körinadi.'
          : `${leadTitle(lead)} — qaysi mijoz? Mijoz kartasida şu lid tarixi körinadi.`}
        onClose={onClose}
        footer={(
          <>
            <button type="button" onClick={onClose} className={btnGhost}>{afterWon ? 'Keyinroq' : 'Bekor qiliş'}</button>
            <button type="button" onClick={() => setAdding(true)} className={btnPrimary}><Plus className="w-4 h-4" aria-hidden="true" />Bazaga yangi mijoz</button>
          </>
        )}>
        <label className="block text-sm font-medium text-slate-800">Qidiriş
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ism, ID, telefon yoki Telegram" className={inputCls} />
        </label>
        {err && <p role="alert" className="mt-2 text-sm text-rose-700">{err}</p>}
        <ul className="mt-3 space-y-1.5 min-h-[3rem]">
          {hits === null ? null : hits.length === 0
            ? <li className="text-sm text-slate-500">{cleanQ(q).length < 2 ? 'Kamida 2 ta belgi yozing.' : 'Topilmadi. Mijoz bazada yöq bo‘lsa — “Bazaga yangi mijoz”.'}</li>
            : hits.map((c) => (
              <li key={c.id}>
                <button type="button" disabled={busy !== null} onClick={() => void link(c)}
                  className="w-full min-h-11 px-3 py-2 rounded-lg border border-slate-200 text-left hover:bg-slate-50 disabled:opacity-50 flex items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-slate-900">{c.company_name || [c.first_name, c.last_name].filter(Boolean).join(' ') || '—'}</span>
                    <span className="block truncate text-xs text-slate-500 tabular-nums">{[c.client_code, c.phone_primary && c.phone_primary !== '—' ? c.phone_primary : null, c.telegram_username ? `@${c.telegram_username.replace(/^@/, '')}` : null].filter(Boolean).join(' · ') || '—'}</span>
                  </span>
                  {busy === c.id ? <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" /> : <span className="shrink-0 text-xs font-semibold text-slate-700">Boğlaş</span>}
                </button>
              </li>
            ))}
        </ul>
      </DialogShell>
      {adding && (
        <AddClientModal isOpen onClose={() => setAdding(false)} onSuccess={() => {}}
          initial={{ phone: lead.phone, telegram: lead.telegram }}
          onCreated={(c) => { setAdding(false); void link(c as unknown as ClientHit) }} />
      )}
    </>
  )
}

function AddLeadDialog({ line, onClose, onDone }: { line: 'main' | 'uv'; onClose: () => void; onDone: (id: string, existing: boolean) => void }) {
  const [phone, setPhone] = useState('')
  const [telegram, setTelegram] = useState('')
  const [instagram, setInstagram] = useState('')
  const [message, setMessage] = useState('')
  const sourceList = leadForm().sources
  const [source, setSource] = useState(sourceList[0] || 'Qölda')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function save() {
    setErr(''); setBusy(true)
    try {
      const r = await fetch('/api/leads', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create', phone, telegram, instagram, message, source, line }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) { setErr(j?.error || `Xato (${r.status})`); return }
      onDone(String(j.id), j.existing === true)
    } catch (e: any) {
      setErr(e?.message || 'Tarmoq xatosi')
    } finally {
      setBusy(false)
    }
  }
  return (
    <DialogShell title="Lid qöşiş" subtitle="Telefon, Telegram yoki Instagram'dan kamida bittasi" onClose={onClose}
      footer={(
        <>
          <button type="button" onClick={onClose} className={btnGhost}>Bekor qiliş</button>
          <button type="button" disabled={busy} onClick={() => void save()} className={btnPrimary}>{busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}Qöşiş</button>
        </>
      )}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <label className="block text-sm font-medium text-slate-800">Telefon<PhoneInput autoFocus value={phone} onValueChange={setPhone} className={cn(inputCls, 'tabular-nums')} /></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm font-medium text-slate-800">Telegram<input value={telegram} onChange={(e) => setTelegram(e.target.value)} placeholder="@username" className={inputCls} /></label>
          <label className="block text-sm font-medium text-slate-800">Instagram<input value={instagram} onChange={(e) => setInstagram(e.target.value)} placeholder="username" className={inputCls} /></label>
        </div>
        <div>
          <span className="block text-sm font-medium text-slate-800">Qayerdan keldi</span>
          <SelectMenu value={source} onChange={setSource} ariaLabel="Manba" className="mt-1 h-10 w-full"
            options={sourceList.map((s) => ({ value: s, label: s }))} />
        </div>
        <label className="block text-sm font-medium text-slate-800">Mijoz nima dedi<textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={2} className={cn(inputCls, 'h-auto py-2')} /></label>
        {err && <p role="alert" className="text-sm font-medium text-rose-600">{err}</p>}
        <button type="submit" className="hidden" />
      </form>
    </DialogShell>
  )
}
