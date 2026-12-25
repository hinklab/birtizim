'use client'

import { pinPrinting } from '@/lib/orders/printPin'
import { usePersistentState } from '@/lib/hooks/usePersistentState'
import { alertDialog, confirmDialog } from '@/components/ui/app-dialog'
import { BoardMenu, type BoardMenuItem } from '@/components/mes/BoardMenu'
import { BoardFilterMenu } from '@/components/mes/BoardFilterMenu'
import { BOARD_FILTER_IDS, EMPTY_BOARD_FILTER, activeFilter, isBoardFilterValue, matchesBoardFilter, normalizeEnabledFilters, normalizePrinterUsers, type BoardFilterId, type BoardFilterValue } from '@/lib/mes/boardFilters'
import { hasFeature } from '@/lib/company/features'
import { useCompanyConfig } from '@/lib/company/context'
import { addColumn, addGroup, hideColumn, moveColumn, moveColumnTo, moveGroup, normalizeBoardLayout, placementOf, placementValue, removeCustomColumn, removeGroup, renameColumn, renameGroup, resolveBoard, simpleBoardLayout, MAX_CUSTOM_COLUMNS, MAX_GROUPS, type BoardLayout } from '@/lib/mes/boardLayout'
import { ArrowLeft as IconMoveLeft, ArrowRight as IconMoveRight, EyeOff as IconHide, FolderInput as IconMoveTo, Pencil as IconRename, Plus as IconAdd, RotateCcw as IconReset, Trash2 as IconRemove } from 'lucide-react'
import { showUndoToast } from '@/components/ui/undo-toast'
import { OrdersTabSwitcher } from '@/components/layout/tab-switcher'
import { fileDownloadUrl } from '@/lib/storage/uploadClient'
import { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback, useDeferredValue, startTransition, Suspense, memo, createContext, useContext } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createPortal } from 'react-dom'
import { useDashboardUser } from '@/components/layout/dashboard-shell'
import { DeliveryPicker, type DeliveryChoice } from '@/components/orders/DeliveryPicker'
import { attachStageScroll, syncStageScroll } from '@/components/orders/stageScroll'
import { CorelWarningBanner, type CorelWarnTone } from '@/components/orders/CorelWarningBanner'
import { fadeOutCard, playBoardFlip, snapshotBoard, type BoardSnapshot } from '@/components/orders/boardFlip'
import { OrdersTicker } from '@/components/orders/OrdersTicker'
import { formatPoints, specFactor, trackPoints, type KpiRate } from '@/lib/kpi/points'
import { claimForDesign } from '@/lib/orders/designerClaim'
import { isStaleData } from '@/lib/perf/freshness'
import { useInitialBoard, isReplayedBoard, rememberStageMove, forgetStageMove, applyPendingMoves } from '@/components/orders/initial-board-context'
import { hasExternalCover, EXTERNAL_COVER_NOTE } from '@/lib/orders/externalCover'
import { blockedByCorel, boardOrdersQuery, innerPreviewsFromOrders, issueNoteText, previewsFromOrders } from '@/lib/orders/boardQuery'
import { backfillInnerPreview } from '@/lib/storage/uploadClient'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import {
  Plus, Loader2, AlertCircle, Clock, X, Search, CreditCard, PenLine,
  MoreVertical, ArrowRight, MessageSquare, User,
  Package, Palette, CheckCircle, CheckCircle2, Printer, Scissors, PackageCheck, Truck,
  ChevronLeft, ChevronRight, Filter, Send, Tag, Edit3, Save, DollarSign,
  AlertTriangle, Link2Off, Check, Circle, Archive, RefreshCw, Sparkles, Coins,
  BookOpen, ChevronDown, ChevronUp, FolderOpen, Download, RotateCcw, ClipboardList, Star, SlidersHorizontal
} from 'lucide-react'
// Oynalar va Arxiv faqat oçilganda kerak — Kanbanning birinçi yuklanişidan çiqarildi (alohida bölak, keyinroq yuklanadi).
// Taxta çizilib bölgaç ular brauzer böş paytida oldindan yuklab qöyiladi (preloadBoardChunks) — oçiş baribir tez.
const loadOrderBooksModal = () => import('@/components/orders/OrderBooksModal')
const loadOrderFilesModal = () => import('@/components/orders/OrderFilesModal')
const loadDefectModal = () => import('@/components/orders/DefectModal')
const loadWorkersModal = () => import('@/components/orders/WorkersModal')
const loadIssueModal = () => import('@/components/orders/IssueModal')
const loadArchiveView = () => import('@/components/archive/ArchiveView')
const OrderBooksModal = dynamic(() => loadOrderBooksModal().then((m) => m.OrderBooksModal), { ssr: false })
const OrderFilesModal = dynamic(() => loadOrderFilesModal().then((m) => m.OrderFilesModal), { ssr: false })
const DefectModal = dynamic(() => loadDefectModal().then((m) => m.DefectModal), { ssr: false })
const WorkersModal = dynamic(() => loadWorkersModal().then((m) => m.WorkersModal), { ssr: false })
const IssueModal = dynamic(() => loadIssueModal().then((m) => m.IssueModal), { ssr: false })
function preloadBoardChunks() {
  for (const load of [loadWorkersModal, loadIssueModal, loadOrderFilesModal, loadOrderBooksModal, loadDefectModal, loadArchiveView]) {
    load().catch(() => { /* tarmoq xatosi — oçilganda qayta urinadi */ })
  }
}
import {
  POSTPRESS_LABELS,
  POSTPRESS_OPS,
  PRINT_TRACKS,
  PRINT_TRACK_LABELS,
  STAGE_LABELS,
  boardPostpress,
  expectedPostpress,
  nextStageFor,
  isSimpleFlow,
  pendingPostpress,
  postpressReady,
  pendingPrintTracks,
  segmentOf,
  isUvOrder,
  type PostpressOp,
} from '@/lib/orders/workflow'
import { adminMovePlan, parseAdminColumn } from '@/lib/orders/adminMove'
import { BEGOVKA_OFFSET_MM, begovkaMm, bookPages, optionLabel, parseSpec, specChips, spineFromSpec } from '@/lib/orders/bookSpec'
const ArchiveViewRaw = dynamic(() => loadArchiveView().then((m) => m.ArchiveView), { ssr: false })
// Arxiv ro'yxati Kanbandagi o'zgarishlarda (karta surildi, ball, ticker) behuda qayta chizilmasin
const ArchiveView = memo(ArchiveViewRaw)

/** Printer filtri serverdagi profil qiymati bilan shu sahifa yuklanishida bir marta moslandi (bo'limlar orasida qayta emas) */
let printersSynced = false

import {
  DndContext,
  DragEndEvent,
  DragOverEvent,
  DragOverlay,
  DragStartEvent,
  MouseSensor,
  type MouseSensorOptions,
  TouchSensor,
  useSensor,
  useSensors,
  useDroppable,
  pointerWithin,
  closestCorners,
  CollisionDetection,
  useDndContext,
} from '@dnd-kit/core'
import { AnimatePresence, m } from 'motion/react'
import { useWhyRender } from '@/lib/perf/why'
import { MotionProvider } from '@/components/motion/MotionProvider'
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'

// Kartani faqat sichqonchaning CHAP tugmasi ushlaydi. dnd-kit o'zi faqat o'ng tugmani rad etadi — o'rta tugma
// (g'ildirak bosib avto-aylantirish) ham kartani ko'tarib, aylantirish bilan birga boshqa joyga olib ketardi
class LeftMouseSensor extends MouseSensor {
  static activators: typeof MouseSensor.activators = [{
    eventName: 'onMouseDown',
    handler: ({ nativeEvent: event }: React.MouseEvent, { onActivation }: MouseSensorOptions) => {
      if (event.button !== 0) return false
      onActivation?.({ event })
      return true
    },
  }]
}
import { CSS } from '@dnd-kit/utilities'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'
import type { Order, Client, Employee, PaymentMethod, OrderStage } from '@/lib/types'
import { formatOrderLabel, formatOrderLabelText, formatClientLabel, cleanOrderDescription, formatClientOptionLabel } from '@/lib/orders/displayNumber'
import { Modal } from '@/components/ui/modal'
import { formatCurrency, formatDate } from '@/lib/utils/format'
import {
  getOrderUrgency,
  estimateOrderRequiredDays,
  loadPrinterCounts,
  getCachedPrinterCounts,
  type OrderUrgency,
  type PrinterCounts,
} from '@/lib/utils/capacity'

// "Dizayn TB" (design) ustuni yo'q — dizayn ishi Dizayn TY'da qilinadi
const STAGE_ORDER: OrderStage[] = ['reception', 'design_ready', 'print', 'cutting', 'ready']

// Rolga qarab ko'rinadigan bosqichlar (ustunlar):
//  • admin, menejer (va sotuvchi) — hammasi
//  • dizayner — PDF buyurtma va Dizayn TY (+ Bosma)
//  • bosmachi va bosmadan keyingi ishchilar — PDF buyurtma va Dizayn TY dan TASHQARI hammasi
const DESIGN_STAGES: OrderStage[] = ['reception', 'design', 'design_ready']
/** Seh xodimlari: kartani sudramaydi, ishni faqat "Bajarildi" bilan yopadi */
const SHOP_FLOOR_ROLES = ['printer', 'worker']

/** Bosma bosqiçi filtri: Riso / Epson */
type PrinterKey = 'riso' | 'epson'
/** Buyurtma kitoblarining printerlari (texnik körsatkiç: riso_9150 / epson_5390); belgilanmagan bölsa — böş */
function printersOf(order: { order_items?: { spec?: unknown }[] | null }): PrinterKey[] {
  const out = new Set<PrinterKey>()
  for (const it of order.order_items || []) {
    const p = String((it.spec as { printer?: unknown } | null)?.printer || '')
    if (p.startsWith('riso')) out.add('riso')
    else if (p.startsWith('epson')) out.add('epson')
  }
  return Array.from(out)
}
/**
 * "Kim ishladi?" oynasi — har bir ishda (bosma va bosmadan keyingi) "Bajarildi" bosilganda ochiladi:
 *  • har kim nechta nusxa chiqarganini yozadi, ball shu sonlar bo'yicha bo'linadi;
 *  • Laminatsiya — ko'pi bilan 2 kishi, ish teng bo'linadi.
 * Ro'yxat — shu ishga biriktirilgan xodimlar (Sozlamalar → KPI), bo'lmasa hamma seh xodimlari.
 */
const TEAM_MAX: Record<string, number | undefined> = { laminatsiya: 2 }

const ROLE_COLUMNS: Record<string, OrderStage[]> = {
  admin: STAGE_ORDER,
  manager: STAGE_ORDER,
  sales: STAGE_ORDER,
  // Dizayner: dizayn bosqichlari + Bosma (Bosma PDF va Bosma Muqova) — o'z ishi bosmada qanday ketayotganini ko'radi
  designer: [...DESIGN_STAGES, 'print'],
  printer: STAGE_ORDER.filter(s => !DESIGN_STAGES.includes(s)),
  worker: STAGE_ORDER.filter(s => !DESIGN_STAGES.includes(s)),
  // UV xodim (2026-12-07): faqat UV buyurtmalari — PDF buyurtma | Dizayn | UV | Tayyor
  uv: [...DESIGN_STAGES, 'print', 'ready'],
}

const STAGE_COLUMNS: Record<OrderStage, { title: string; color: string; header: string }> = {
  reception:    { title: 'PDF buyurtma', color: 'bg-sky-50/45',     header: 'text-sky-700' },
  design:       { title: 'Dizayn TB',    color: 'bg-purple-50/45',  header: 'text-purple-700' },
  design_ready: { title: 'Dizayn TY',    color: 'bg-violet-50/45',  header: 'text-violet-700' },
  print:        { title: 'Bosma',        color: 'bg-orange-50/45',  header: 'text-orange-700' },
  cutting:      { title: 'Bosmadan keyingi jarayon', color: 'bg-indigo-50/45', header: 'text-indigo-700' },
  ready:        { title: 'Tayyor',       color: 'bg-green-50/45',   header: 'text-green-700' },
  delivered:    { title: 'Arxiv',        color: 'bg-teal-50/45',    header: 'text-teal-700' },
  cancelled:    { title: 'Bekor qilingan', color: 'bg-red-50/45',   header: 'text-red-700' },
}

/** Taxta so'zlari: kitob qo'shimchasi (mes_books) bo'lsa — kitob/nusxa, bo'lmasa — buyurtma/dona. Chizish paytida chaqiriladi */
const itemWord = () => (hasFeature('mes_books') ? 'kitob' : 'buyurtma')
const copyWord = () => (hasFeature('mes_books') ? 'nusxa' : 'dona')

/** Corel fayli yo'qligi ogohlantirishi — sudralgan bosqich ustuni rangida */
const CORREL_WARN_TONE: Partial<Record<OrderStage, CorelWarnTone>> = {
  print:     { heading: 'Bosmaga ötkazib bölmaydi',
    text: "bosmaga faqat muqovasi CorelDRAW (.cdr) faylida tayyor buyurtma beriladi. Dizayner muqovani .cdr qilib yuklamagan — dizayn kartasida yuklasin, söng Bosmaga sudrang.",
    box: 'border-amber-300 bg-amber-50 shadow-amber-900/15', icon: 'text-amber-600', title: 'text-amber-900', body: 'text-amber-800', accent: 'bg-amber-400', halo: 'bg-amber-400' },
  cutting:   { heading: 'Bosmadan keyingi jarayonga ötkazib bölmaydi',
    text: "tikiş, laminatsiya, termokley va qirqiş — faqat bosilgan kitob uçun. Bu buyurtma hali bosilmagan: avval dizayner .cdr muqova yuklaydi, keyin u Bosmadan ötadi.",
    box: 'border-indigo-300 bg-indigo-50 shadow-indigo-900/15', icon: 'text-indigo-600', title: 'text-indigo-900', body: 'text-indigo-800', accent: 'bg-indigo-400', halo: 'bg-indigo-400' },
  ready:     { heading: 'Tayyorga ötkazib bölmaydi',
    text: "Tayyor bölimiga bosilgan va işlovdan ötgan kitob tuşadi. Bu buyurtma hali dizayn bosqiçida: .cdr muqova yöq, bosma va keyingi jarayonlar qilinmagan.",
    box: 'border-green-300 bg-green-50 shadow-green-900/15', icon: 'text-green-600', title: 'text-green-900', body: 'text-green-800', accent: 'bg-green-400', halo: 'bg-green-400' },
  delivered: { heading: 'Arxivga ötkazib bölmaydi',
    text: "Arxivga faqat tayyor bölib, mijozga topşirilgan buyurtma tuşadi. Bu buyurtma hali dizayn bosqiçida — .cdr muqova yuklanmagan va bosilmagan.",
    box: 'border-teal-300 bg-teal-50 shadow-teal-900/15', icon: 'text-teal-600', title: 'text-teal-900', body: 'text-teal-800', accent: 'bg-teal-400', halo: 'bg-teal-400' },
}

// ── Kanban v2: ustunlar guruhlari ────────────────────────────────────────────
// "multi" ustunlarda bitta buyurtma bir nechta ustunda turishi mumkin (parallel ishlar);
// ular ichida holat tugma bilan o'zgaradi, sudrab o'tkazilmaydi.
type BoardColumn = {
  key: string
  stage: OrderStage
  title: string
  color: string
  header: string
  multi?: boolean
  /** Shu ustundagi ishni bajarildi deb belgilash (Bosma PDF/Muqova, Tikish...) */
  track?: string
  /** Admin qo'shgan erkin ustun: qoidasi yo'q, buyurtma sudrab qo'yiladi (orders.board_column). `stage` — faqat to'ldirgich */
  custom?: boolean
  match: (o: OrderWithRelations) => boolean
}
/** Dasta ochilishi/yopilishi: sekinlashib to'xtaydi, sakramaydi (balandlik 'auto' gacha — bitta marta, sudrash yo'q paytda) */
const STACK_OPEN_T = { type: 'tween', duration: 0.34, ease: [0.22, 1, 0.36, 1] } as const
const STACK_CLOSE_T = { type: 'tween', duration: 0.24, ease: [0.4, 0, 0.2, 1] } as const
/** Ochilgan dasta: sichqoncha chiqib ketgach shuncha ms dan keyin o'zi yig'iladi (egasi, 2026-11-28) */
const STACK_AUTOCLOSE_MS = 5000

type BoardGroup = {
  title: string
  columns: BoardColumn[]
  /** Faqat taxtada qattiq muqovali buyurtma bo'lganda ko'rinadi (bo'lmasa — yashirin) */
  onlyWithHardCover?: boolean
  /** UV taxtasida körinadi (asosiy taxtada yöq) */
  uvOnly?: boolean
  /** UV taxtasida yaşirin (asosiy yönaliş bosma va seh ustunlari) */
  mainOnly?: boolean
}

/** Bosmadan keyingi ish ustuni (Tashqi seh ham shu qoidada — o'z bo'limida turadi) */
function postpressColumn(op: PostpressOp, look?: Partial<Pick<BoardColumn, 'title' | 'color' | 'header'>>): BoardColumn {
  return {
    key: `post-${op}`,
    stage: 'cutting',
    title: look?.title ?? POSTPRESS_LABELS[op],
    color: look?.color ?? 'bg-indigo-50/45',
    header: look?.header ?? 'text-indigo-700',
    multi: true,
    track: op,
    match: o => {
      // Ish o'z navbati kelganda ko'rinadi: oldingi ishlari (bosma va bosmadan keyingi) tugagan bo'lishi kerak.
      // Muqova va ichki blok alohida yo'ldan yuradi — biri ikkinchisini kutmaydi (Termokley/Prujinagacha).
      if ((o.stage !== 'print' && o.stage !== 'cutting') || isUvOrder(o)) return false
      const pending = pendingPostpress(o)
      if (o.stage === 'cutting' && pending.length === 0) return op === 'qadoqlash'
      return pending.includes(op) && postpressReady(o, op)
    },
  }
}

const BOARD_GROUPS: BoardGroup[] = [
  {
    title: 'Buyurtma va dizayn',
    columns: [
      { key: 'reception', stage: 'reception', ...STAGE_COLUMNS.reception, match: o => o.stage === 'reception' },
      // Dizayn — buyurtmani qabul qilishga yaqin, shuning uchun shu guruhda (bosmada emas)
      // Eski 'design' (Dizayn TB) bosqichida qolgan buyurtma ham shu yerda
      { key: 'design_ready', stage: 'design_ready', ...STAGE_COLUMNS.design_ready, match: o => o.stage === 'design_ready' || (o.stage || 'design') === 'design' },
    ],
  },
  {
    title: 'Bosma jarayoni',
    mainOnly: true,
    columns: [
      ...PRINT_TRACKS.map((t): BoardColumn => ({
        key: `print-${t}`,
        stage: 'print',
        title: PRINT_TRACK_LABELS[t],
        color: 'bg-orange-50/45',
        header: 'text-orange-700',
        multi: true,
        track: t,
        match: o => {
          if (o.stage !== 'print' || isUvOrder(o)) return false
          const pending = pendingPrintTracks(o)
          // hammasi bajarilgan, lekin hali o'tmagan — birinchi ustunda ko'rsatamiz
          return pending.includes(t) || (pending.length === 0 && t === 'pechat')
        },
      })),
    ],
  },
  {
    // UV pechat (2026-12-07): dizayndan keyin UV xodim bosadi — "Peçat qilindi" bilan Tayyorga
    title: 'UV pechat',
    uvOnly: true,
    columns: [{ key: 'uv', stage: 'print', title: 'UV', color: 'bg-fuchsia-50/45', header: 'text-fuchsia-700', match: o => isUvOrder(o) && o.stage === 'print' }],
  },
  {
    title: 'Bosmadan keyingi jarayon',
    mainOnly: true,
    columns: POSTPRESS_OPS.filter((op) => op !== 'tashqi').map((op) => postpressColumn(op)),
  },
  {
    // Qattiq muqova tashqi sehda yig'iladi: laminatsiyadan keyin shu yerda kutadi, "Qaytdi"dan so'ng — Qadoqlash.
    // Taxtada qattiq muqovali buyurtma bo'lmasa — bo'lim ko'rinmaydi
    title: 'Tashqi seh',
    onlyWithHardCover: true,
    mainOnly: true,
    columns: [postpressColumn('tashqi', { title: 'Qattiq muqova', color: 'bg-stone-50/45', header: 'text-stone-700' })],
  },
  {
    // Boshqa bosqichlar kabi o'z guruhi (sarlavha + ramka) — yolg'iz kalta ustun bo'lib qolmasin
    title: 'Buyurtma tayyor',
    columns: [{ key: 'ready', stage: 'ready', ...STAGE_COLUMNS.ready, match: o => o.stage === 'ready' }],
  },
]
/**
 * Bosma soyasi: buyurtmaning bir qismi (masalan ichki blok) bosilib keyingi bosqichga o'tgan, ikkinchisi (muqova)
 * hali bosilmoqda. Bosilgan qism ustunida kartaning xira soyasi o'z joyida qoladi — yonma-yon turgan
 * Bosma PDF / Bosma Muqova juftlari va ulardan pastdagi kartalar joyidan siljimaydi.
 * Ikkinchi qism ham bosilgach (buyurtma bosmadan chiqqach) soya yo'qoladi.
 */
const STAGE_SEQ: OrderStage[] = ['reception', 'design', 'design_ready', 'print', 'cutting', 'ready', 'delivered']

/**
 * Köçiriş xavfli bölsa — tasdiq sörash matni, aks holda null.
 * Xavfli: bosqiç(lar) ötkazib yuboriladi yoki Tayyor/Arxivga bajarilmagan iş bilan ötadi
 * (tizim ularni "bajarildi" deb belgilaydi — xodimlarga ball yozilmay qoladi; 2026-11-25 dagi ORD-041 holati).
 */
function riskyMoveMessage(order: OrderWithRelations, fromStage: OrderStage, toStage: OrderStage): string | null {
  // Bosma qismlari va bosmadan keyingi işlar — kitob buyurtmalari qöşimçasiniki; boşqa kompaniyada ogohlantiriş yöq
  if (!hasFeature('mes_books')) return null
  const fi = STAGE_SEQ.indexOf(fromStage)
  const ti = STAGE_SEQ.indexOf(toStage)
  if (fi < 0 || ti <= fi) return null // orqaga, bekor qiliş — alohida
  const before = { ...order, stage: fromStage } as OrderWithRelations
  const natural = nextStageFor(before)
  const lines: string[] = []
  if (natural && toStage !== natural) {
    const skipped = STAGE_SEQ.slice(fi + 1, ti).filter((st) => st !== 'design' && (st !== 'cutting' || expectedPostpress(before).length > 0))
    if (skipped.length) lines.push(`Ötkazib yuboriladigan bosqiç: ${skipped.map((st) => STAGE_LABELS[st]).join(', ')}.`)
  }
  if (toStage === 'ready' || toStage === 'delivered') {
    const doneP = new Set(before.postpress_done || [])
    const pending = [
      ...pendingPrintTracks(before).map((t) => PRINT_TRACK_LABELS[t]),
      ...expectedPostpress(before).filter((op) => !doneP.has(op)).map((op) => POSTPRESS_LABELS[op]),
    ]
    if (pending.length) lines.push(`Bajarilmagan işlar: ${pending.join(', ')}. Ular "bajarildi" deb belgilanadi, lekin heç kimga ball yozilmaydi.`)
  }
  return lines.length ? lines.join(' ') : null
}

function isPrintShadow(c: BoardColumn, o: OrderWithRelations): boolean {
  if (c.stage !== 'print' || !c.track || o.stage !== 'print') return false
  return (o.tracks_done || []).includes(c.track) && pendingPrintTracks(o as any).length > 0
}
const ALL_BOARD_COLUMNS = BOARD_GROUPS.flatMap(g => g.columns)
/**
 * Ustun qaysi taxtada va qachon ko'rinadi — koddagi o'z bo'limining qoidasi. Admin ustunni boshqa bo'limga
 * ko'chirsa ham (lib/mes/boardLayout.ts) qoida ustun bilan birga yuradi.
 */
const COLUMN_FLAGS = new Map(BOARD_GROUPS.flatMap(g => g.columns.map(c =>
  [c.key, { uvOnly: g.uvOnly, mainOnly: g.mainOnly, onlyWithHardCover: g.onlyWithHardCover }] as const)))
/** Erkin ustun (admin qo'shgan): buyurtmalar unga qo'lda qo'yiladi — `match` ishlatilmaydi (placementOf) */
const makeCustomColumn = (id: string, title: string): BoardColumn => ({
  key: id, stage: 'reception', title, color: 'bg-slate-50/45', header: 'text-slate-700', custom: true, match: () => false,
})
/** Buyurtmaning erkin ustundagi joyi (orders.board_column) — turda hali yo'q maydon */
const boardColumnOf = (o: OrderWithRelations) => (o as { board_column?: string | null }).board_column ?? null
/** Ustunning koddagi (standart) bo'limi kaliti — yashirilgan ustun shu bo'limga qaytariladi */
const COLUMN_HOME = new Map(BOARD_GROUPS.flatMap((g, i) => g.columns.map(c => [c.key, `g${i}`] as const)))
/**
 * Kartalar joylaşuvining "imzosi": har buyurtma qaysi ustun(lar)da, qaysi mijoz guruhida va qaysi tartibda turadi.
 * Imzo özgarmasa — kartalar joyidan qimirlamagan, FLIP animatsiyasi uçun ölçaş şart emas.
 */
function boardLayoutSignature(list: OrderWithRelations[]): string {
  const parts: string[] = []
  for (const o of list) {
    let cols = ''
    for (const c of ALL_BOARD_COLUMNS) if (c.match(o) || isPrintShadow(c, o)) cols += c.key + ','
    parts.push(`${o.id}|${cols}|${(o as any).client_id ?? ''}|${o.order_number ?? ''}|${o.status ?? ''}`)
  }
  return parts.sort().join(';')
}
// Sudrash sozlamalari — doimiy (useSensor ularni solishtiradi; yangi obyekt = hamma karta qayta chiziladi)
// Sichqonça — 8px surilganda sudraladi; planşet/telefon — barmoq 200ms bosib turilsa (oddiy surişda taxta aylanadi)
const MOUSE_SENSOR = { activationConstraint: { distance: 8 } }
const TOUCH_SENSOR = { activationConstraint: { delay: 200, tolerance: 6 } }
const COLUMN_BY_KEY = new Map(ALL_BOARD_COLUMNS.map(c => [c.key, c]))
const MULTI_STAGES = new Set<OrderStage>(['print', 'cutting'])
/** Shundan köp buyurtmali taxtada boşqa xodimning özgarişi FLIP animatsiyasisiz (ölçaş og'ir) */
const FLIP_REMOTE_MAX_ORDERS = 40
/** Ko'p ustunli bosqichda kartaning sortable id'si: "<orderId>::<ustun>" */
/**
 * Kartaga chap tugma bilan bosilganda nima ochiladi — xodim roli bo'yicha.
 * Yangi xodim paneli qo'shilsa, shu yerga bitta qator yoziladi. Ro'yxatda yo'q rollar — texnik karta.
 */
const CARD_CLICK_ACTION: Record<string, 'edit' | 'tech-card'> = {
  manager: 'edit', // menejer: buyurtma ma'lumotlarini tahrirlash oynasi (tahrirlash faqat admin va menejerga)
  // admin, designer, printer, ... → texnik karta
}

const MULTI_ID_SEP = '::'
/** "<orderId>::<ustun>" → orderId (bo'lingan karta ham butun buyurtma sifatida sudraladi) */
const orderIdOf = (id: string) => id.split(MULTI_ID_SEP)[0]

/** KPI ball stavkalari — faqat admin uchun yuklanadi (boshqalarda null: kartada ball ko'rinmaydi) */
const KpiRatesContext = createContext<Map<string, KpiRate> | null>(null)
/** Dizayn bosqichida tahrirlangan, dizayner hali "Kördim" demagan buyurtmalar */
const EditAlertsContext = createContext<Set<string>>(new Set())
/** Dizayn chati (2026-12-02): buyurtma → menga o'qilmagan xabarlar soni va oxirgi variant holati */
type DesignChatInfo = { unread: number; lastVersion: number | null; review: string | null }
const DesignChatContext = createContext<Record<string, DesignChatInfo>>({})

/**
 * Karta necha ball: bo'lingan ustunda (Bosma PDF, Tikiş ...) — shu ishning o'zi; oddiy ustunda — buyurtmaning
 * barcha ishlari (bosma + bosmadan keyingi) jami. Ball — ishni bajarganlar orasida bo'linadigan to'liq ball.
 */
function cardKpi(
  order: { quantity?: number | null; tracks_expected?: string[] | null; postpress_expected?: string[] | null; order_items?: { spec?: unknown; quantity?: number | null }[] | null; cover_imgs?: unknown[] | null },
  columnTrack: string | null | undefined,
  rates: Map<string, KpiRate>
): { total: number; parts: [string, number][] } | null {
  const item = order.order_items?.[0]
  const rawSpec = (item?.spec || {}) as { pages?: number | null }
  const pages = bookPages(parseSpec(rawSpec as any)) || Number(rawSpec.pages) || null
  const qty = Number(order.quantity) || Number(item?.quantity) || null
  const tracks = columnTrack
    ? [columnTrack]
    : [...(order.tracks_expected?.length ? order.tracks_expected : ['pechat', 'muqova']), ...(order.postpress_expected || [])]
  const parts: [string, number][] = []
  for (const t of tracks) {
    // Muqova tashqarida chiqadi — Bosma Muqova uchun ball yo'q
    if (t === 'muqova' && hasExternalCover(order)) continue
    const p = trackPoints(rates, t, qty, pages)
    // Qattiq muqova B5/A4 — Bosma PDF ×1,5
    if (p != null) parts.push([t, Math.round(p * specFactor(t, rawSpec as { coverType?: string | null; format?: string | null }) * 100) / 100])
  }
  if (!parts.length) return null
  return { total: Math.round(parts.reduce((s, [, p]) => s + p, 0) * 10) / 10, parts }
}
const kpiTrackLabel = (t: string) => (PRINT_TRACK_LABELS as Record<string, string>)[t] || (POSTPRESS_LABELS as Record<string, string>)[t] || t
/** Soya (tushadigan joy ko'rinishi) id si: '<orderId>::<ustun>::ghost' → ustun kaliti; aks holda null */
/**
 * Ustundagi tartib: buyurtma raqami bo'yicha — ORD-001 eng tepada, keyingilari raqami o'sib boradi (har bir ustunda).
 * Raqami bir xil bo'lsa (bo'lmasligi kerak) — oldin yaratilgani tepada.
 */
const orderNo = (n?: string | null) => {
  const m = String(n || '').match(/(\d+)\s*$/)
  return m ? Number(m[1]) : Number.POSITIVE_INFINITY
}
function byOrderNumber(a: { order_number?: string | null; created_at?: string | null }, b: typeof a) {
  const na = orderNo(a.order_number), nb = orderNo(b.order_number)
  if (na !== nb) return na < nb ? -1 : 1
  return String(a.created_at || '').localeCompare(String(b.created_at || ''))
}
/** Muddat böyiça: eng yaqin muddat yuqorida (sana, keyin soat); muddatsiz — pastda; teng bölsa — raqam tartibi */
function byDeadline(a: { deadline?: string | null; deadline_time?: string | null; order_number?: string | null; created_at?: string | null }, b: typeof a) {
  const ka = a.deadline ? `${String(a.deadline).slice(0, 10)} ${String(a.deadline_time || '23:59').slice(0, 5)}` : null
  const kb = b.deadline ? `${String(b.deadline).slice(0, 10)} ${String(b.deadline_time || '23:59').slice(0, 5)}` : null
  if (ka !== kb) {
    if (!ka) return 1
    if (!kb) return -1
    return ka < kb ? -1 : 1
  }
  return byOrderNumber(a, b)
}
type BoardSort = 'deadline' | 'number'
const ghostColumnOf = (id: string) => (id.endsWith(`${MULTI_ID_SEP}ghost`) || id.endsWith(`${MULTI_ID_SEP}shadow`) ? id.split(MULTI_ID_SEP)[1] : null)
/**
 * Admin köçirişi uçun: sudrash nişoni (ustun, soya, "<orderId>::<ustun>" karta yoki oddiy ustundagi karta) → ustun kaliti.
 * Arxiv / bekor qiliş va noma'lum nişon — null (oddiy bosqiç bo'yiça yöl ishlaydi)
 */
function adminColumnOf(id: string, list: { id: string; stage?: string | null }[]): string | null {
  if (COLUMN_BY_KEY.has(id)) return id
  const ghost = ghostColumnOf(id)
  if (ghost) return COLUMN_BY_KEY.has(ghost) ? ghost : null
  if (id.includes(MULTI_ID_SEP)) {
    const col = id.split(MULTI_ID_SEP)[1]
    return COLUMN_BY_KEY.has(col) ? col : null
  }
  const found = list.find(o => o.id === id)
  if (!found) return null
  const st = found.stage || 'design'
  if (st === 'reception' || st === 'ready') return st
  if (st === 'design' || st === 'design_ready') return 'design_ready'
  return null
}

const STAGE_CONFIG: Record<OrderStage, { label: string; color: string; bgColor: string; borderColor: string; icon: any }> = {
  reception:  { label: 'PDF buyurtma',    color: 'text-sky-700',    bgColor: 'bg-sky-50',       borderColor: 'border-sky-200',     icon: Package },
  design:     { label: 'Dizayn TB',       color: 'text-blue-700',    bgColor: 'bg-blue-50',      borderColor: 'border-blue-200',    icon: Palette },
  design_ready: { label: 'Dizayn TY',     color: 'text-violet-700', bgColor: 'bg-violet-50',    borderColor: 'border-violet-200',  icon: Palette },
  print:      { label: 'Bosma',           color: 'text-purple-700',bgColor: 'bg-purple-50',  borderColor: 'border-purple-200',icon: Printer },
  cutting:    { label: 'Bosmadan keyingi jarayon',color: 'text-indigo-700',bgColor: 'bg-indigo-50',  borderColor: 'border-indigo-200',icon: Scissors },
  ready:      { label: 'Tayyor',          color: 'text-green-700',  bgColor: 'bg-green-50',    borderColor: 'border-green-200',  icon: PackageCheck },
  delivered:  { label: 'Topşirildi',     color: 'text-teal-700',   bgColor: 'bg-teal-50',      borderColor: 'border-teal-200',    icon: Truck },
  cancelled:  { label: 'Bekor qilingan',  color: 'text-red-700',     bgColor: 'bg-red-50',        borderColor: 'border-red-200',      icon: X },
}

/** Muqova kichik rasmlari: orderId → order_files.id (kind 'preview'). Kartalar shu yerdan o'qiydi. */
const CoverPreviewContext = createContext<Record<string, string>>({})
/** Ichki blok (PDF) 1-bet rasmlari: orderId → fayl id */
const InnerPreviewContext = createContext<Record<string, string>>({})
/**
 * Kichik rasmlarning R2 havolalari: fayl id → havola (bitta /api/files/inline-urls so'rovida keladi, HOLAT.md T10).
 * undefined — hali so'ralmoqda (rasm chizilmaydi, joyi kulrang); null — topilmadi → eski yo'l /api/files/:id
 */
const PreviewUrlContext = createContext<Record<string, string | null>>({})
/** "pf-inner-<id>" belgilari (1-bet rasmini yasash urinishlari) — 2 kundan eskilari o'chiriladi, localStorage o'smasin */
function cleanupInnerBackfillKeys() {
  try {
    const now = Date.now()
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i)
      if (!k || !k.startsWith('pf-inner-')) continue
      const at = Number((localStorage.getItem(k) || '').replace(/^fail:/, ''))
      if (!at || now - at > 2 * 86_400_000) localStorage.removeItem(k)
    }
  } catch { /* ignore */ }
}
function previewSrc(urls: Record<string, string | null>, id: string): string | undefined {
  const u = urls[id]
  if (u === undefined) return undefined
  return u || `/api/files/${id}?inline=1`
}
/** Ichki blok ishlari — kartada muqova emas, ichki blokning 1-beti ko'rinadi (birlashgach — yana muqova) */
const INNER_TRACKS = new Set(['pechat', 'rezka1', 'tikish'])

/** Muddatgacha qolgan kunlar (mahalliy kun bo'yicha): manfiy — kechikkan */
function daysUntil(deadline: string): number {
  const d = new Date(deadline)
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  return Math.round((target - today) / 86_400_000)
}

/** "25.12" + "5 kun qoldi" — kartada sana va qolgan vaqt birga ko'rinadi */
function deadlineParts(deadline: string) {
  const d = new Date(deadline)
  const date = `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`
  const n = daysUntil(deadline)
  const rel = n < 0 ? `${-n} kun keçikdi` : n === 0 ? 'bugun' : n === 1 ? 'ertaga' : `${n} kun qoldi`
  return { date, rel, overdue: n < 0 }
}


function getDeadlineColor(deadline: string | null, order?: any): string {
  if (!deadline) return 'text-gray-500'
  const urgency = getOrderUrgency(order ? { ...order, deadline } : { deadline })
  if (urgency === 'urgent') return 'text-red-600'
  if (urgency === 'warning') return 'text-amber-600'
  return 'text-emerald-600'
}

function CircleChevronsRight({ className, strokeWidth = 1.5 }: { className?: string; strokeWidth?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <circle cx="12" cy="12" r="10" />
      <polyline points="8 8 12 12 8 16" />
      <polyline points="12 8 16 12 12 16" />
    </svg>
  )
}

/**
 * Muddat belgisi (egasi, 2026-12-21; BookFactory saytidagi kabi) — kartaning orqa fonida, o'ng pastki burchakda,
 * katta, 15° qiyshaygan va o'ng chetidan biroz kesilgan. Matnni o'qishga xalaqit bermasligi uchun xira.
 * Sariq — yellow (amber past shaffoflikda qizilga o'xshab qolardi), shuning uchun u biroz quyuqroq.
 * Qizil (shoshilinch / kechikkan) — dumaloq soat; sariq (yaqinlashyapti) — o'ngga ikki strelka. Bemalol va
 * tayyor buyurtmada hech narsa yo'q. Oldingi chap chiziq olib tashlandi: kartani o'ngga surardi.
 */
function UrgencyMark({ urgency }: { urgency: 'urgent' | 'warning' | null }) {
  if (!urgency) return null
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl">
      {urgency === 'urgent' ? (
        <Clock className="absolute -right-3 bottom-12 w-[calc(100*var(--px))] h-[calc(100*var(--px))] rotate-[15deg] text-red-500 opacity-[0.14]" strokeWidth={1.25} />
      ) : (
        <CircleChevronsRight className="absolute -right-3 bottom-12 w-[calc(100*var(--px))] h-[calc(100*var(--px))] rotate-[15deg] text-[#f5b400] opacity-[0.38]" strokeWidth={1.25} />
      )}
    </span>
  )
}

interface OrderWithRelations extends Order {
  client?: Client
  track_status?: Record<string, 'done' | 'in_progress' | 'issue' | 'pending'>
  /** Muqova kichik rasmi (order_files, kind 'preview', eng yangisi) — boardOrdersQuery bilan keladi */
  previews?: { id: string; uploaded_at?: string }[] | null
  /** Corel (.cdr) fayli (bo'lsa — bitta yozuv) */
  corel?: { id: string }[] | null
  /** Oxirgi "muammo bor" izohi */
  issue_log?: { comment: string | null; created_at: string }[] | null
  /** Buyurtmani yozgan xodim (orders.manager_id) */
  creator?: { full_name: string | null; role: string | null } | null
}

/** "Hafizullo Ergashev" → "Hafizullo"; "Admin Paneli" → "Admin paneli" */
function creatorShort(name: string | null | undefined): string {
  const n = (name || '').trim()
  if (!n) return ''
  if (/^admin\s+panel/i.test(n)) return 'Admin paneli'
  return n.split(/\s+/)[0]
}

interface ConfirmAdvanceModalProps {
  order: OrderWithRelations
  nextStage: OrderStage
  onConfirm: (comment: string) => void
  onClose: () => void
}

function ConfirmAdvanceModal({ order, nextStage, onConfirm, onClose }: ConfirmAdvanceModalProps) {
  const [comment, setComment] = useState('')
  const [loading, setLoading] = useState(false)
  const currentStage = order.stage || 'design'

  async function handleConfirm() {
    setLoading(true)
    await onConfirm(comment)
    setLoading(false)
  }

  return (
    <Modal isOpen={true} onClose={onClose} contentClassName="bg-white rounded-2xl w-full max-w-md shadow-2xl">
        <div className="p-5 border-b border-gray-100 flex items-center justify-between">
          <h2 className="font-semibold text-gray-900">Bosqiçni tasdiqlaş</h2>
          <button onClick={onClose} className="p-1.5 hover:bg-gray-100 rounded-lg">
            <X className="w-4 h-4 text-gray-500" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Status transition */}
          <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl">
            <span className="px-3 py-1.5 rounded-lg text-sm font-semibold bg-white border border-gray-200 text-gray-700">
              {STAGE_COLUMNS[currentStage]?.title || currentStage}
            </span>
            <ArrowRight className="w-4 h-4 text-green-500 flex-shrink-0" />
            <span className="px-3 py-1.5 rounded-lg text-sm font-semibold bg-green-50 border border-green-200 text-green-700">
              {STAGE_COLUMNS[nextStage]?.title || nextStage}
            </span>
            <span className="ml-auto text-xs text-gray-400">{formatOrderLabelText(order)}</span>
          </div>

          {/* Comment */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5 flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5" /> Izoh (ixtiyoriy)
            </label>
            <textarea
              value={comment}
              onChange={e => setComment(e.target.value)}
              rows={3}
              placeholder="Bosqiç haqida izoh qoldiring..."
              className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-green-500 focus:border-transparent resize-none"
            />
          </div>
        </div>

        <div className="p-5 border-t border-gray-100 flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2 border border-gray-300 rounded-xl text-sm hover:bg-gray-50"
          >
            Bekor qiliş
          </button>
          <button
            onClick={handleConfirm}
            disabled={loading}
            className="flex-1 px-4 py-2 bg-green-600 text-white rounded-xl text-sm font-semibold hover:bg-green-700 disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
            Tasdiqlaş
          </button>
        </div>
    </Modal>
  )
}

interface ConfirmArchiveModalProps {
  /** Bitta buyurtma yoki bitta mijozning bir nechta "Tayyor" buyurtmasi (birga arxivga) */
  orders: OrderWithRelations[]
  /** Admin va menejer — "Mijoz özi olib ketdi" (ball yöq) */
  canSelf: boolean
  onConfirm: (delivery: DeliveryChoice) => Promise<void> | void
  onClose: () => void
}

function ConfirmArchiveModal({ orders: list, canSelf, onConfirm, onClose }: ConfirmArchiveModalProps) {
  const order = list[0]
  const [loading, setLoading] = useState(false)
  // Kim yetkazib berdi (egasi, 2026-12-21) — tanlanmaguncha arxivga yuborilmaydi
  const [delivery, setDelivery] = useState<DeliveryChoice>({ workers: [], self: false })
  const chosen = delivery.self || delivery.workers.length > 0

  async function handleConfirm() {
    if (!chosen) return
    setLoading(true)
    try {
      await onConfirm(delivery)
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal isOpen={true} onClose={onClose} contentClassName="bg-white rounded-2xl w-full max-w-md shadow-2xl">
      <div className="p-5 border-b border-gray-100 flex items-center justify-between">
        <h2 className="font-semibold text-gray-900 flex items-center gap-2">
          <Archive className="w-5 h-5 text-teal-600" />
          <span>Arxivga yuboriş</span>
        </h2>
        <button onClick={onClose} className="p-1.5 hover:bg-gray-100 rounded-lg">
          <X className="w-4 h-4 text-gray-500" />
        </button>
      </div>

      <div className="p-5 space-y-4">
        <p className="text-sm text-gray-600">
          {list.length > 1 ? `${list.length} ta ${itemWord()} bajarib bölindi. Arxivga yuborişni tasdiqlaysizmi?` : 'Uşbu buyurtma bajarib bölindi. Uni arxivga yuborişni tasdiqlaysizmi?'}
        </p>

        {list.length > 1 ? (
          <div className="p-3.5 bg-gray-50 rounded-xl space-y-1 border border-gray-200/60 text-xs max-h-40 overflow-y-auto">
            <div className="text-gray-600 pb-1">
              Mijoz: <span className="font-medium text-gray-800">{formatClientLabel(order.client, order.hashtags?.[0] || '—')}</span>
            </div>
            {list.map((o) => (
              <div key={o.id} className="truncate text-gray-800">{formatOrderLabelText(o)} — {o.order_items?.[0]?.name || o.order_name || 'Nomsiz'}</div>
            ))}
          </div>
        ) : (
        <div className="p-3.5 bg-gray-50 rounded-xl space-y-1.5 border border-gray-200/60 text-xs">
          <div className="font-semibold text-gray-900 text-sm">
            {formatOrderLabelText(order)} {order.order_items && order.order_items.length > 1 ? `— ${order.order_items.length} ta ${itemWord()} (${order.quantity || 1} ta ${copyWord()})` : (order.order_name ? `— ${order.order_name}` : '')}
          </div>
          {order.order_items && order.order_items.length > 1 && (
            <div className="text-2xs text-gray-500 bg-white/70 p-2 rounded-lg border border-gray-200/50 space-y-0.5">
              {order.order_items.map((it, idx) => (
                <div key={idx} className="flex justify-between">
                  <span className="truncate pr-2">{idx + 1}. {it.name}</span>
                  <span className="font-medium shrink-0">{it.quantity} ta</span>
                </div>
              ))}
            </div>
          )}
          <div className="text-gray-600">
            Mijoz: <span className="font-medium text-gray-800">{formatClientLabel(order.client, order.hashtags?.[0] || '—')}</span>
          </div>
          {order.description && (
            <div className="text-gray-500 line-clamp-2">
              {cleanOrderDescription(order.description)}
            </div>
          )}
        </div>
        )}

        <DeliveryPicker value={delivery} onChange={setDelivery} canSelf={canSelf} />
      </div>

      <div className="p-5 border-t border-gray-100 flex gap-3">
        <button
          onClick={onClose}
          disabled={loading}
          className="flex-1 px-4 py-2 border border-gray-300 rounded-xl text-sm font-medium hover:bg-gray-50 transition-colors"
        >
          Bekor qiliş
        </button>
        <button
          onClick={handleConfirm}
          disabled={loading || !chosen}
          className="flex-1 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors shadow-sm disabled:opacity-50"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Archive className="w-4 h-4" />}
          Arxivga yuboriş{list.length > 1 ? ` (${list.length})` : ''}
        </button>
      </div>
    </Modal>
  )
}

// ── Yonma-yon ustunlardagi kartalar bir xil böyda ────────────────────────────
/**
 * Bitta buyurtma bölingan bosqichda bir neçta ustunda turadi (Bosma: PDF | Muqova, bosmadan keyin: Tikiş | Termokley ...).
 * Kartalarning mazmuni har xil (birida rasm yoki ball bor, birida yöq) — böyi farq qilsa, keyingi kartalar ham
 * ustunlar orasida siljib ketadi. Har karta öz "tabiiy" balandligini yozadi; pastroğiga tugmalar ustidan böş joy
 * qöşiladi — juftlar va ulardan keyingi kartalar bir qatorda turadi (2026-11-26).
 * Faqat ResizeObserver: bölingan ustundagi kartalar uçun, holat faqat farq özgarganda yangilanadi (qotmaydi).
 */
const pairHeights = new Map<string, Map<string, number>>()
const pairListeners = new Map<string, Set<() => void>>()
function usePairPad(pairKey: string | null, colKey: string, cardEl: React.RefObject<HTMLElement | null>, spacerEl: React.RefObject<HTMLElement | null>) {
  const [pad, setPad] = useState(0)
  useEffect(() => {
    const el = cardEl.current
    if (!pairKey || !el) { setPad(0); return }
    const heights = pairHeights.get(pairKey) ?? new Map<string, number>()
    pairHeights.set(pairKey, heights)
    const listeners = pairListeners.get(pairKey) ?? new Set<() => void>()
    pairListeners.set(pairKey, listeners)
    const recompute = () => {
      let max = 0
      heights.forEach((h) => { if (h > max) max = h })
      const own = heights.get(colKey) ?? max
      const next = heights.size > 1 ? Math.max(0, Math.round(max - own)) : 0
      setPad((prev) => (Math.abs(prev - next) < 1 ? prev : next))
    }
    const ro = new ResizeObserver(() => {
      // Ekrandan tashqarida chizilmay turgan karta (content-visibility) ölçanmaydi: uning öz böyi hali yöq,
      // ölçaş esa brauzerni uni joylaşga majbur qiladi. Oldingi ölçangan böyi qoladi
      if (typeof el.checkVisibility === 'function' && !el.checkVisibility({ contentVisibilityAuto: true } as CheckVisibilityOptions)) return
      // Tabiiy balandlik = karta − qöşilgan böş joy (DOM dan özi öqiladi — holat bilan poyga yöq)
      const natural = el.offsetHeight - (spacerEl.current?.offsetHeight || 0)
      if (natural <= 0 || Math.abs((heights.get(colKey) ?? -1) - natural) < 1) return
      heights.set(colKey, natural)
      listeners.forEach((f) => f())
    })
    listeners.add(recompute)
    ro.observe(el)
    return () => {
      ro.disconnect()
      listeners.delete(recompute)
      heights.delete(colKey)
      if (!listeners.size) { pairListeners.delete(pairKey); pairHeights.delete(pairKey) } else listeners.forEach((f) => f())
    }
  }, [pairKey, colKey, cardEl, spacerEl])
  return pad
}

// ── Draggable card ────────────────────────────────────────────────────────────
const CardView = memo(function CardView({
  sortable,
  order,
  onStageChange,
  onAdvance,
  onArchive,
  onEditOrder,
  onCancelOrder,
  onDefect,
  onResolveIssue,
  isAdmin,
  isHighlighted,
  sortableId,
  dragDisabled,
  column,
  inGroup,
  ghost,
  shadow,
}: {
  order: OrderWithRelations
  onStageChange: (id: string, stage: OrderStage) => void
  onAdvance: (order: OrderWithRelations) => void
  onArchive?: (order: OrderWithRelations) => void
  onEditOrder?: (order: OrderWithRelations) => void
  onCancelOrder?: (order: OrderWithRelations) => void
  /** "Yaroqsiz (brak)" — xodimlarga brak yozib, buyurtmani bekor qilish */
  onDefect?: (order: OrderWithRelations) => void
  onResolveIssue?: (order: OrderWithRelations) => void
  isAdmin?: boolean
  isHighlighted?: boolean
  /** Ko'p ustunli bosqichda bir xil buyurtma bir nechta ustunda — har biri alohida id */
  sortableId?: string
  dragDisabled?: boolean
  /** Karta qaysi ustunda turibdi (shu ustundagi ishni bitta tugma bilan yakunlash uchun) */
  column?: BoardColumn
  /** Mijozning katta kartasi ichida — mijoz nomi sarlavhada, kartada takrorlanmaydi */
  inGroup?: boolean
  /** Soya: bo'lingan bosqich ustida sudralayotgan buyurtma tushadigan joy (sudralmaydi, bosilmaydi) */
  ghost?: boolean
  /** Bosma soyasi: shu ustundagi ish bosilib bo'lgan — karta xira holda joyini saqlab turadi (bosilmaydi, sudralmaydi) */
  shadow?: boolean
  /** useSortable natijasi — tashqi qobiqdan (DraggableCard) */
  sortable: SortableBits
}) {
  const userRole = (useDashboardUser()?.role || '').toLowerCase()
  // Pechatnik va ishchi (seh xodimlari): faqat "Bajarildi" — sudrash va "Keyingi bosqich" yo'q
  const shopFloor = SHOP_FLOOR_ROLES.includes(userRole)
  // Dizayner ham qo'lda ko'chirmaydi: bosmaga faqat dizayn kartasidagi 'Tayyor' bilan o'tkazadi (admin — erkin)
  // UV xodim ham sudramaydi: UV ustunidagi karta "Peçat qilindi" bilan Tayyorga ötadi (2026-12-07)
  // Oddiy oqimda (kitob qo'shimchasi yo'q) seh xodimi ham kartani ustundan ustunga suradi — "Bajarildi" ishlari yo'q
  const floorLocked = shopFloor && !isSimpleFlow(order)
  const noManualMove = floorLocked || userRole === 'designer' || userRole === 'uv'
  // Dizayner faqat "PDF buyurtma" ustunidagi kartani sudraydi (Dizayn TY ga o'tkazish uchun)
  const dragOff = floorLocked || userRole === 'uv' || (userRole === 'designer' && (order.stage || 'reception') !== 'reception')
  // Sudrash qiymatlari tashqi qobiqdan keladi (DraggableCard): bu komponent dnd-kit kontekstiga obuna bo'lmaydi
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = sortable
  const [menuOpen, setMenuOpen] = useState(false)
  const [openUpward, setOpenUpward] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  // O'ng tugma bilan ochilgan menyu — sichqoncha turgan joyda (ekran koordinatalari); ⋮ orqali ochilsa null
  // ⋮ orqali ochilganda ham shu yo'l (anchorRight: menyuning o'ng cheti tugmaga tekislanadi; aboveY: pastda joy
  // bo'lmasa — tugma ustida). Oldin ⋮ menyusi karta ichida turardi va ustun/taxta chegarasida kesilib qolardi.
  const [menuAt, setMenuAt] = useState<{ x: number; y: number; anchorRight?: boolean; aboveY?: number } | null>(null)
  const router = useRouter()
  // Sudrab tashlashdan keyin keladigan "click" texnik kartani ochib yubormasin
  const justDragged = useRef(false)
  // Bosish qayerdan boshlangani: tugma/havola/maydon ustida bo'lsa — karta ochilmaydi (pointerup boshqa joyda bo'lsa ham)
  const pressStartedOnControl = useRef(false)
  // Bosilganda nima ochilishi — xodim roliga qarab
  const clickAction = CARD_CLICK_ACTION[userRole] ?? 'tech-card'
  // Tahrirlash va bekor qilish — faqat admin va menejer (bosmachi, bosmadan keyingi ishchilar ko'rmaydi)
  const canManageOrder = userRole === 'admin' || userRole === 'manager'
  // Bo'lingan ustunda (Bosma PDF / Muqova / Tikiş ...) ish kartadagi "Bajarildi" tugmasi bilan yopiladi
  const inTrackColumn = Boolean(column?.multi && column.track)
  const cardRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (isHighlighted && cardRef.current) {
      cardRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [isHighlighted])

  const [showBooksModal, setShowBooksModal] = useState(false)
  const hasMultipleBooks = Boolean(order.order_items && order.order_items.length > 1)
  // Kitob texnik ko'rsatkichlari (har bir kitob — order_items.spec)
  const bookSpecs = (order.order_items || []).map((i) => i.spec).filter(Boolean) as Record<string, unknown>[]
  const coverPreviewId = useContext(CoverPreviewContext)[order.id]
  const innerPreviewId = useContext(InnerPreviewContext)[order.id]
  const previewUrls = useContext(PreviewUrlContext)
  const isInnerColumn = Boolean(column?.track && INNER_TRACKS.has(column.track))
  const previewId = (isInnerColumn && innerPreviewId) || coverPreviewId
  // Termokley — muqova va ichki blok birlashtiriladi: ikkala rasm yonma-yon (muqova va ichki qismning 1-beti)
  const bothPreviews = column?.track === 'termokley' && Boolean(coverPreviewId && innerPreviewId)

  // Fayllar (R2) va treklar
  const [showFilesModal, setShowFilesModal] = useState(false)
  // Bosma ustunida: pechatnik bosganda kerakli fayl darhol yuklab olinadi
  const [downloading, setDownloading] = useState(false)
  async function downloadPrintFile(track: string) {
    setDownloading(true)
    try {
      const r = await fetch(`/api/files?orderId=${order.id}`, { cache: 'no-store' })
      const j = await r.json().catch(() => ({}))
      const files = (j.files || []) as { id: string; kind: string; file_name: string }[]
      // Ro'yxat eng yangisidan boshlab keladi — birinchi mosi olinadi
      const file = track === 'uv'
        // UV: tayyor fayl (pdf turi, istalgan format), bölmasa dizayner yuklagan oxirgi fayl
        ? files.find((f) => f.kind === 'pdf') ?? files.find((f) => ['cover', 'approval', 'design'].includes(f.kind))
        : track === 'muqova'
        ? files.find((f) => /\.cdr$/i.test(f.file_name) && ['cover', 'approval', 'design'].includes(f.kind))
        : files.find((f) => f.kind === 'pdf' && /\.pdf$/i.test(f.file_name))
      if (!file) {
        await alertDialog({
          title: track === 'uv' ? 'UV fayli topilmadi' : track === 'muqova' ? 'Muqovaning Corel (.cdr) fayli topilmadi' : 'Içki blok PDF fayli topilmadi',
          message: 'Fayllar oynasi oçiladi — u yerdan kerakli faylni tanlang.',
          tone: 'warning',
        })
        setShowFilesModal(true)
        return
      }
      const a = document.createElement('a')
      a.href = fileDownloadUrl(file.id)
      a.download = file.file_name
      document.body.appendChild(a)
      a.click()
      a.remove()
      // Pechatnik faylni oldi — ish "Bosilmoqda" (hamma ko'radi). Admin/menejer yuklab olsa — belgilanmaydi
      if (shopFloor && !((track === 'pechat' || track === 'muqova' ? order.tracks_done : order.postpress_done) || []).includes(track)) {
        void fetch('/api/orders/track', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId: order.id, track, action: 'start' }),
        }).catch(() => {})
      }
    } catch {
      setShowFilesModal(true)
    } finally {
      setDownloading(false)
    }
  }
  const [trackBusy, setTrackBusy] = useState(false)
  async function changeTrack(track: string, action: 'done' | 'reopen' | 'issue' | 'clear_issue', note?: string, participants?: string[], counts?: Record<string, number>): Promise<string | null> {
    setMenuOpen(false)
    setTrackBusy(true)
    // Bu kartaning hali tasdiqlanmagan ko'chishi eslab qolingan bo'lsa — endi server holati asosiy (masalan "Muammo bor"
    // buyurtmani Dizayn TY ga qaytaradi; eslatma uni Bosmada ushlab qolmasin)
    forgetStageMove(order.id)
    try {
      const res = await fetch('/api/orders/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: order.id, track, action, note, participants, counts }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        const msg = json?.error || `Xatolik: HTTP ${res.status}`
        if (action !== 'issue') void alertDialog({ title: 'Bajarib bölmadi', message: msg, tone: 'error' })
        return msg
      }
      // Xato bosilgan bölsa — 10 soniya içida qaytariş (server faqat şu xodimga, 3 daqiqa içida ruxsat beradi)
      if (action === 'done') {
        const label = (PRINT_TRACK_LABELS as Record<string, string>)[track] || (POSTPRESS_LABELS as Record<string, string>)[track] || track
        const orderId = order.id
        showUndoToast({
          message: `${formatOrderLabelText(order)}: ${label} bajarildi`,
          onUndo: async () => {
            const r = await fetch('/api/orders/track', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ orderId, track, action: 'reopen', undo: true }),
            })
            const j = await r.json().catch(() => ({}))
            return r.ok ? null : (j?.error || 'Qaytarib bölmadi')
          },
        })
      }
      // Kanban realtime obunasi yangilangan holatni o'zi tortib oladi
      return null
    } finally {
      setTrackBusy(false)
    }
  }
  // "Muammo bor" — avval izoh oynasi
  const [issueTrack, setIssueTrack] = useState<string | null>(null)
  // KPI: har bir ishda (bosma va bosmadan keyingi) "Bajarildi" — avval "Kim ishladi?" oynasi
  const [workersTrack, setWorkersTrack] = useState<string | null>(null)
  function markTrackDone(track: string) {
    setMenuOpen(false)
    setWorkersTrack(track)
  }

  const currentStage: OrderStage = (order.stage as OrderStage) || 'design'

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      const target = e.target as Element
      if (!menuRef.current || menuRef.current.contains(target)) return
      // ⋮ tugmasi va shu kartaga o'ng tugma — o'zlari menyuni ochib-yopadi (toggle); bu yerda yopilsa,
      // keyingi click/contextmenu uni darhol qayta ochib yuborardi
      if (target.closest?.(`[data-menu-trigger="${order.id}"]`)) return
      // (menyuning o'zidagi o'ng tugma — menyuning onContextMenu'i yopadi)
      if (e.button === 2 && cardRef.current?.contains(target)) return
      setMenuOpen(false)
    }
    if (menuOpen) document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [menuOpen])

  useEffect(() => {
    if (isDragging) { justDragged.current = true; return }
    const t = setTimeout(() => { justDragged.current = false }, 250)
    return () => clearTimeout(t)
  }, [isDragging])

  // Kursor joyidagi menyu: ekran chetidan chiqib ketmasin; aylantirish/Esc/oyna o'zgarsa yopiladi
  useLayoutEffect(() => {
    if (!menuOpen || !menuAt || !menuRef.current) return
    const el = menuRef.current
    const r = el.getBoundingClientRect()
    const pad = 8
    const wantLeft = menuAt.anchorRight ? menuAt.x - r.width : menuAt.x
    const left = Math.min(wantLeft, window.innerWidth - r.width - pad)
    const upY = menuAt.aboveY ?? menuAt.y
    const top = menuAt.y + r.height + pad > window.innerHeight ? Math.max(pad, upY - r.height) : menuAt.y
    el.style.left = `${Math.max(pad, left)}px`
    el.style.top = `${top}px`
    el.style.visibility = 'visible'
  }, [menuOpen, menuAt])
  useEffect(() => {
    if (!menuOpen) return
    const close = () => setMenuOpen(false)
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false) }
    window.addEventListener('keydown', onKey)
    if (menuAt) {
      window.addEventListener('scroll', close, true)
      window.addEventListener('resize', close)
    }
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [menuOpen, menuAt])

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition: transition || undefined,
    opacity: isDragging || ghost ? 0.35 : 1,
    willChange: isDragging ? 'transform' : undefined,
  }
  // Keyingi bosqich (Tayyor → Arxiv alohida "Arxivga yuborish" orqali)
  const flowNext = nextStageFor(order)
  const nextStage = flowNext && flowNext !== 'delivered' ? flowNext : null
  const urgency = getOrderUrgency(order)
  const kpiRates = useContext(KpiRatesContext)
  const editedAlert = useContext(EditAlertsContext).has(order.id) && ['design', 'design_ready'].includes(order.stage || '')
  const designChat = useContext(DesignChatContext)[order.id]
  const kpi = useMemo(
    // Ball faqat seh ishlarida (Bosma va bosmadan keyingi ustunlar — shu ustun ishining bali). Dizayn va Tayyor ustunlarida yo'q
    () => (kpiRates && !ghost && !shadow && column?.track ? cardKpi(order as any, column.track, kpiRates) : null),
    [kpiRates, ghost, shadow, order, column?.track]
  )
  const columnTrackDone = column?.track
    ? ((column.stage === 'print' ? order.tracks_done : order.postpress_done) || []).includes(column.track)
    : false
  // Yonma-yon ustundagi juftiga böyni tenglaş (sudralayotgan soya — hisobga olinmaydi)
  const pairSpacerRef = useRef<HTMLDivElement>(null)
  const pairPad = usePairPad(column?.multi && column.track && !ghost ? `${order.id}|${column.stage}` : null, column?.key || '', cardRef, pairSpacerRef)

  return (
    <div
      ref={setNodeRef}
      id={ghost || shadow ? undefined : column?.multi ? `order-card-${order.id}--${column.key}` : `order-card-${order.id}`}
      data-order-card={ghost || shadow ? undefined : 'true'}
      data-ghost-card={ghost ? 'true' : undefined}
      data-shadow-card={shadow ? 'true' : undefined}
      aria-hidden={ghost || shadow || undefined}
      style={{ ...style }}
      className={`relative w-full ${menuOpen ? 'z-50' : ''} ${ghost || shadow ? 'pointer-events-none select-none' : ''}`}
    >
      {/* Soya ustidagi belgi: bu qism bosilib bo'lgan */}
      {shadow && (
        <div className="absolute inset-0 z-10 grid place-items-center">
          <span className="print-shadow-tag inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold">
            <Check className="w-3.5 h-3.5" strokeWidth={2.6} aria-hidden="true" />
            Bosildi, keyingi bosqichda
          </span>
        </div>
      )}
      <div
        data-card-body="true"
        {...(shadow ? { inert: true } : {})}
        ref={(el) => {
          ;(cardRef as any).current = el
        }}
        {...listeners}
        {...attributes}
        // Capture bosqichida — tugmalar pointerdown'ni to'xtatsa ham bu yerga yetib keladi
        onPointerDownCapture={(e) => {
          const t = e.target as HTMLElement
          pressStartedOnControl.current = !e.currentTarget.contains(t) || Boolean(t.closest('button, a, input, textarea, select, [role="menu"]'))
        }}
        // Chap bosish — rolga qarab (CARD_CLICK_ACTION): menejer — tahrirlash, boshqalar — texnik karta.
        // Tugma/havola ustida bosilsa yoki sudrashdan keyin — hech narsa
        onClick={(e) => {
          if (menuOpen || justDragged.current || e.button !== 0) return
          // Oyna (portal) ichidagi bosish React daraxti bo'ylab shu yerga ko'tariladi — e'tiborsiz
          if (!e.currentTarget.contains(e.target as Node)) return
          if ((e.target as HTMLElement).closest('button, a, input, textarea, select, [role="menu"]')) return
          // "Bajarildi" kabi tugmada boshlanib, karta siljigach uning yuzasida tugagan bosish — kartani ochmaydi
          if (pressStartedOnControl.current) { pressStartedOnControl.current = false; return }
          // Ustunga qarab: PDF buyurtma — tahrirlash; Dizayn TY — dizayner kartasi; qolganlari — rolga qarab
          // Dizayner "PDF buyurtma" kartasini ochdi — buyurtma avtomatik "Dizayn TY" ga o'tadi va dizayn kartasi ochiladi
          // Tasodifiy bosiş buyurtmani jim Dizaynga ötkazib yubormasin — avval söraladi (2026-11-26)
          if (userRole === 'designer' && order.stage === 'reception') {
            void (async () => {
              const ok = await confirmDialog({
                title: 'Buyurtmani dizaynga olasizmi?',
                message: `${order.order_number || ''} «Dizayn TY» bosqiçiga ötadi va sizga biriktiriladi.`,
                confirmLabel: 'Dizaynga olaman',
                cancelLabel: 'Yöq',
              })
              if (!ok) return
              void claimForDesign(order.id).then((claimed) => { if (!claimed) window.dispatchEvent(new Event('pf-board-refresh')) })
              // Kitobsiz buyurtmada dizayn/texnik karta sahifasi yo'q — taxtada qoladi
              if (bookSpecs.length > 0) router.push(`/orders/${order.id}/design`)
            })()
            return
          }
          if (order.stage === 'reception' && onEditOrder && canManageOrder) onEditOrder(order)
          else if ((order.stage === 'design' || order.stage === 'design_ready') && bookSpecs.length > 0) router.push(`/orders/${order.id}/design`)
          else if (clickAction === 'edit' && onEditOrder && canManageOrder) onEditOrder(order)
          else if (bookSpecs.length > 0) router.push(`/orders/${order.id}/tech-card`)
        }}
        // O'ng bosish — amallar menyusi kursor turgan joyda (⋮ bilan bir xil menyu)
        onContextMenu={(e) => {
          if ((e.target as HTMLElement).closest('[role="menu"]')) return
          e.preventDefault()
          e.stopPropagation()
          // Ochiq bo'lsa — yopiladi; yopiq bo'lsa — kursor joyida ochiladi
          if (menuOpen) { setMenuOpen(false); return }
          setMenuAt({ x: e.clientX, y: e.clientY })
          setMenuOpen(true)
        }}
        title={canManageOrder && (order.stage === 'reception' || clickAction === 'edit')
          ? 'Bosing — tahrirlaş · Öng tugma — amallar'
          : (order.stage === 'design' || order.stage === 'design_ready') && bookSpecs.length > 0
          ? 'Bosing — dizayn kartasi · Öng tugma — amallar'
          : bookSpecs.length > 0 ? 'Bosing — texnik karta · Öng tugma — amallar' : 'Öng tugma — amallar'}
        className={`relative ${menuOpen ? 'z-50' : ''} ${shadow ? 'print-shadow-body' : ''} px-2.5 py-2.5 rounded-xl border liquid-glass ${dragDisabled || dragOff ? 'cursor-pointer' : 'cursor-pointer active:cursor-grabbing'} select-none transition-[box-shadow,border-color] duration-150 ${
          isHighlighted
            ? 'ring-2 ring-blue-500 ring-offset-1 border-blue-300 shadow-lg'
            : isDragging || ghost
            ? 'ring-2 ring-blue-500 shadow-lg border-blue-300'
            : 'border-white/70 hover:border-white'
        }`}
      >
        {/* Muddat belgisi — orqa fonda (qizil soat / sariq strelkalar); bemalol va tayyorda yo'q */}
        <UrgencyMark urgency={currentStage === 'ready' ? null : urgency === 'urgent' || urgency === 'warning' ? urgency : null} />

        <div className={`relative ${menuOpen ? 'z-50' : 'z-10'}`}>
          {/* Muqova boshqa joyda bosiladi (muqova sifatida rasm yuklangan) — hamma bosqichda ko'rinadi */}
          {hasExternalCover(order as any) && currentStage !== 'ready' && (
            <div className="mb-2 -mt-0.5 flex items-center gap-1.5 rounded-lg bg-amber-50 ring-1 ring-amber-200 px-2 py-1 text-2xs font-semibold text-amber-800">
              <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" /> {EXTERNAL_COVER_NOTE}
            </div>
          )}
          {/* Header row */}
          <div className="flex justify-between items-center gap-1.5">
            <div className="min-w-0 flex-1 flex items-center gap-1.5">
              {/* Buyurtma raqami — ikkinchi darajali; asosiy narsa kitob nomi (pastda) */}
              <span className="text-xs font-semibold text-slate-500 tabular-nums shrink-0">
                {formatOrderLabel(order).label}
              </span>
              {editedAlert && (
                <span className="inline-flex items-center gap-0.5 h-5 px-1.5 rounded-md bg-amber-100 text-2xs font-semibold text-amber-800 shrink-0"
                  title="Menejer tahrirladi — dizayn kartasida nima özgarganini köring">
                  <AlertTriangle className="w-3 h-3" aria-hidden="true" /> Tahrirlandi
                </span>
              )}
              {/* Dizayn chati: o'qilmagan xabarlar va oxirgi variant holati — bosilsa dizayn kartasi */}
              {designChat && (designChat.unread > 0 || designChat.lastVersion) && ['reception', 'design', 'design_ready'].includes(order.stage || '') && (
                <a href={`/orders/${order.id}/design`} onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}
                  className={cn('inline-flex items-center gap-0.5 h-5 px-1.5 rounded-md text-2xs font-semibold shrink-0',
                    designChat.unread > 0 ? 'bg-violet-600 text-white' : designChat.review === 'approved' ? 'bg-emerald-100 text-emerald-800' : designChat.review === 'changes' ? 'bg-amber-100 text-amber-800' : 'bg-violet-100 text-violet-800')}
                  title={designChat.unread > 0 ? `Dizayn chatida ${designChat.unread} ta yangi xabar` : `${designChat.lastVersion}-variant${designChat.review === 'approved' ? ' tasdiqlandi' : designChat.review === 'changes' ? ' — tuzatiş kerak' : ' — tekşiruvda'}`}>
                  <MessageSquare className="w-3 h-3" aria-hidden="true" />
                  {designChat.unread > 0 ? designChat.unread : `V${designChat.lastVersion}${designChat.review === 'approved' ? ' ✓' : designChat.review === 'changes' ? ' ↺' : ''}`}
                </a>
              )}
              {currentStage === 'ready' && (
                <span className="inline-flex items-center gap-0.5 text-2xs font-semibold text-emerald-700">
                  <CheckCircle2 className="w-3 h-3" aria-hidden="true" /> Tayyor
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0 ml-2">
            <div className="relative">
              <button
                onPointerDown={e => e.stopPropagation()}
                onClick={e => {
                  e.stopPropagation()
                  if (menuOpen) { setMenuOpen(false); return }
                  // Menyu sahifa ustida (portal, fixed) — karta yoki ustun chegarasida kesilmaydi
                  const rect = e.currentTarget.getBoundingClientRect()
                  setOpenUpward(window.innerHeight - rect.bottom < 250)
                  setMenuAt({ x: rect.right, y: rect.bottom + 4, anchorRight: true, aboveY: rect.top - 4 })
                  setMenuOpen(true)
                }}
                aria-label={`${formatOrderLabelText(order)} — amallar`}
                data-menu-trigger={order.id}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                // Bosiladigan joy ~40 px (telefonda barmoq bilan adashmasin), ikonka o'lçami — avvalgidek
                className="inline-flex items-center justify-center h-9 w-9 -my-2 -mr-2 rounded-lg hover:bg-gray-100 text-gray-500 hover:text-gray-800"
              >
                <MoreVertical className="w-4 h-4" aria-hidden="true" />
              </button>

              {/* Status dropdown menu */}
              {menuOpen && (() => { const menuEl = (
                <div
                  ref={menuRef}
                  role="menu"
                  // Menyu ustida (u kursor joyida ochiladi) yana o'ng tugma — yopiladi
                  onContextMenu={e => { e.preventDefault(); e.stopPropagation(); setMenuOpen(false) }}
                  // O'ng tugma: kursor joyida (fixed, portal), ⋮: tugma ostida/ustida
                  style={menuAt ? { position: 'fixed', left: menuAt.x, top: menuAt.y, visibility: 'hidden' } : undefined}
                  // Ochilish animatsiyasi: kelib chiqqan nuqtadan (kursor yoki ⋮ burchagi) yengil kattalashib paydo bo'ladi
                  className={`${menuAt ? `z-[100] ${menuAt.anchorRight ? (openUpward ? 'origin-bottom-right' : 'origin-top-right') : 'origin-top-left'}` :`absolute right-0 ${openUpward ? 'bottom-full mb-1 origin-bottom-right' : 'top-full mt-1 origin-top-right'} z-50`} card-menu-in bg-white border border-gray-200 rounded-xl shadow-2xl min-w-[calc(190*var(--px))] py-1 overflow-hidden`}
                >
                  <button
                    onPointerDown={e => e.stopPropagation()}
                    onClick={e => {
                      e.stopPropagation()
                      setMenuOpen(false)
                      setShowFilesModal(true)
                    }}
                    className="w-full flex items-center justify-start text-left gap-2.5 px-3 py-2 text-sm text-gray-700 font-medium hover:bg-gray-50 transition-colors border-b border-gray-100"
                  >
                    <FolderOpen className="w-4 h-4 text-gray-500 shrink-0" />
                    <span className="whitespace-nowrap">Fayllar</span>
                  </button>
                  {bookSpecs.length > 0 && (
                    <Link
                      href={`/orders/${order.id}/tech-card`}
                      onPointerDown={e => e.stopPropagation()}
                      onClick={() => setMenuOpen(false)}
                      className="w-full flex items-center justify-start text-left gap-2.5 px-3 py-2 text-sm text-gray-700 font-medium hover:bg-gray-50 transition-colors border-b border-gray-100"
                    >
                      <ClipboardList className="w-4 h-4 text-gray-500 shrink-0" />
                      <span className="whitespace-nowrap">Texnik karta</span>
                    </Link>
                  )}
                  {(currentStage === 'print'
                    ? PRINT_TRACKS.filter(t => (order.tracks_expected?.length ? order.tracks_expected : ['pechat']).includes(t)) as string[]
                    : currentStage === 'cutting' ? boardPostpress(order) as string[] : []
                  )
                    // Bo'lingan ustunda (Bosma PDF / Bosma Muqova / Tikiş ...) — faqat SHU ustunning ishi
                    .filter((trk: string) => !(column?.multi && column.track) || trk === column.track)
                    .map((trk: string) => {
                    const label = currentStage === 'print'
                      ? PRINT_TRACK_LABELS[trk as keyof typeof PRINT_TRACK_LABELS]
                      : POSTPRESS_LABELS[trk as keyof typeof POSTPRESS_LABELS]
                    const isDone = ((currentStage === 'print' ? order.tracks_done : order.postpress_done) || []).includes(trk)
                    const hasTrackIssue = Boolean(order.has_issue && order.issue_topic === trk)
                    return (
                      <div key={trk} className="border-b border-gray-100">
                        {!isDone && !inTrackColumn && (
                          <button
                            onPointerDown={e => e.stopPropagation()}
                            onClick={e => { e.stopPropagation(); markTrackDone(trk) }}
                            disabled={trackBusy}
                            className="w-full flex items-center justify-start text-left gap-2.5 px-3 py-2 text-sm text-emerald-700 font-medium hover:bg-emerald-50 transition-colors disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span className="whitespace-nowrap">{label} tayyor</span>
                          </button>
                        )}
                        {/* Qayta oçiş — faqat admin/menejer (server ham tekşiradi): şu işdagi ballar bekor bo'ladi */}
                        {isDone && canManageOrder && (
                          <button
                            onPointerDown={e => e.stopPropagation()}
                            onClick={e => { e.stopPropagation(); changeTrack(trk, 'reopen') }}
                            disabled={trackBusy}
                            className="w-full flex items-center justify-start text-left gap-2.5 px-3 py-2 text-sm text-gray-700 font-medium hover:bg-gray-50 transition-colors disabled:opacity-50"
                          >
                            <RotateCcw className="w-4 h-4 text-gray-500 shrink-0" />
                            <span className="whitespace-nowrap">{label}: qayta oçiş</span>
                          </button>
                        )}
                        {!hasTrackIssue && (
                          <button
                            onPointerDown={e => e.stopPropagation()}
                            onClick={e => { e.stopPropagation(); setMenuOpen(false); setIssueTrack(trk) }}
                            disabled={trackBusy}
                            className="w-full flex items-center justify-start text-left gap-2.5 px-3 py-2 text-sm text-red-600 font-medium hover:bg-red-50 transition-colors disabled:opacity-50"
                          >
                            <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
                            <span className="whitespace-nowrap">{label}: muammo bor</span>
                          </button>
                        )}
                      </div>
                    )
                  })}
                  {onEditOrder && canManageOrder && (
                    <>
                      {onEditOrder && (
                        <button
                          onPointerDown={e => e.stopPropagation()}
                          onClick={e => {
                            e.stopPropagation()
                            setMenuOpen(false)
                            onEditOrder(order)
                          }}
                          className="w-full flex items-center justify-start text-left gap-2.5 px-3 py-2 text-sm text-gray-700 font-medium hover:bg-gray-50 transition-colors"
                        >
                          <Edit3 className="w-4 h-4 text-gray-500 shrink-0" />
                          <span className="whitespace-nowrap">Ma&apos;lumotlarni tahrirlaş</span>
                        </button>
                      )}
                    </>
                  )}
                  {currentStage === 'ready' && onArchive && (
                    <button
                      onPointerDown={e => e.stopPropagation()}
                      onClick={e => {
                        e.stopPropagation()
                        setMenuOpen(false)
                        onArchive(order)
                      }}
                      className="w-full flex items-center justify-start text-left gap-2.5 px-3 py-2 text-sm text-teal-700 hover:bg-teal-50 transition-colors font-medium border-t border-gray-100"
                    >
                      <Archive className="w-4 h-4 text-teal-600 shrink-0" />
                      <span className="whitespace-nowrap">Arxivga yuboriş</span>
                    </button>
                  )}
                  {nextStage && !noManualMove && !column?.multi && currentStage !== 'ready' && currentStage !== 'delivered' && onAdvance && (
                    <button
                      onPointerDown={e => e.stopPropagation()}
                      onClick={e => {
                        e.stopPropagation()
                        setMenuOpen(false)
                        onAdvance(order)
                      }}
                      className="w-full flex items-center justify-start text-left gap-2.5 px-3 py-2 text-sm text-emerald-700 hover:bg-emerald-50 transition-colors font-medium border-t border-gray-100"
                    >
                      <ArrowRight className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="whitespace-nowrap">Keyingi bosqiç</span>
                    </button>
                  )}
                  {/* Brak va bekor qilish — admin (direktor) va menejer; server ham shunday tekshiradi */}
                  {canManageOrder && onDefect && (
                    <button
                      onPointerDown={e => e.stopPropagation()}
                      onClick={e => {
                        e.stopPropagation()
                        setMenuOpen(false)
                        onDefect(order)
                      }}
                      className="w-full flex items-center justify-start text-left gap-2.5 px-3 py-2 text-sm text-rose-700 hover:bg-rose-50 transition-colors border-t border-gray-100 font-medium"
                    >
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                      <span className="whitespace-nowrap">Yaroqsiz (brak)</span>
                    </button>
                  )}
                  {canManageOrder && onCancelOrder && (
                    <button
                      onPointerDown={e => e.stopPropagation()}
                      onClick={e => {
                        e.stopPropagation()
                        setMenuOpen(false)
                        onCancelOrder(order)
                      }}
                      className="w-full flex items-center justify-start text-left gap-2.5 px-3 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors border-t border-gray-100 font-medium"
                    >
                      <X className="w-4 h-4 text-red-500 shrink-0" />
                      <span className="whitespace-nowrap">Bekor qiliş</span>
                    </button>
                  )}
                  {order.has_issue && onResolveIssue && (
                    <button
                      onPointerDown={e => e.stopPropagation()}
                      onClick={e => {
                        e.stopPropagation()
                        setMenuOpen(false)
                        onResolveIssue(order)
                      }}
                      className="w-full flex items-center justify-start text-left gap-2.5 px-3 py-2 text-sm text-emerald-700 hover:bg-emerald-50 transition-colors border-t border-gray-100 font-medium"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="whitespace-nowrap">Xatolikni hal qiliş</span>
                    </button>
                  )}
                </div>
              ); return menuAt ? createPortal(menuEl, document.body) : menuEl })()}
            </div>
          </div>
        </div>

        {/* Asosiy blok: muqova rasmi (bo'lsa) chapda, o'ngda kitob nomi, mijoz va texnik ko'rsatkichlar */}
        {(() => {
          const title = order.order_items?.[0]?.name || order.order_name || cleanOrderDescription(order.description) || 'Nomsiz buyurtma'
          const firstSpec = (bookSpecs[0] || null) as { pages?: number | null } | null
          const chips = Array.from(new Set(bookSpecs.flatMap((s) => specChips(s as any)))).slice(0, 4)
          return (
            <>
            {/* Muqova — kartaning butun kengligida, yoyilma (orqa · karishok · old) to'liq ko'rinadi.
                Joyi oldindan belgilangan (3:2) — rasm yuklanganda karta sakramaydi */}
            {/* Rasm kartaning bir qismi: sudrash va bosish (kartaga kirish) uning ustida ham ishlaydi */}
            {bothPreviews ? (
              <div className="mt-1.5 aspect-[3/2] max-sm:aspect-[2/1] grid grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)] gap-1.5">
                {([[coverPreviewId!, 'Muqova', `${title} muqovasi`], [innerPreviewId!, '1-bet', `${title} — 1-bet`]] as const).map(([id, label, alt]) => (
                  <figure key={id} className="relative min-w-0 rounded-lg border border-slate-200 bg-slate-100 overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {previewSrc(previewUrls, id) && <img src={previewSrc(previewUrls, id)} alt={alt} loading="lazy" decoding="async" draggable={false} className="w-full h-full object-contain" />}
                    <figcaption className="absolute left-1 bottom-1 px-1.5 py-0.5 rounded bg-slate-900/70 text-2xs font-medium leading-none text-white">{label}</figcaption>
                  </figure>
                ))}
              </div>
            ) : previewId && (
              <div className="mt-1.5 aspect-[3/2] max-sm:aspect-[2/1] rounded-lg border border-slate-200 bg-slate-100 overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {previewSrc(previewUrls, previewId) && <img
                  src={previewSrc(previewUrls, previewId)}
                  alt={isInnerColumn && innerPreviewId ? `${title} — 1-bet` : `${title} muqovasi`}
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                  className="w-full h-full object-contain"
                />}
              </div>
            )}
            <div className="mt-1 flex gap-2.5">
              <div className="min-w-0 flex-1">
                {hasMultipleBooks ? (
                  <button
                    type="button"
                    onPointerDown={e => e.stopPropagation()}
                    onClick={e => { e.stopPropagation(); setShowBooksModal(true) }}
                    className="block text-left text-sm font-semibold text-slate-900 leading-snug line-clamp-2 hover:text-blue-700"
                    title={`${order.order_items!.length} xil ${hasFeature('mes_books') ? 'kitob' : 'mahsulot'} — barçasini köriş`}
                  >
                    {title} <span className="font-medium text-blue-700">+{order.order_items!.length - 1}</span>
                  </button>
                ) : (
                  <p className="text-sm font-semibold text-slate-900 leading-snug line-clamp-2 break-words" title={title}>
                    {isUvOrder(order) && <span className="mr-1.5 inline-flex align-[1px] rounded bg-fuchsia-100 px-1.5 text-2xs font-bold leading-4 text-fuchsia-800" title="UV pechat buyurtmasi">UV</span>}
                    {title}
                  </p>
                )}
                {!inGroup && (
                  <p className="mt-0.5 text-xs text-slate-500 truncate">
                    {formatClientLabel(order.client, order.hashtags?.[0] || '—')}
                  </p>
                )}
                {bookSpecs.length > 0 && (
                  <p className="mt-1 text-xs text-slate-600 tabular-nums">
                    <span className="font-semibold text-slate-800">{order.quantity || 1} nusxa</span>
                    {firstSpec?.pages ? <span> · {bookPages(firstSpec as any) ?? firstSpec.pages} bet</span> : null}
                  </p>
                )}
                {chips.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {chips.map((c) => (
                      <span key={c} className="text-2xs leading-4 px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium">{c}</span>
                    ))}
                  </div>
                )}
              </div>
            </div>
            </>
          )
        })()}

        {/* Product Description */}
        {bookSpecs.length === 0 && order.description && (order.order_items?.[0]?.name || order.order_name) && (
          <p className="text-2xs text-gray-500 mt-0.5 line-clamp-2 leading-snug break-words" title={cleanOrderDescription(order.description)}>
            {cleanOrderDescription(order.description)}
          </p>
        )}

        {/* Pastki qator: chapda muddat (sana + qancha qoldi), o'ngda narx va to'lov holati */}
        <div className="flex flex-wrap justify-between items-center gap-x-2 gap-y-1 mt-2 pt-2 border-t border-slate-100">
          {order.deadline ? (() => {
            const dp = deadlineParts(order.deadline)
            const est = estimateOrderRequiredDays(order)
            return (
              <span
                className={cn('inline-flex items-baseline gap-1 text-xs font-semibold tabular-nums whitespace-nowrap', getDeadlineColor(order.deadline, order))}
                title={`Muddat: ${String(order.deadline).slice(0, 10).split('-').reverse().join('.')}${bookSpecs.length > 0 ? ` · Işlab çiqariş: ~${est.workDaysRequired} iş kuni${est.innerPrintType === 'riso' ? ' (Riso tezkor)' : ''}` : ''}`}
              >
                <Clock className="w-3.5 h-3.5 shrink-0 self-center" aria-hidden="true" />
                <span>{dp.date}</span>
                {/* Shoshilinch buyurtmaning aniq soati */}
                {order.deadline_time && <span>{String(order.deadline_time).slice(0, 5)}</span>}
                <span className="text-2xs font-medium">{dp.rel}</span>
              </span>
            )
          })() : <span className="text-xs text-slate-400">Muddat yöq</span>}
          {/* Buyurtmani kim yozgan (ikki menejer, asoşçi yoki admin paneli) */}
          {order.creator?.full_name && (
            <span
              className="ml-auto inline-flex items-center gap-1 text-2xs font-medium text-slate-500 whitespace-nowrap"
              title={`Buyurtmani yozgan: ${order.creator.full_name}`}
            >
              <PenLine className="w-3 h-3 shrink-0" aria-hidden="true" />
              {creatorShort(order.creator.full_name)}
            </span>
          )}
          {/* Narx/to'lov kartada ko'rsatilmaydi — ular Moliya bo'limida. Ball — faqat admin ko'radi */}
          {kpi && (
            <span
              className="inline-flex items-center gap-1 text-2xs font-semibold text-amber-700 tabular-nums whitespace-nowrap"
              title={`KPI: ${kpi.parts.map(([t, p]) => `${kpiTrackLabel(t)} ${formatPoints(p)}`).join(' · ')}`}
              aria-label={`${formatPoints(kpi.total)} ball`}
            >
              <Star className="w-3 h-3 shrink-0 fill-amber-400 text-amber-500" aria-hidden="true" />
              {formatPoints(kpi.total)} ball
            </span>
          )}
        </div>

        {/* Muammo belgisi va Muqova/Peçat holati */}
        {(order.has_issue || (order.tracks_expected && order.tracks_expected.length > 0 && !column?.multi && currentStage !== 'cutting')) && (
          <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-xs">
            {order.has_issue && (() => {
              const topic = order.issue_topic === 'pechat' ? 'Peçat' : order.issue_topic === 'muqova' ? 'Muqova' : order.issue_topic
              const title = `Muammo: ${topic || "noma'lum"}.${onResolveIssue ? ' Bosilsa — muammo hal qilindi deb belgilanadi.' : ''}`
              const body = (
                <>
                  <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" aria-hidden="true" />
                  <span>Muammo{topic ? ` (${topic})` : ''}</span>
                </>
              )
              const cls = 'inline-flex items-center gap-1 min-h-[calc(32*var(--px))] px-2 rounded-md bg-red-100 text-red-700 font-bold border border-red-300 text-xs'
              // Hal qila oladigan rolga — haqiqiy tugma (klaviatura bilan ham), kamida 32px; boşqalarga — belgi
              return onResolveIssue ? (
                <button type="button" title={title}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => { e.stopPropagation(); onResolveIssue(order) }}
                  className={cn(cls, 'hover:bg-red-200 transition-colors')}>
                  {body}
                </button>
              ) : <span className={cls} title={title}>{body}</span>
            })()}

            {(order.tracks_expected && order.tracks_expected.length > 0 && !column?.multi && currentStage !== 'cutting') && (
              <div className="flex items-center gap-1">
                {order.tracks_expected.map((trk: string) => {
                  const status = order.track_status?.[trk] || (
                    order.has_issue && order.issue_topic === trk
                      ? 'issue'
                      : (order.tracks_done || []).includes(trk) || (order.stage && ['ready', 'delivered'].includes(order.stage))
                        ? 'done'
                        : 'pending'
                  )
                  const label = trk === 'muqova' ? 'Muqova' : trk === 'pechat' ? 'Peçat' : trk
                  return (
                    <span
                      key={trk}
                      className={cn(
                        "text-2xs px-1.5 py-0.5 rounded-md font-medium inline-flex items-center gap-1",
                        status === 'done' && "bg-emerald-50 text-emerald-700",
                        status === 'in_progress' && "bg-orange-50 text-orange-700",
                        status === 'issue' && "bg-red-50 text-red-700",
                        status === 'pending' && "bg-slate-100 text-slate-500"
                      )}
                      title={
                        status === 'done'
                          ? `${label}: Çop etilgan (Bajarildi)`
                          : status === 'in_progress'
                          ? `${label}: Jarayonda`
                          : status === 'issue'
                          ? `${label}: Xatolik aniqlangan`
                          : `${label}: Kutilmoqda`
                      }
                    >
                      {status === 'done' ? (
                        <Check className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                      ) : (
                        <span aria-hidden="true" className={cn('w-1.5 h-1.5 rounded-full',
                          status === 'in_progress' ? 'bg-orange-500' : status === 'issue' ? 'bg-red-500' : 'bg-slate-300')} />
                      )}
                      <span>{label}</span>
                    </span>
                  )
                })}
              </div>
            )}
          </div>
        )}
        {/* "Muammo bor" izohi — kim nima noto'g'ri deganini kartaning o'zida ko'rsatamiz */}
        {order.has_issue && issueNoteText(order.issue_log?.[0]?.comment) && (
          <p className="mt-1.5 rounded-lg bg-red-50 border border-red-100 px-2 py-1.5 text-[length:calc(12*var(--px))] leading-snug text-red-800 line-clamp-3"
            title={issueNoteText(order.issue_log?.[0]?.comment)}>
            {issueNoteText(order.issue_log?.[0]?.comment)}
          </p>
        )}



        {/* Begovka: muqovaga chiziladigan karishok o'lchami — texnik kartani ochmasdan ko'rinadi */}
        {column?.track === 'begovka' && (() => {
          const spec = parseSpec(bookSpecs[0])
          const mm = spec.spineMm ?? spineFromSpec(spec)
          const bg = begovkaMm(spec.coverPaper, mm)
          const fmt = (v: number | null) => (v != null ? `${String(v).replace('.', ',')} mm` : '—')
          return (
            <div className="mt-2 grid grid-cols-2 gap-1.5 text-indigo-900">
              <p className="flex flex-col rounded-lg bg-indigo-50 border border-indigo-100 px-2.5 py-1.5">
                <span className="text-xs">Karişok</span>
                <span className="text-base font-bold tabular-nums whitespace-nowrap">{fmt(mm)}</span>
              </p>
              {/* Begovka = qoğoz eni/2 + karişok/2 + 8 (lib/orders/bookSpec.ts → begovkaMm) */}
              <p className="flex flex-col rounded-lg bg-indigo-100 border border-indigo-200 px-2.5 py-1.5"
                title={bg != null ? `Begovka: qoğoz eni/2 + karişok/2 + ${BEGOVKA_OFFSET_MM}` : 'Muqova qoğozi eni nomalum — qöldan hisoblang'}>
                <span className="text-xs">Begovka</span>
                <span className="text-base font-bold tabular-nums whitespace-nowrap">{fmt(bg)}</span>
              </p>
            </div>
          )
        })()}

        {/* Juft kartaga tenglaş uçun böş joy — tugmalar ikkala ustunda bir qatorda turadi */}
        {column?.multi && column.track && <div ref={pairSpacerRef} aria-hidden="true" style={pairPad ? { height: pairPad } : undefined} />}
        {/* Ish jarayonda: pechatnik faylni yuklab olgan — kim va qachondan beri (Bajarildi bosilguncha) */}
        {column?.multi && column.track && (() => {
          const started = ((order as any).tracks_started || {}) as Record<string, { name?: string | null; at?: string } | undefined>
          const st = columnTrackDone ? undefined : started[column.track]
          // Yonma-yon kartadagi "Bosilmoqda" qatori uçun böş joy endi usePairPad orqali (umumiy tenglaş)
          if (!st?.at) return null
          const who = (st.name || '').split(/\s+/)[0]
          // Server va brauzerda bir xil (toLocale* Node'da boşqaça yozadi — gidratsiya xatosi edi): Toşkent vaqti, +5
          const time = new Date(new Date(st.at).getTime() + 5 * 3600_000).toISOString().slice(11, 16)
          return (
            <div className="mt-2 flex items-center gap-1.5 text-xs font-medium text-amber-700" title={`${st.name || ''} — ${formatDate(st.at)} ${time}`}>
              <span className="relative flex w-2 h-2" aria-hidden="true">
                <span className="absolute inline-flex w-full h-full rounded-full bg-amber-400 opacity-75 animate-ping" />
                <span className="relative inline-flex w-2 h-2 rounded-full bg-amber-500" />
              </span>
              <span>{column.stage === 'print' ? 'Bosilmoqda' : 'Jarayonda'}{who ? ` · ${who}` : ''} · {time}</span>
            </div>
          )
        })()}
        {/* Ustundagi ishni yakunlash (Bosma PDF/Muqova, Tikish, Termokley...) + pechatniklar uchun fayllar */}
        {column?.multi && column.track && (
          <div className="mt-2 flex items-center gap-1.5">
            {column.track === 'tashqi' && !columnTrackDone ? (
              // Qattiq muqova tashqi sehda yig'ilmoqda — qaytganini admin yoki menejer belgilaydi (ball yo'q)
              canManageOrder ? (
                <button
                  type="button"
                  onPointerDown={e => e.stopPropagation()}
                  onClick={e => { e.stopPropagation(); void changeTrack('tashqi', 'done') }}
                  disabled={trackBusy}
                  aria-label={`${formatOrderLabelText(order)}: tashqi sehdan qaytdi`}
                  className="flex-1 flex items-center justify-center gap-1.5 min-h-[calc(40*var(--px))] py-1.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  {trackBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />}
                  <span>Qaytdi</span>
                </button>
              ) : (
                <span className="flex-1 flex items-center justify-center min-h-[calc(40*var(--px))] text-xs font-medium text-slate-600">Tashqi sehda yiğilmoqda</span>
              )
            ) : !columnTrackDone ? (
              <button
                type="button"
                onPointerDown={e => e.stopPropagation()}
                onClick={e => { e.stopPropagation(); markTrackDone(column.track!) }}
                disabled={trackBusy}
                aria-label={`${formatOrderLabelText(order)}: ${column.title} bajarildi`}
                className="flex-1 flex items-center justify-center gap-1.5 min-h-[calc(40*var(--px))] py-1.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50"
              >
                {trackBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />}
                <span>Bajarildi</span>
              </button>
            ) : nextStage && onAdvance ? (
              // Bosqichdagi hamma ish tayyor, lekin avtomatik o'tish amalga oshmagan (masalan, tarmoq uzilgan)
              <button
                type="button"
                onPointerDown={e => e.stopPropagation()}
                onClick={e => { e.stopPropagation(); onAdvance(order) }}
                className="flex-1 flex items-center justify-center gap-1.5 min-h-[calc(40*var(--px))] py-1.5 bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 rounded-lg text-xs font-semibold transition-colors"
              >
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Keyingi bosqiçga</span>
              </button>
            ) : (
              <span className="flex-1 flex items-center justify-center gap-1.5 min-h-[calc(40*var(--px))] text-xs font-medium text-emerald-700">
                <Check className="w-3.5 h-3.5" aria-hidden="true" /> Bajarilgan
              </span>
            )}
            {column.stage === 'print' && (
              <button
                type="button"
                onPointerDown={e => e.stopPropagation()}
                onClick={e => { e.stopPropagation(); void downloadPrintFile(column.track!) }}
                disabled={downloading}
                aria-label={`${formatOrderLabelText(order)} — ${column.track === 'muqova' ? 'muqova CDR' : 'içki blok PDF'} faylini yuklab oliş`}
                title={column.track === 'muqova' ? 'Muqovaning Corel (.cdr) faylini yuklab oliş' : 'Içki blok PDF faylini yuklab oliş'}
                className="min-h-[calc(40*var(--px))] px-2.5 flex items-center gap-1 border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 rounded-lg text-xs font-medium transition-colors disabled:opacity-60"
              >
                {downloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Download className="w-3.5 h-3.5" aria-hidden="true" />}
                <span>{column.track === 'muqova' ? 'CDR' : 'PDF'}</span>
              </button>
            )}
          </div>
        )}

        {/* UV ustuni: UV xodim faylni oladi, bosgaç "Peçat qilindi" — karta Tayyorga ötadi (2026-12-07) */}
        {column?.key === 'uv' && (
          <div className="mt-2 flex items-center gap-1.5">
            {(userRole === 'uv' || canManageOrder) && onAdvance ? (
              <button
                type="button"
                onPointerDown={e => e.stopPropagation()}
                onClick={e => { e.stopPropagation(); onAdvance(order) }}
                aria-label={`${formatOrderLabelText(order)}: UV peçat qilindi`}
                className="flex-1 flex items-center justify-center gap-1.5 min-h-[calc(40*var(--px))] py-1.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 rounded-lg text-xs font-semibold transition-colors"
              >
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Peçat qilindi</span>
              </button>
            ) : (
              <span className="flex-1 flex items-center justify-center min-h-[calc(40*var(--px))] text-xs font-medium text-slate-600">UV da bosilmoqda</span>
            )}
            <button
              type="button"
              onPointerDown={e => e.stopPropagation()}
              onClick={e => { e.stopPropagation(); void downloadPrintFile('uv') }}
              disabled={downloading}
              aria-label={`${formatOrderLabelText(order)} — UV faylini yuklab oliş`}
              title="Bosiladigan faylni yuklab oliş"
              className="min-h-[calc(40*var(--px))] px-2.5 flex items-center gap-1 border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 rounded-lg text-xs font-medium transition-colors disabled:opacity-60"
            >
              {downloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Download className="w-3.5 h-3.5" aria-hidden="true" />}
              <span>Fayl</span>
            </button>
          </div>
        )}

        {/* Arxivga yuborish button for ready stage */}
        {currentStage === 'ready' && onArchive && (
          <button
            onPointerDown={e => e.stopPropagation()}
            onClick={e => { e.stopPropagation(); onArchive(order) }}
            className="mt-2 w-full min-h-[calc(40*var(--px))] flex items-center justify-center gap-1.5 py-1.5 bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-700 rounded-lg text-xs font-semibold transition-colors shadow-sm"
          >
            <Archive className="w-3.5 h-3.5 text-teal-600" />
            <span>Arxivga yuboriş</span>
          </button>
        )}
        {/* 5 kunlik avto-arxiv olib tashlandi (2026-11-26): "Tayyor"dan arxivga faqat qölda */}
        </div>
      </div>

      {/* Faqat ochilganda — har kartada yopiq oyna turmasin (taxta chizilishi yengillashadi) */}
      {showBooksModal && (
        <OrderBooksModal
          isOpen={showBooksModal}
          onClose={() => setShowBooksModal(false)}
          order={order}
        />
      )}
      {issueTrack && (
        <IssueModal
          orderLabel={formatOrderLabelText(order)}
          trackLabel={(PRINT_TRACK_LABELS as Record<string, string>)[issueTrack] || (POSTPRESS_LABELS as Record<string, string>)[issueTrack] || issueTrack}
          backToDesign={(PRINT_TRACKS as readonly string[]).includes(issueTrack)}
          onClose={() => setIssueTrack(null)}
          onSubmit={async (note) => {
            const err = await changeTrack(issueTrack, 'issue', note)
            if (!err) setIssueTrack(null)
            return err
          }}
        />
      )}
      {workersTrack && (
        <WorkersModal
          orderLabel={formatOrderLabelText(order)}
          trackLabel={(POSTPRESS_LABELS as Record<string, string>)[workersTrack] || (PRINT_TRACK_LABELS as Record<string, string>)[workersTrack] || workersTrack}
          track={workersTrack}
          maxPicked={TEAM_MAX[workersTrack]}
          countTotal={workersTrack !== 'laminatsiya' ? Number(order.quantity) || undefined : undefined}
          onClose={() => setWorkersTrack(null)}
          onSubmit={async (participants, counts) => {
            const err = await changeTrack(workersTrack, 'done', undefined, participants, counts)
            if (!err) setWorkersTrack(null)
            return err
          }}
        />
      )}
      {showFilesModal && (
        <OrderFilesModal
          isOpen={showFilesModal}
          onClose={() => setShowFilesModal(false)}
          orderId={order.id}
          orderLabel={formatOrderLabelText(order)}
          canDelete={isAdmin}
        />
      )}
    </div>
  )
})

/** Buyurtmaning ekrandagi barcha kartalari: oddiy ustunda bitta, bo'lingan bosqichda (Bosma / Bosmadan keyingi)
 *  har bir ustundagi qismi alohida ("order-card-<id>--<ustun>"). Animatsiyalar hammasiga qo'llanadi. */
function orderCardEls(orderId: string): HTMLElement[] {
  const single = document.getElementById(`order-card-${orderId}`)
  if (single) return [single]
  return Array.from(document.querySelectorAll<HTMLElement>(`[id^="order-card-${orderId}--"]`))
}
const cardBodyOf = (el: HTMLElement) => (el.querySelector('[data-card-body="true"]') || el.firstElementChild) as HTMLElement | null

/** Buyurtmani (barcha qismlari bilan) chiqish animatsiyasi bilan olib tashlaydi; karta topilmasa false */
function animateOrderExit(orderId: string, onComplete: () => void): boolean {
  const els = orderCardEls(orderId)
  if (!els.length) return false
  let left = els.length
  els.forEach((el) => animateCardExit(el, () => { if (--left === 0) onComplete() }))
  return true
}

/** Bitta karta elementi orqali — o'sha buyurtmaning BARCHA qismlarini chiqaradi */
function animateOrderExitFrom(cardEl: HTMLElement, onComplete: () => void) {
  const orderId = cardEl.id.replace('order-card-', '').split('--')[0]
  if (!animateOrderExit(orderId, onComplete)) onComplete()
}

// ── Karta taxtadan ketishi ──────────────────────────────────────────────────
// Ohista so'nadi; olib tashlangach qo'shni kartalar bo'shagan joyga silliq suriladi (FLIP)
function animateCardExit(cardContainer: HTMLElement, onComplete: () => void) {
  fadeOutCard(cardContainer, onComplete)
}


// ── Droppable column ──────────────────────────────────────────────────────────
type SortableBits = Pick<ReturnType<typeof useSortable>, 'attributes' | 'listeners' | 'setNodeRef' | 'transform' | 'transition' | 'isDragging'>
type CardProps = Omit<React.ComponentProps<typeof CardView>, 'sortable'>

/**
 * Sudrash qobig'i: useSortable shu yerda, karta mazmuni (CardView) — alohida memo (2026-12-18).
 * dnd-kit konteksti o'zgarganda (karta qo'shildi/ketdi, ustun almashdi) oldin HAR karta qayta chizilardi —
 * har o'zgarishda butun taxta 350–750 ms band bo'lardi. Endi faqat shu yupqa qobiq chiziladi; mazmun o'z qiymatlari
 * o'zgarmasa chizilmaydi.
 */
const DraggableCard = memo(function DraggableCard(props: CardProps) {
  const userRole = (useDashboardUser()?.role || '').toLowerCase()
  // CardView'dagi bilan bir xil qoida: seh xodimi, UV va dizayner (PDF buyurtmadan tashqari) kartani sudramaydi
  const floorLocked = SHOP_FLOOR_ROLES.includes(userRole) && !isSimpleFlow(props.order)
  const dragOff = floorLocked || userRole === 'uv' || (userRole === 'designer' && (props.order.stage || 'reception') !== 'reception')
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: props.sortableId ?? props.order.id,
    // Pechatnik va ishchi kartani sudrab ko'chirmaydi — ish faqat "Bajarildi" bilan yopiladi
    disabled: props.ghost || props.shadow || props.dragDisabled || dragOff,
    data: { type: 'Order', order: props.order },
  })
  const sortable = useMemo(
    () => ({ attributes, listeners, setNodeRef, transform, transition, isDragging }),
    [attributes, listeners, setNodeRef, transform, transition, isDragging],
  )
  return <CardView {...props} sortable={sortable} />
})

/**
 * Taxta oçilişida (va «orqaga» bilan qaytişda) har ustunda darhol çiziladigan KARTALAR soni — ekranga siğadigani.
 * Oldin mijoz bloklari sanalardi (6 ta), lekin BookFactory'da bir blokda 5–20 kitob: deyarli butun ustun baribir
 * birdan çizilardi (19.12: qaytiş telefonda 450–560 ms). Qolgan kartalar keyin, har ustun alohida kadrda qöşiladi.
 */
const FIRST_CARDS = 5
const fullMountQueue: Array<() => void> = []
let fullMountTimer: ReturnType<typeof setTimeout> | null = null
function drainFullMount() {
  fullMountTimer = null
  const next = fullMountQueue.shift()
  if (next) startTransition(next)
  if (fullMountQueue.length) fullMountTimer = setTimeout(drainFullMount, 16)
}
/** Ustunlar qolgan kartalarini navbat bilan oladi: bittasi bitta kadrda (hammasi bir yöla bitta og'ir commit emas) */
function queueFullMount(fn: () => void): () => void {
  fullMountQueue.push(fn)
  if (!fullMountTimer) fullMountTimer = setTimeout(drainFullMount, 0)
  return () => { const i = fullMountQueue.indexOf(fn); if (i >= 0) fullMountQueue.splice(i, 1) }
}

const DroppableColumn = memo(function DroppableColumn({
  column,
  orders,
  onStageChange,
  onAdvance,
  onArchive,
  onEditOrder,
  onCancelOrder,
  onDefect,
  onResolveIssue,
  isAdmin,
  highlightedId,
  isSingleColumn,
  stageHighlight,
  blocked,
  preview,
  collapsed,
  limit,
  showAll,
  onArchiveGroup,
  onHeaderMenu,
}: {
  column: BoardColumn
  orders: OrderWithRelations[]
  /** Admin: ustun sarlavhasida o'ng tugma — taxtani tahrirlash menyusi (nom, joy, yashirish) */
  onHeaderMenu?: (e: React.MouseEvent, columnKey: string) => void
  /** "Tayyor": mijozning barcha kitoblarini bitta tugma bilan arxivga */
  onArchiveGroup?: (orders: OrderWithRelations[]) => void
  /** Bo'sh ustun — tor chiziq (nomi tik yoziladi); karta tashlash mumkin (HOLAT.md I1) */
  collapsed?: boolean
  /** Ko'p bo'lsa — faqat oxirgi N ta mijoz kartasi, qolgani "Yana N ta" orqali (Tayyor ustuni, HOLAT.md T3) */
  limit?: number
  /** Qidiruv/belgilangan karta — cheklovsiz hammasi */
  showAll?: boolean
  onStageChange: (id: string, stage: OrderStage) => void
  onAdvance: (order: OrderWithRelations) => void
  onArchive?: (order: OrderWithRelations) => void
  onEditOrder?: (order: OrderWithRelations) => void
  onCancelOrder?: (order: OrderWithRelations) => void
  onDefect?: (order: OrderWithRelations) => void
  onResolveIssue?: (order: OrderWithRelations) => void
  isAdmin?: boolean
  highlightedId?: string | null
  isSingleColumn?: boolean
  stageHighlight?: boolean
  /** Sudralayotgan karta bu ustunga o'ta olmaydi (Corel fayli yo'q) — "qabul qiladi" ko'k chizig'i chiqmaydi */
  blocked?: boolean
  /** Bo'lingan bosqich ustida sudralayotgan buyurtma — tashlansa shu ustunga tushadi: soyasi oldindan ko'rinadi */
  preview?: OrderWithRelations | null
}) {
  const { setNodeRef, isOver } = useDroppable({ id: column.key })
  const col = column
  // Bir ustundagi bir mijozning kitoblari bitta katta kartaga birlashadi (har kitob alohida karta
  // bo'lib qoladi va alohida suriladi). Guruh ustundagi birinchi kitobi turgan joyda chiqadi.
  const blocks = useMemo(() => {
    const out: { key: string; orders: OrderWithRelations[] }[] = []
    const byKey = new Map<string, { key: string; orders: OrderWithRelations[] }>()
    for (const o of orders) {
      const gk = o.client_id || o.hashtags?.[0] || null
      if (!gk) { out.push({ key: o.id, orders: [o] }); continue }
      const existing = byKey.get(gk)
      if (existing) { existing.orders.push(o); continue }
      const block = { key: `client:${gk}`, orders: [o] }
      byKey.set(gk, block)
      out.push(block)
    }
    return out
  }, [orders])
  // "Tayyor": bir mijozning 2+ kitobi ustma-ust taxlangan dasta bo'lib turadi — bosilsa ochiladi (ochilganlar shu yerda)
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set())
  const toggleGroup = useCallback((key: string) => {
    setOpenGroups(prev => { const n = new Set(prev); if (n.has(key)) n.delete(key); else n.add(key); return n })
  }, [])
  // Ochilgan dasta sichqoncha chiqib ketgach 5 s dan keyin o'zi yig'iladi; qaytsa — taymer bekor. Karta sudralayotgan
  // bo'lsa yig'ilmaydi (sudrash tugagach sichqoncha chiqib ketgan bo'lsa — keyingi chiqishda)
  const { active: dragActive } = useDndContext()
  const dragActiveRef = useRef(dragActive)
  dragActiveRef.current = dragActive
  const closeTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const cancelAutoClose = useCallback((key: string) => {
    const t = closeTimers.current.get(key)
    if (t) { clearTimeout(t); closeTimers.current.delete(key) }
  }, [])
  const scheduleAutoClose = useCallback((key: string) => {
    cancelAutoClose(key)
    closeTimers.current.set(key, setTimeout(() => {
      closeTimers.current.delete(key)
      if (dragActiveRef.current) return
      setOpenGroups(prev => { if (!prev.has(key)) return prev; const n = new Set(prev); n.delete(key); return n })
    }, STACK_AUTOCLOSE_MS))
  }, [cancelAutoClose])
  useEffect(() => { const timers = closeTimers.current; return () => { timers.forEach(clearTimeout); timers.clear() } }, [])
  // "Tayyor": oxirgi (eng yangi) N ta mijoz kartasi ko'rinadi, eskilari "Yana N ta" tugmasi ortida — ustun har kuni o'smasin
  const [expanded, setExpanded] = useState(false)
  const limited = Boolean(limit && !showAll && !expanded && blocks.length > limit)
  const visibleBlocks = useMemo(() => (limited ? blocks.slice(blocks.length - (limit as number)) : blocks), [blocks, limited, limit])
  // Taxta oçilganda (ayniqsa «orqaga» bilan qaytganda — React uni bölmasdan, bir yöla çizadi: 0,35–0,48 s qotiş, 19.12 diagnostika)
  // avval har ustunning ekranga siğadigan birinçi kartalari çiziladi; qolganlari darhol keyin, bölib-bölib (transition) qöşiladi
  const [allMounted, setAllMounted] = useState(false)
  useEffect(() => queueFullMount(() => setAllMounted(true)), [])
  // Har blokda çiziladigan kitoblar (`shown`); blokning özi (sarlavha, soni) — doim töliq `orders` böyiça
  const shownBlocks = useMemo(() => {
    const total = visibleBlocks.reduce((n, b) => n + b.orders.length, 0)
    if (allMounted || total <= FIRST_CARDS) return visibleBlocks.map(b => ({ ...b, shown: b.orders }))
    const out: { key: string; orders: OrderWithRelations[]; shown: OrderWithRelations[] }[] = []
    let left = FIRST_CARDS
    for (const b of visibleBlocks) {
      if (left <= 0) break
      const shown = b.orders.slice(0, left)
      left -= shown.length
      out.push({ ...b, shown })
    }
    return out
  }, [visibleBlocks, allMounted])
  const hiddenCount = useMemo(
    () => (limited ? blocks.slice(0, blocks.length - visibleBlocks.length).reduce((s, b) => s + b.orders.length, 0) : 0),
    [blocks, limited, visibleBlocks.length]
  )
  // Soyalar (bosilib bo'lgan qism) ham ro'yxatda — joyini egallaydi, lekin sanoqqa kirmaydi va sudralmaydi
  const shadowCount = useMemo(() => orders.filter(o => isPrintShadow(column, o)).length, [orders, column])
  const workCount = orders.length - shadowCount
  const orderIds = useMemo(
    () => visibleBlocks.flatMap(b => b.orders).map(o => (
      isPrintShadow(column, o) ? `${o.id}${MULTI_ID_SEP}${column.key}${MULTI_ID_SEP}shadow`
        : column.multi ? `${o.id}${MULTI_ID_SEP}${column.key}` : o.id
    )),
    [visibleBlocks, column]
  )
  const renderCard = (order: OrderWithRelations, inGroup = false) => isPrintShadow(column, order) ? (
    <DraggableCard
      key={order.id}
      shadow
      inGroup={inGroup}
      sortableId={`${order.id}${MULTI_ID_SEP}${column.key}${MULTI_ID_SEP}shadow`}
      column={column}
      order={order}
      onStageChange={onStageChange}
      onAdvance={onAdvance}
      isAdmin={isAdmin}
    />
  ) : (
    <DraggableCard
      key={order.id}
      inGroup={inGroup}
      sortableId={column.multi ? `${order.id}${MULTI_ID_SEP}${column.key}` : undefined}
      // Bo'lingan karta ham sudraladi — butun buyurtma ko'chadi, qolgan qismlari unga yig'iladi
      dragDisabled={false}
      column={column}
      order={order}
      onStageChange={onStageChange}
      onAdvance={onAdvance}
      onArchive={onArchive}
      onEditOrder={onEditOrder}
      onCancelOrder={onCancelOrder}
      onDefect={onDefect}
      onResolveIssue={onResolveIssue}
      isAdmin={isAdmin}
      isHighlighted={highlightedId === order.id}
    />
  )

  // Juft ustunlar (Bosma PDF | Bosma Muqova, bosmadan keyingi ishlar) birga aylanadi: bitta buyurtmaning qismlari
  // yonma-yon turadi (usePairPad tekislagan qatorlar buzilmasin)
  // Faqat Bosma (PDF | Muqova) birga aylanadi; bosmadan keyingi ishlar ustunlari — har biri o'zicha (egasi so'radi)
  const syncScroll = column.multi && column.stage === 'print'
  const onBodyScroll = syncScroll ? (e: React.UIEvent<HTMLDivElement>) => syncStageScroll(column.stage, e.currentTarget) : undefined
  // G'ildirak va g'ildirakni bosib surish — ikkala ustun bitta kadrda birga (components/orders/stageScroll.ts)
  const bodyRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = bodyRef.current
    if (!syncScroll || !el) return
    return attachStageScroll(el, column.stage)
  }, [syncScroll, column.stage, collapsed])

  // Bo'sh ustun — tor chiziq: taxta eni behuda band bo'lmaydi. Karta shu chiziqqa tashlansa ham qabul qilinadi
  if (collapsed) {
    return (
      <div
        ref={setNodeRef}
        id={`kanban-column-${column.key}`}
        aria-label={`${column.title}: böş`}
        title={`${column.title} — böş`}
        onContextMenu={onHeaderMenu ? (e) => onHeaderMenu(e, column.key) : undefined}
        className={cn(
          'flex-none w-14 max-sm:w-11 flex flex-col items-center gap-3 py-3 snap-start',
          col.color,
          'kanban-glass-col rounded-2xl transition-[box-shadow,background-color] duration-200',
          !blocked && (isOver || stageHighlight) && 'ring-2 ring-blue-400 ring-offset-1'
        )}
      >
        <span className="bg-white/70 w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center ring-1 ring-white/80 text-slate-500" aria-hidden="true">0</span>
        <h3 className={cn('font-bold text-sm whitespace-nowrap [writing-mode:vertical-rl] rotate-180', col.header)}>{col.title}</h3>
      </div>
    )
  }

  return (
    <div
      ref={setNodeRef}
      id={`kanban-column-${column.key}`}
      aria-label={`${column.title}: ${workCount} ta buyurtma`}
      className={cn(
        // Kartalar kengroq — kitob nomi, texnik teglar va muddat qisilib qolmasin.
        // min-h-0: ustun taxta balandligidan oshmaydi — kartalar ustun ICHIDA aylanadi (HOLAT.md I1)
        // Telefonda ustun ekran enida (yonidagisi biroz ko'rinadi) — surilganda ustunma-ustun to'xtaydi
        "flex-1 min-w-[calc(288*var(--px))] w-[calc(288*var(--px))] max-sm:min-w-[calc(100vw-4.5rem)] max-sm:w-[calc(100vw-4.5rem)] min-h-0 flex flex-col snap-start scroll-ml-3",
        isSingleColumn && "max-w-md",
        col.color,
        "kanban-glass-col rounded-2xl p-3 pr-1.5 transition-[box-shadow,background-color] duration-200",
        // Bo'lingan bosqich ustiga sudralganda shu bosqichning BARCHA ustunlari birga yonadi (buyurtma hammasiga tushadi)
        !blocked && (isOver || stageHighlight) && "ring-2 ring-blue-400 ring-offset-1"
      )}
    >
      {/* Sarlavha aylanmaydi — kartalar ostida suriladi, ustun nomi va soni doim ko'rinadi */}
      <div className="flex justify-between items-center mb-3 pr-1.5 shrink-0"
        onContextMenu={onHeaderMenu ? (e) => onHeaderMenu(e, column.key) : undefined}>
        <div className="min-w-0">
          <h3 className={`font-bold text-sm truncate ${col.header}`}>{col.title}</h3>
        </div>
        <span className="bg-white/70 px-2.5 py-1 rounded-full text-xs font-bold shrink-0 ring-1 ring-white/80" aria-label={`${workCount} ta buyurtma`}>
          {workCount}
        </span>
      </div>
      <div
        ref={bodyRef}
        data-stage-scroll={syncScroll ? column.stage : undefined}
        onScroll={onBodyScroll}
        className="kanban-col-body space-y-2 min-h-[calc(100*var(--px))] flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain pr-1.5"
      >
        {preview && (
          <div className="mb-2">
            <DraggableCard
              ghost
              sortableId={`${preview.id}${MULTI_ID_SEP}${column.key}${MULTI_ID_SEP}ghost`}
              column={column}
              order={preview}
              onStageChange={onStageChange}
              onAdvance={onAdvance}
              isAdmin={isAdmin}
            />
          </div>
        )}
        <SortableContext id={column.key} items={orderIds} strategy={verticalListSortingStrategy}>
          {orders.length === 0 ? (preview ? null : (
            <div className="h-24 border-2 border-dashed border-gray-300/60 rounded-xl flex items-center justify-center text-xs text-slate-500 font-medium">
              Böş
            </div>
          )) : (
            shownBlocks.map(block => {
              // Mijoz kartasi (avatar + nom + muddat) har doim — kitob bitta bo'lsa ham.
              // Faqat mijozi umuman yo'q buyurtma oddiy karta bo'lib qoladi.
              // Ko'rinmayotgan kartalar chizilmaydi (content-visibility) — juft ustunlarda ham (bosma, seh: kartalarning
              // asosiy qismi shu yerda). usePairPad chizilmay turgan kartani ölçamaydi — oxirgi ölçangan böyi qoladi
              if (!block.key.startsWith('client:')) {
                const card = renderCard(block.orders[0], false)
                return <div key={block.key} className="kanban-lazy">{card}</div>
              }
              const first = block.orders[0]
              // Katta karta muddati — kitoblarning ENG YAQIN muddati (ishçilar uçun eng şoşilinçi kitob)
              const maxDeadline = block.orders.reduce<string | null>(
                (m, o) => (o.deadline && (!m || new Date(o.deadline) < new Date(m)) ? o.deadline : m),
                null
              )
              const label = formatClientLabel(first.client, first.hashtags?.[0] || '—')
              // Bosh harflar: "#Abduhalil0139" → "AB", "Ali Valiyev" → "AV"
              // faqat harflar (raqamlar avatarda chiroyli emas): "#M0035M" → "MM", "#Asliddin_Sharapov0195" → "AS"
              const words = label.replace(/^[#@]/, '').split(/[\s—_-]+/).map((w) => w.replace(/[0-9_#@.,:;!?()'"ʻʼ‘’-]+/g, '')).filter(Boolean)
              const initials = (words.length > 1 ? words[0][0] + words[1][0] : (words[0] || '?').slice(0, 2)).toUpperCase()
              const totalCopies = block.orders.reduce((s, o) => s + (Number(o.quantity) || 0), 0)
              const dp = maxDeadline ? deadlineParts(maxDeadline) : null
              // Dasta: faqat "Tayyor"da, 2+ kitob. Qidiruv/belgilangan karta (ticker, havola) bo'lsa — ochiq
              const stackable = column.stage === 'ready' && block.orders.length > 1
              const stacked = stackable && !openGroups.has(block.key) && !showAll
                && !block.orders.some(o => o.id === highlightedId)
              return (
                <section
                  key={block.key}
                  aria-label={`${label}: ${block.orders.length} ta ${itemWord()}`}
                  onMouseLeave={stackable && openGroups.has(block.key) ? () => scheduleAutoClose(block.key) : undefined}
                  onMouseEnter={stackable ? () => cancelAutoClose(block.key) : undefined}
                  className={cn('rounded-2xl border border-white/60 bg-white/30 p-1.5 space-y-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] kanban-lazy')}
                >
                  {/* Mijoz sarlavhasi — ichki kartalarda mijoz nomi takrorlanmaydi */}
                  <header className="flex items-start gap-2 px-1 pt-0.5 pb-0.5">
                    <span aria-hidden="true" className="w-8 h-8 shrink-0 rounded-full bg-slate-900 text-white text-2xs font-bold flex items-center justify-center tracking-wide">
                      {initials}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900 truncate leading-tight" title={label}>{label}</p>
                      <div className="mt-1 flex items-center justify-between gap-2 text-2xs leading-tight tabular-nums">
                        <span className="text-slate-500 whitespace-nowrap">{block.orders.length} {itemWord()} · {totalCopies} {copyWord()}</span>
                        {dp && (
                          <span
                            title={`Eng yaqin muddat: ${String(maxDeadline).slice(0, 10).split('-').reverse().join('.')} — ${dp.rel}`}
                            className={cn('inline-flex items-center gap-0.5 font-semibold whitespace-nowrap',
                              getDeadlineColor(maxDeadline!, { ...first, deadline: maxDeadline }))}
                          >
                            <Clock className="w-3 h-3" aria-hidden="true" />{dp.date}
                          </span>
                        )}
                      </div>
                    </div>
                    {stackable && !stacked && (
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); toggleGroup(block.key) }}
                        title="Kitoblarni bitta dastaga yiğiş"
                        className="shrink-0 h-8 px-2 -mr-0.5 rounded-lg text-2xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-white/70 inline-flex items-center gap-0.5 transition-colors"
                      >
                        <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" /> Yiğiş
                      </button>
                    )}
                  </header>
                  {stacked ? (
                    // Ustma-ust dasta: ustida birinchi kitob, ortida varaqlar. Butun dasta bitta tugma — bosilsa ochiladi.
                    // Ichki karta bosilmaydi/sudralmaydi (inert) — avval dastani ochish kerak
                    <div
                      role="button"
                      tabIndex={0}
                      aria-expanded={false}
                      aria-label={`${label}: ${block.orders.length} ta ${itemWord()} — hammasini körsatiş`}
                      onClick={(e) => { e.stopPropagation(); toggleGroup(block.key) }}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleGroup(block.key) } }}
                      className="group/stack relative block w-full pb-12 cursor-pointer rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                    >
                      {block.orders.length > 2 && (
                        <span aria-hidden="true" className="absolute inset-x-5 top-4 bottom-[calc(32*var(--px))] rounded-xl bg-white/70 ring-1 ring-slate-300/70 shadow-sm" />
                      )}
                      <span aria-hidden="true" className="absolute inset-x-2.5 top-2 bottom-[calc(40*var(--px))] rounded-xl bg-white/90 ring-1 ring-slate-300/70 shadow-sm transition-transform duration-200 group-hover/stack:translate-y-0.5" />
                      <div className="relative pointer-events-none select-none transition-transform duration-200 group-hover/stack:-translate-y-0.5" inert>
                        {renderCard(first, true)}
                      </div>
                      <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-7 flex items-end justify-center gap-1 text-2xs font-semibold text-slate-600 group-hover/stack:text-slate-900">
                        <ChevronDown className="w-3.5 h-3.5" /> Yana {block.orders.length - 1} ta {itemWord()} — oçiş
                      </span>
                    </div>
                  ) : stackable ? (
                    // Ochilgan dasta: birinchi kitob joyida, qolganlari ostidan silliq ochiladi (motion, balandlik + shaffoflik)
                    renderCard(first, true)
                  ) : block.shown.map((o) => renderCard(o, true))}
                  {stackable && (
                    <AnimatePresence initial={false}>
                      {!stacked && (
                        <m.div
                          key="rest"
                          className="overflow-hidden space-y-1.5 !mt-0"
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1, transition: STACK_OPEN_T }}
                          exit={{ height: 0, opacity: 0, transition: STACK_CLOSE_T }}
                        >
                          {/* Ichki bo'shliq — section'ning space-y-1.5 o'rniga (overflow-hidden ichida yo'qolmasin) */}
                          <div className="pt-1.5 space-y-1.5">{block.orders.slice(1).map((o) => renderCard(o, true))}</div>
                        </m.div>
                      )}
                    </AnimatePresence>
                  )}
                  {/* Tayyor: mijozning barcha kitoblari bitta bosishda arxivga (har kitobning o'z tugmasi ham qoladi) */}
                  {column.stage === 'ready' && onArchiveGroup && block.orders.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onArchiveGroup(block.orders) }}
                      className="w-full h-9 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                      Hammasini arxivga ({block.orders.length} ta {itemWord()})
                    </button>
                  )}
                </section>
              )
            })
          )}
        </SortableContext>
        {limited && (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="w-full h-10 rounded-xl border border-dashed border-slate-300/80 bg-white/40 hover:bg-white/70 text-sm font-medium text-slate-600 transition-colors"
          >
            Yana {hiddenCount} ta eskiroq buyurtma
          </button>
        )}
        {expanded && limit && blocks.length > limit && !showAll && (
          <button
            type="button"
            onClick={() => setExpanded(false)}
            className="w-full h-9 rounded-xl text-xs font-medium text-slate-500 hover:bg-white/50 transition-colors"
          >
            Faqat oxirgi {limit} tasini körsatiş
          </button>
        )}
      </div>
    </div>
  )
})

// ── Reordering helper ────────────────────────────────────────────────────────
function reorderOrdersList(
  prevOrders: OrderWithRelations[],
  activeOrderId: string,
  overId: string,
  overStage: OrderStage,
  isBelow: boolean
): OrderWithRelations[] {
  const activeOrder = prevOrders.find(o => o.id === activeOrderId)
  if (!activeOrder) return prevOrders

  const remaining = prevOrders.filter(o => o.id !== activeOrderId)
  const updatedActive: OrderWithRelations = {
    ...activeOrder,
    stage: overStage
  }

  const overCardIndex = remaining.findIndex(o => o.id === overId)

  let insertIndex: number

  if (overCardIndex !== -1) {
    // overId is an existing card in remaining
    insertIndex = isBelow ? overCardIndex + 1 : overCardIndex
  } else {
    // overId is the column container or an empty area
    const stageCards = remaining.filter(o => (o.stage || 'design') === overStage)
    if (stageCards.length === 0) {
      insertIndex = remaining.length
    } else if (!isBelow) {
      // Place at the top of this column (before the first card of overStage)
      const firstCardIndex = remaining.findIndex(o => o.id === stageCards[0].id)
      insertIndex = firstCardIndex >= 0 ? firstCardIndex : 0
    } else {
      // Place at the bottom of this column (after the last card of overStage)
      const lastCardIndex = remaining.findIndex(o => o.id === stageCards[stageCards.length - 1].id)
      insertIndex = lastCardIndex >= 0 ? lastCardIndex + 1 : remaining.length
    }
  }

  const nextOrders = [...remaining]
  insertIndex = Math.max(0, Math.min(insertIndex, nextOrders.length))
  nextOrders.splice(insertIndex, 0, updatedActive)

  // Prevent re-render if the order of IDs and stages has not changed
  if (
    nextOrders.length === prevOrders.length &&
    prevOrders.every((item, i) => item.id === nextOrders[i].id && item.stage === nextOrders[i].stage)
  ) {
    return prevOrders
  }

  return nextOrders
}

// ── Qayta chizilishni kamaytirish ────────────────────────────────────────────
/**
 * Serverdan kelgan yangi ro'yxatda o'zgarmagan buyurtmalar uchun ESKI obyektni qaytaradi.
 * Shunda `memo` kartalar o'zgarmagan bo'lsa qayta chizilmaydi (oldin har yangilashda butun taxta chizilardi).
 */
/**
 * Fondan kelgan yangilanish (qayta yuklash, boshqa xodimning o'zgarishi): taxta bölib-bölib çiziladi (transition) —
 * telefonda bitta yangilanish 200–350 ms, ba'zan 1 s brauzerni band qilardi va bosiş kutib qolardi (19.12 diagnostika).
 * Xodimning öz harakati (sudraş, tugma) — avvalgidek darhol.
 */
const bg = (fn: () => void) => startTransition(fn)
/** Serverdan kelgan kiçik sozlama avvalgisi bilan bir xilmi (bir xil bölsa taxta qayta çizilmaydi) */
const sameJson = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)

function shareUnchanged(prev: OrderWithRelations[], next: OrderWithRelations[]): OrderWithRelations[] {
  if (prev.length === 0) return next
  const byId = new Map(prev.map((o) => [o.id, o]))
  return next.map((n) => {
    const p = byId.get(n.id)
    return p && JSON.stringify(p) === JSON.stringify(n) ? p : n
  })
}

const EMPTY_ORDERS: OrderWithRelations[] = []
/** "Tayyor" ustunida birdaniga ko'rinadigan mijoz kartalari soni (eng yangilari); qolgani "Yana N ta" ortida */
const READY_VISIBLE_LIMIT = 5

/** Massiv elementlari (obyekt identifikatori bo'yicha) bir xil bo'lsa — eski massiv qaytadi */
function sameItems<T>(a: T[] | undefined, b: T[]): boolean {
  return Boolean(a) && a!.length === b.length && a!.every((x, i) => x === b[i])
}

// ── Main page ─────────────────────────────────────────────────────────────────
function OrdersPageContent() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const highlightParam = searchParams.get('highlight')
  const [highlightedId, setHighlightedId] = useState<string | null>(null)

  // Pechatnik va ishchi Arxivni ko'rmaydi: ?tab=archive bo'lsa ham Buyurtmalar ochiladi
  const noArchive = ['printer', 'worker'].includes((useDashboardUser()?.role || '').toLowerCase())
  const tabParam = searchParams.get('tab')
  const initialTab: 'orders' | 'production' | 'archive' =
    (tabParam === 'mapping' || tabParam === 'production')
      ? 'orders' /* Mapping vaqtincha Sozlamalarda */
      : tabParam === 'archive' && !noArchive
        ? 'archive'
        : 'orders'

  const [activeTab, setActiveTab] = useState<'orders' | 'production' | 'archive'>(initialTab)
  const [visitedTabs, setVisitedTabs] = useState<Set<string>>(() => new Set([initialTab]))
  const [archiveSearch, setArchiveSearch] = useState('')
  const [archiveStatusFilter, setArchiveStatusFilter] = usePersistentState<'archived' | 'cancelled' | 'all'>('archive.status', 'archived')
  const [archiveCounts, setArchiveCounts] = useState<{ archived: number; cancelled: number; total: number }>({
    archived: 0,
    cancelled: 0,
    total: 0
  })

  // Tab allaqachon ochilgan bo'lsa — o'sha Set qaytadi (yangi Set — ortiqcha qayta chizish edi)
  const markVisited = useCallback((tab: string) => {
    setVisitedTabs(prev => (prev.has(tab) ? prev : new Set(prev).add(tab)))
  }, [])
  const handleTabChange = useCallback((newTab: 'orders' | 'production' | 'archive') => {
    // Kanban katta — tab almashinuvi "o'tish" sifatida chiziladi: ish bo'laklarga bo'linadi, sahifa qotmaydi.
    // Oldin bitta bosish sahifani 3 marta to'liq qayta chizardi (~0,4 s qotish)
    startTransition(() => {
      setActiveTab(newTab)
      markVisited(newTab)
    })
    const base = window.location.pathname
    const url = newTab === 'orders' ? base : `${base}?tab=${newTab === 'production' ? 'mapping' : newTab}`
    // pushState: brauzerning "Orqaga" tugmasi Arxivdan taxtaga qaytaradi (popstate quyida). Bir xil manzil — yozilmaydi
    if (window.location.pathname + window.location.search !== url) window.history.pushState(null, '', url)
  }, [markVisited])

  useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search)
      const tab = params.get('tab')
      const resolved: 'orders' | 'production' | 'archive' =
        (tab === 'mapping' || tab === 'production') ? 'orders' /* Mapping vaqtincha Sozlamalarda */ :
        tab === 'archive' && !noArchive ? 'archive' : 'orders'
      setActiveTab(resolved)
      markVisited(resolved)
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [markVisited])

  useEffect(() => {
    const currentTabParam = searchParams.get('tab')
    const resolved: 'orders' | 'production' | 'archive' =
      (currentTabParam === 'mapping' || currentTabParam === 'production') ? 'orders' /* Mapping vaqtincha Sozlamalarda */ :
      currentTabParam === 'archive' && !noArchive ? 'archive' : 'orders'
    // Tab bosilganda URL ham o'zgaradi va bu effekt yana ishlaydi — holat bir xil bo'lsa React chizmaydi
    setActiveTab(resolved)
    markVisited(resolved)
  }, [searchParams]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (highlightParam) {
      setHighlightedId(highlightParam)
      const timer = setTimeout(() => {
        setHighlightedId(null)
      }, 2500)
      return () => clearTimeout(timer)
    }
  }, [highlightParam])

  // Serverda tayyorlangan birinchi ma'lumot (dashboard/page.tsx) — bo'lsa kartalar darhol chiqadi, spinner yo'q
  const initialBoard = useInitialBoard()
  const [orders, setOrders] = useState<OrderWithRelations[]>(() => applyPendingMoves((initialBoard?.orders as OrderWithRelations[]) || []))
  // fetchOrders ichida oldingi holatni (bosqichlarni) o'qish uchun
  const ordersRef = useRef<OrderWithRelations[]>(orders)
  useEffect(() => { ordersRef.current = orders }, [orders])
  const [loading, setLoading] = useState(!initialBoard)
  // Taxtani yuklab bölmadi — böş ustunlar örniga xato va "Qayta uriniş" körinadi
  const [loadErr, setLoadErr] = useState('')

  // Muqova kichik rasmlari — buyurtmalar so'rovining ichida keladi (alohida so'rov yo'q).
  // Yangi muqova yuklanganda buyurtmalar qayta o'qiladi.
  // Xarita faqat biror muqova haqiqatan o'zgarganda yangilanadi — aks holda kontekst o'qiydigan
  // barcha kartalar har buyurtma o'zgarishida qayta chizilardi
  const coverPreviewsRef = useRef<Record<string, string>>({})
  const coverPreviews = useMemo(() => {
    const next = previewsFromOrders(orders)
    const prev = coverPreviewsRef.current
    const keys = Object.keys(next)
    if (keys.length === Object.keys(prev).length && keys.every((k) => prev[k] === next[k])) return prev
    coverPreviewsRef.current = next
    return next
  }, [orders])
  const innerPreviewsRef = useRef<Record<string, string>>({})
  const innerPreviews = useMemo(() => {
    const next = innerPreviewsFromOrders(orders as any)
    const prev = innerPreviewsRef.current
    const keys = Object.keys(next)
    if (keys.length === Object.keys(prev).length && keys.every((k) => prev[k] === next[k])) return prev
    innerPreviewsRef.current = next
    return next
  }, [orders])
  // Kichik rasmlar havolalari — bitta so'rovda (har rasm uchun alohida server chaqiruvi emas, HOLAT.md T10).
  // Yangi rasm paydo bo'lsa faqat yangilari so'raladi; havola oynasi tugashidan oldin hammasi yangilanadi
  const [previewUrls, setPreviewUrls] = useState<Record<string, string | null>>({})
  const previewUrlsRef = useRef(previewUrls)
  previewUrlsRef.current = previewUrls
  const previewRenewTimer = useRef<number | undefined>(undefined)
  const fetchPreviewUrls = useCallback(async (ids: string[]) => {
    let got: Record<string, string> = {}
    let freshFor = 0
    let ok = false
    try {
      const r = await fetch('/api/files/inline-urls', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }), cache: 'no-store',
      })
      if (r.ok) { const j = await r.json(); got = j.urls || {}; freshFor = Number(j.freshFor) || 0; ok = true }
    } catch { /* tarmoq — eski yo'l (/api/files/:id) ishlatiladi */ }
    bg(() => setPreviewUrls((prev) => {
      const next = { ...prev }
      // Javob kelmasa — null (eski yo'l); kelgan bo'lsa, lekin havola yo'q — ham null
      for (const id of ids) next[id] = got[id] ?? (ok || !(id in prev) ? null : prev[id])
      return next
    }))
    // Havola oynasi tugashiga 5 daqiqa qolganda — hammasi yangilanadi (eski havola o'rniga yangisi, rasm bir marta qayta yuklanadi)
    if (freshFor > 600) {
      window.clearTimeout(previewRenewTimer.current)
      previewRenewTimer.current = window.setTimeout(() => {
        const ids = Object.keys(previewUrlsRef.current)
        if (ids.length) void fetchPreviewUrls(ids)
      }, (freshFor - 300) * 1000)
    }
  }, [])
  useEffect(() => {
    const all = Array.from(new Set([...Object.values(coverPreviews), ...Object.values(innerPreviews)]))
    const missing = all.filter((id) => !(id in previewUrlsRef.current))
    if (!missing.length) return
    const t = setTimeout(() => { void fetchPreviewUrls(missing) }, 120)
    return () => clearTimeout(t)
  }, [coverPreviews, innerPreviews, fetchPreviewUrls])
  useEffect(() => () => window.clearTimeout(previewRenewTimer.current), [])
  // Eski buyurtmalar (PDF oldin yuklangan, 1-bet rasmi yo'q): bir marta, fonda, ketma-ket yasaladi.
  // Faqat bosma va bosmadan keyingi bosqichdagilar; seh xodimlari kompyuterida emas (kuchsiz bo'lishi mumkin)
  // Oynalar va Arxiv bölaklari — taxta çizilgandan keyin, brauzer böş paytida (birinçi yuklaşga xalal bermaydi)
  useEffect(() => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void }
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(preloadBoardChunks, { timeout: 5000 })
      return () => w.cancelIdleCallback?.(id)
    }
    const t = window.setTimeout(preloadBoardChunks, 2500)
    return () => window.clearTimeout(t)
  }, [])
  const innerBackfillDone = useRef<Set<string>>(new Set())
  const backfillRole = (useDashboardUser()?.role || '').toLowerCase()
  // Rasmi yöq buyurtmalar röyxati — faqat TARKIBI özgarganda yangilanadi. Oldin effekt butun `orders`ga bog'liq edi:
  // ish vaqtida har realtime yangilaniş (sudraş, «Bosilmoqda»...) kutiş taymerini bekor qilardi va rasm hech qaçon
  // yasalmasdi — Bosma kartalarida içki blok örniga muqova turardi (19.12: ORD-381, 395, 400, 401, 404)
  const innerTodoKey = useMemo(() => orders
    .filter((o: any) => ['print', 'cutting'].includes(o.stage || '') && !o.inner?.[0] && o.pdfs?.[0])
    .map((o: any) => `${o.id}:${o.pdfs[0].id}`).join(','), [orders])
  // Kompyuterda bosmaçi ham yasaydi (taxtani eng köp şular oçadi); telefonda — yöq (PDF çiziş og'ir)
  const backfillAllowed = ['admin', 'manager', 'sales', 'designer'].includes(backfillRole)
    || (backfillRole === 'printer' && typeof window !== 'undefined' && !window.matchMedia?.('(pointer: coarse)').matches)
  useEffect(() => {
    if (!backfillAllowed || !innerTodoKey) return
    const todo = ordersRef.current.filter((o: any) => ['print', 'cutting'].includes(o.stage || '') && !o.inner?.[0] && o.pdfs?.[0] && !innerBackfillDone.current.has(o.id))
    if (!todo.length) return
    let cancelled = false
    // Brauzer bo'sh paytini kutish: PDF'ni chizish asosiy oqimni band qiladi — foydalanuvchi bosayotgan/aylantirayotgan
    // paytda emas, tinch paytda, bittadan (HOLAT.md T12)
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }
    const idle = () => new Promise<void>((res) => (w.requestIdleCallback ? w.requestIdleCallback(() => res(), { timeout: 8000 }) : setTimeout(res, 1500)))
    const t = setTimeout(async () => {
      cleanupInnerBackfillKeys()
      for (const o of todo as any[]) {
        if (cancelled) return
        await idle()
        if (cancelled || document.hidden) return
        innerBackfillDone.current.add(o.id)
        // Boshqa vkladka/kompyuter shu payt yasayotgan bo'lsa — takrorlanmasin (10 daqiqa); yasab bo'lmagan PDF — 1 kun so'ralmaydi
        const key = `pf-inner-${o.id}`
        try {
          const v = localStorage.getItem(key) || ''
          const at = Number(v.replace(/^fail:/, ''))
          if (at && Date.now() - at < (v.startsWith('fail:') ? 86_400_000 : 600_000)) continue
          localStorage.setItem(key, String(Date.now()))
        } catch { /* ignore */ }
        let ok = false
        try { ok = await backfillInnerPreview(o.id, o.pdfs[0]) } catch { /* keyingisi */ }
        if (ok) window.dispatchEvent(new CustomEvent('cover-preview-updated', { detail: { orderId: o.id } }))
        else { try { localStorage.setItem(key, `fail:${Date.now()}`) } catch { /* ignore */ } }
      }
    }, 4000)
    return () => { cancelled = true; clearTimeout(t) }
  }, [innerTodoKey, backfillAllowed])
  useEffect(() => {
    // Yangi rasm faqat bitta buyurtmaga tegishli — faqat o'sha buyurtma qayta o'qiladi (oldin butun taxta so'ralardi)
    const onUpdated = (e: Event) => {
      const id = (e as CustomEvent<{ orderId?: string }>).detail?.orderId
      if (id) scheduleOrderRefresh(id, 300)
      else fetchOrders(false)
    }
    window.addEventListener('cover-preview-updated', onUpdated)
    return () => window.removeEventListener('cover-preview-updated', onUpdated)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [searchQuery, setSearchQuery] = useState('')
  // B2B / B2C filtri: bo'sh yoki ikkalasi — hamma buyurtmalar
  // Eslab qolinadi (boşqa sahifadan qaytganda ham) — xotirada massiv, işlatilişda Set
  const [segmentList, setSegmentList] = usePersistentState<('b2b' | 'b2c')[]>('kanban.segment', [])
  const segmentFilter = useMemo(() => new Set(segmentList), [segmentList])
  const toggleSegment = (s: 'b2b' | 'b2c') =>
    setSegmentList(prev => (prev.includes(s) ? prev.filter(x => x !== s) : [...prev, s]))
  // Ustun ičidagi tartib: muddat böyiça yoki buyurtma raqami böyiça (avvalgi holat). Hamma xodimga, eslab qolinadi (2026-12-15)
  const [boardSort, setBoardSort] = usePersistentState<BoardSort>('kanban.sort', 'number',
    (v): v is BoardSort => v === 'deadline' || v === 'number')
  // Taxta: asosiy yönaliş yoki UV pechat (2026-12-07). Admin va menejer almaştiradi, UV xodim — doim UV, qolganlar — asosiy.
  // Asosiy yönaliş nomi (masalan «Zavod») — kompaniya sozlamasidan
  const [lineChoice, setLineChoice] = usePersistentState<'main' | 'uv'>('kanban.line', 'main',
    (v): v is 'main' | 'uv' => v === 'main' || v === 'uv')
  const { mainLineName } = useCompanyConfig()
  // Riso / Epson filtri (Bosma bosqiçi). Profilga saqlanadi (/api/user/prefs → user_metadata.print_printers):
  // boşqa kompyuter yoki telefonda ham şu tanlov. Brauzerdagi nusxa — sahifa oçilganda darhol körinişi uçun.
  const [printerList, setPrinterList] = usePersistentState<PrinterKey[]>('kanban.printers', ['riso', 'epson'],
    (v): v is PrinterKey[] => Array.isArray(v) && v.length > 0 && v.every(x => x === 'riso' || x === 'epson'))
  const printerFilter = useMemo(() => new Set(printerList), [printerList])
  // Profildagi tanlov sahifa bilan birga keladi (layout → useDashboardUser) — alohida so'rov yo'q.
  // Faqat eski server javobida bo'lmasa so'raladi
  const serverPrinters = useDashboardUser()?.printPrinters
  useEffect(() => {
    // Server qiymati faqat sahifa to'liq ochilgandagi birinchi marta: layout bo'limlar orasida qayta kelmaydi,
    // shuning uchun keyingi ochilishlarda u eski bo'lishi mumkin (o'zgartirilgan tanlov brauzer nusxasida turadi)
    if (printersSynced) return
    printersSynced = true
    if (serverPrinters?.length) { setPrinterList(serverPrinters as PrinterKey[]); return }
    let alive = true
    fetch('/api/user/prefs').then(r => (r.ok ? r.json() : null)).then((j) => {
      const list = (j?.printPrinters || []) as PrinterKey[]
      if (alive && list.length > 0) setPrinterList(list)
    }).catch(() => { /* tarmoq xatosi — brauzerdagi nusxa qoladi */ })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setPrinterList, serverPrinters?.join(',')])
  const togglePrinter = (p: PrinterKey) => {
    const next = printerFilter.has(p) ? printerList.filter(x => x !== p) : [...printerList, p]
    if (next.length === 0) return // kamida bittasi majburiy
    printersSynced = true
    setPrinterList(next)
    void fetch('/api/user/prefs', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ printPrinters: next }),
    }).catch(() => { /* keyingi oçilişda brauzerdagi nusxa ișlatiladi */ })
  }
  const [activeId, setActiveId] = useState<string | null>(null)
  // Sudralayotgan karta ustida turgan bo'lingan bosqich (uning hamma ustunlari yonadi)
  const [hoverMultiStage, setHoverMultiStage] = useState<OrderStage | null>(null)
  // Oddiy (bitta ustunli) bosqich ustida sudralmoqda — ustun yonadi. Karta sudrash paytida ro'yxatga ko'chirilmaydi
  // (har ustun o'tishida butun taxta qayta tartiblanardi — HOLAT.md T16); bosqich faqat tashlanganda o'zgaradi
  const [hoverStage, setHoverStage] = useState<OrderStage | null>(null)
  // Admin: kartani aniq USTUNGA köçiradi (Tikiş, Termokley ...) — faqat shu ustun yonadi
  const [hoverColumn, setHoverColumn] = useState<string | null>(null)

  // Corel fayli yo'q buyurtma bosmaga sudralganda — ekran tepasida sariq ogohlantirish (pastga sirpanib chiqadi)
  // nonce — har yangi urinishda "silkinish" animatsiyasi qaytadan o'ynashi uchun
  const [corelWarn, setCorelWarn] = useState<{ label: string; stage: OrderStage; nonce: number } | null>(null)
  const corelWarnTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** Oxirgi dragOver bloklangan ustun ustida bo'lganmi (tashlash shunga qarab "joyida qoladi") */
  const blockedHoverRef = useRef(false)
  const hideCorelWarningSoon = useCallback((ms: number) => {
    if (corelWarnTimer.current) clearTimeout(corelWarnTimer.current)
    // Chiqib ketish animatsiyasini AnimatePresence o'zi o'ynaydi
    corelWarnTimer.current = setTimeout(() => setCorelWarn(null), ms)
  }, [])
  const showCorelWarning = useCallback((order: { order_number?: string | null; order_items?: { name?: string | null }[] | null }, hovering: boolean, stage: OrderStage) => {
    if (corelWarnTimer.current) clearTimeout(corelWarnTimer.current)
    const book = order.order_items?.[0]?.name
    const label = [order.order_number, book].filter(Boolean).join(' · ')
    // Bir ustun ichida kartadan kartaga o'tganda qayta-qayta silkinmasin; yangi bosqich yoki tashlash — silkinadi
    setCorelWarn((prev) => (prev && hovering && prev.stage === stage && prev.label === label
      ? prev
      : { label, stage, nonce: (prev?.nonce || 0) + 1 }))
    // Sudrash davom etsa — ustidan ketguncha turadi; tashlangandan keyin 4 soniya ko'rinib, yo'qoladi
    if (!hovering) hideCorelWarningSoon(4000)
  }, [hideCorelWarningSoon])
  useEffect(() => () => { if (corelWarnTimer.current) clearTimeout(corelWarnTimer.current) }, [])
  const [draggedWidth, setDraggedWidth] = useState<number | null>(null)
  const [pendingAdvance, setPendingAdvance] = useState<OrderWithRelations | null>(null)
  const [archiveModalOrders, setArchiveModalOrders] = useState<OrderWithRelations[] | null>(null)
  const dashboardUser = useDashboardUser()
  const supabase = createClient()

  useEffect(() => {
    loadPrinterCounts(supabase)
  }, [supabase])

  // Shu ekranda o'zimiz ko'chirgan buyurtmalar: qachon va qaysi bosqichga (realtime'dagi o'z "aks-sadomiz"ni tanish uchun)
  const recentLocalMovesRef = useRef<Map<string, { at: number; stage: string }>>(new Map())
  const originalStageRef = useRef<OrderStage | null>(null)
  /** Admin sudrayotgan karta qaysi ustundan olingan (ustun kaliti) */
  const originalColumnRef = useRef<string | null>(null)
  const pendingEntrancesRef = useRef<Set<string>>(new Set())
  const exitingOrderIdsRef = useRef<Set<string>>(new Set())
  // Serverdan ma'lumot kelgan bo'lsa — birinchi yuklash allaqachon bajarilgan
  const initialLoadDoneRef = useRef<boolean>(Boolean(initialBoard))
  const activeAnimationsCountRef = useRef<number>(0)
  const realtimeDebounceRef = useRef<NodeJS.Timeout | null>(null)

  // FLIP: buyurtmalar ro'yxati o'zgarganda — render paytida (DOM hali eski holatda) hamma kartalar joyi yoziladi,
  // commitdan keyin har bir karta eski joyidan yangisiga siljiydi (ko'chgan karta ham, qo'shnilari ham).
  // Sudrash paytida va tashlangandan keyin bir zum — yo'q (dnd-kit o'zi harakatlantiradi).
  const flipBlockRef = useRef(false)
  const flipBlockTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const flipOrdersRef = useRef(orders)
  const flipSnapRef = useRef<BoardSnapshot | null>(null)
  const flipLayoutSigRef = useRef<string | null>(null)
  // Boşqa xodimning özgarişi (Realtime, qayta yuklaş) — katta taxtada FLIP yöq (Tizim 11, 21.12 diagnostika):
  // har köçirişda hamma kartalarni ölçaş + animatsiya admin kompyuterida 200–320 ms qotişga (60–110 ms majburiy
  // ölçaş) olib kelardi. Karta yangi joyida darhol turadi; öz harakatingiz (sudraş, tugmalar) avvalgidek uçadi.
  const remoteChangeRef = useRef(false)
  if (flipOrdersRef.current !== orders) {
    flipOrdersRef.current = orders
    const remote = remoteChangeRef.current
    remoteChangeRef.current = false
    // Hamma kartalarni ölçaş (getBoundingClientRect) brauzerni joylaşuvni hisoblaşga majbur qiladi — og'ir.
    // Faqat kartalar joyi özgarganda kerak: buyurtma qöşilgan/ketgan, boşqa ustunga ötgan yoki mijoz guruhi özgargan.
    // Realtime'dagi oddiy yangilanişlar (izoh, summa, vaqt) joyni özgartirmaydi — ölçanmaydi.
    const sig = boardLayoutSignature(orders)
    const moved = sig !== flipLayoutSigRef.current
    flipLayoutSigRef.current = sig
    flipSnapRef.current = moved && typeof document !== 'undefined' && !flipBlockRef.current
      && !(remote && orders.length > FLIP_REMOTE_MAX_ORDERS) ? snapshotBoard() : null
  }
  const blockFlipForDrag = (on: boolean) => {
    if (flipBlockTimer.current) clearTimeout(flipBlockTimer.current)
    if (on) flipBlockRef.current = true
    else flipBlockTimer.current = setTimeout(() => { flipBlockRef.current = false }, 350)
  }
  useLayoutEffect(() => {
    const snap = flipSnapRef.current
    flipSnapRef.current = null
    const entrances = new Set(pendingEntrancesRef.current)
    pendingEntrancesRef.current.clear()
    exitingOrderIdsRef.current.forEach((id) => entrances.delete(id))
    if (!snap) return
    playBoardFlip(snap, entrances, {
      onStart: () => { activeAnimationsCountRef.current++ },
      onEnd: () => { activeAnimationsCountRef.current = Math.max(0, activeAnimationsCountRef.current - 1) },
    })
  }, [orders])

  // Rol — layout serverda aniqlagani (auth + employees); sahifa qayta so'ramaydi.
  // Ruxsatlar baribir serverda (API/RPC) tekshiriladi — bu faqat ko'rinish uchun.
  const userRole = (dashboardUser?.role || '').toLowerCase()
  const isAdminUser = userRole === 'admin'
  // Asosiy / UV — faqat UV yönalişi qöşimçasi yoqilgan kompaniyada
  const canSwitchLine = hasFeature('mes_uv') && (userRole === 'admin' || userRole === 'manager')
  const boardLine: 'main' | 'uv' = userRole === 'uv' ? 'uv' : canSwitchLine ? lineChoice : 'main'
  // Qöşimça filtrlar (muddat, menejer, tölov, muammo) — admin va menejer. Qaysilari körinişini admin tanlaydi (/api/mes/filters)
  const canBoardFilter = userRole === 'admin' || userRole === 'manager'
  const [boardFilterRaw, setBoardFilter] = usePersistentState<BoardFilterValue>('kanban.filters', EMPTY_BOARD_FILTER, isBoardFilterValue)
  const [enabledFilters, setEnabledFilters] = useState<BoardFilterId[]>([...BOARD_FILTER_IDS])
  // Riso / Epson filtrini köradigan bosmaçilar (employees.id) — admin Filtr menyusida tanlaydi; printers — tanlov röyxati (faqat admin)
  const [printerUsers, setPrinterUsers] = useState<string[]>([])
  const [printerStaff, setPrinterStaff] = useState<{ id: string; name: string }[]>([])
  const booksOn = hasFeature('mes_books')
  const needFilterSettings = canBoardFilter || (booksOn && userRole === 'printer')
  useEffect(() => {
    if (!needFilterSettings) return
    let alive = true
    fetch('/api/mes/filters', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then((j) => {
      if (!alive || !j) return
      // Özgarmagan bölsa — eski massiv qoladi (yangisi butun taxtani qayta filtrlatib, qayta çizdirardi)
      const filters = normalizeEnabledFilters(j), users = normalizePrinterUsers(j)
      bg(() => {
        setEnabledFilters((prev) => (sameJson(prev, filters) ? prev : filters))
        setPrinterUsers((prev) => (sameJson(prev, users) ? prev : users))
        if (Array.isArray(j.printers)) setPrinterStaff(j.printers)
      })
    }).catch(() => { /* tarmoq xatosi — hammasi yoqiq qoladi */ })
    return () => { alive = false }
  }, [needFilterSettings])
  // Riso / Epson filtri — admin, menejerlar va admin tanlagan bosmaçilar (boşqalarda körinmaydi va taxtaga ta'sir qilmaydi)
  // UV taxtasida Riso/Epson yöq — u yerda filtr körinmaydi va filtrlamaydi
  const canPrinterFilter = booksOn && boardLine !== 'uv' && (userRole === 'admin' || userRole === 'manager'
    || (userRole === 'printer' && !!dashboardUser?.employeeId && printerUsers.includes(dashboardUser.employeeId)))
  const savePrinterUsers = useCallback(async (ids: string[]) => {
    const prev = printerUsers
    setPrinterUsers(ids)
    try {
      const r = await fetch('/api/mes/filters', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ printerUsers: ids }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `Xato (${r.status})`)
      return null
    } catch (e: any) {
      setPrinterUsers(prev)
      return e?.message || 'Saqlanmadi'
    }
  }, [printerUsers])
  const saveEnabledFilters = useCallback(async (ids: BoardFilterId[]) => {
    const prev = enabledFilters
    setEnabledFilters(ids)
    try {
      const r = await fetch('/api/mes/filters', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: ids }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `Xato (${r.status})`)
      return null
    } catch (e: any) {
      setEnabledFilters(prev)
      return e?.message || 'Saqlanmadi'
    }
  }, [enabledFilters])
  const boardFilter = useMemo(() => (canBoardFilter ? activeFilter(boardFilterRaw, enabledFilters) : EMPTY_BOARD_FILTER), [canBoardFilter, boardFilterRaw, enabledFilters])
  // Dizayn bosqichida tahrirlangan buyurtmalar ("Tahrirlandi" belgisi) — dizayner "Kördim" bosguncha
  const [editAlerts, setEditAlerts] = useState<Set<string>>(() => new Set())
  // Dizayn chati belgisi: yuklanadi va design_messages o'zgarganda yangilanadi (Realtime). Tarkib bir xil bo'lsa — eski obyekt
  const [designChat, setDesignChat] = useState<Record<string, DesignChatInfo>>({})
  useEffect(() => {
    if (!['admin', 'manager', 'sales', 'designer'].includes(userRole)) return
    let t: ReturnType<typeof setTimeout> | null = null
    let sig = '{}' // boşlanğiç holat — böş obyekt
    const load = () => {
      fetch('/api/design/unread', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (!j?.byOrder) return
          const next = JSON.stringify(j.byOrder)
          if (next === sig) return
          sig = next
          bg(() => setDesignChat(j.byOrder))
        })
        .catch(() => {})
    }
    const soon = () => { if (t) clearTimeout(t); t = setTimeout(load, 800) }
    load()
    const supabase = createClient()
    const ch = supabase.channel(`design-chat-board-${Date.now()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'design_messages' }, soon)
      .subscribe()
    const onVis = () => { if (document.visibilityState === 'visible') soon() }
    document.addEventListener('visibilitychange', onVis)
    return () => { if (t) clearTimeout(t); void supabase.removeChannel(ch); document.removeEventListener('visibilitychange', onVis) }
  }, [userRole])
  useEffect(() => {
    if (!['admin', 'manager', 'sales', 'designer'].includes(userRole)) return
    let t: ReturnType<typeof setTimeout> | null = null
    const load = () => {
      fetch('/api/orders/edit-alerts', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (!Array.isArray(j?.orderIds)) return
          const ids: string[] = j.orderIds
          // Tarkib o'zgarmagan bo'lsa — eski Set qoladi: yangi obyekt butun taxtani (har kartani) qayta chizdirardi
          bg(() => setEditAlerts((prev) => (prev.size === ids.length && ids.every((id) => prev.has(id)) ? prev : new Set(ids))))
        })
        .catch(() => {})
    }
    const soon = () => { if (t) clearTimeout(t); t = setTimeout(load, 1200) }
    load()
    window.addEventListener('pf-board-refresh', soon)
    window.addEventListener('pf-edit-alerts', soon)
    return () => { if (t) clearTimeout(t); window.removeEventListener('pf-board-refresh', soon); window.removeEventListener('pf-edit-alerts', soon) }
  }, [userRole])
  // Buyurtma o'zgarganda (realtime) — ro'yxat qayta so'raladi
  const editAlertsSig = useMemo(() => orders.filter((o) => o.stage === 'design_ready' || o.stage === 'design').map((o) => `${o.id}:${o.updated_at}`).join(','), [orders])
  // Birinchi qiymat o'tkazib yuboriladi: ochilishda ro'yxat yuqoridagi effekt bilan allaqachon so'raladi
  const editAlertsSigRef = useRef<string | null>(null)
  useEffect(() => {
    const prev = editAlertsSigRef.current
    editAlertsSigRef.current = editAlertsSig
    if (prev === null || prev === editAlertsSig) return
    window.dispatchEvent(new Event('pf-edit-alerts'))
  }, [editAlertsSig])

  // KPI: kartada "necha ball" — hozircha faqat admin (Asoschi ham admin hisobida)
  const [kpiRates, setKpiRates] = useState<Map<string, KpiRate> | null>(null)
  useEffect(() => {
    if (!isAdminUser) { setKpiRates(null); return }
    let off = false
    fetch('/api/kpi/rates', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (!off && Array.isArray(j?.rates)) bg(() => setKpiRates(new Map(j.rates.map((r: KpiRate) => [r.track, r])))) })
      .catch(() => {})
    return () => { off = true }
  }, [isAdminUser])
  // Shift+g'ildirak — doska gorizontal aylanadi. Brauzer buni o'zi ham qiladi, lekin ba'zi sichqoncha
  // drayverlari va kompyuterlarda ishlamaydi — shuning uchun sayt o'zi boshqaradi (har kimda bir xil)
  // Taxta balandligi = oynaning taxtadan pastdagi qismi (sahifa pastga cho'zilmaydi, ustunlar o'z ichida aylanadi).
  // Tepadagi bannerlar (xato, Corel ogohlantirishi) chiqsa/yo'qolsa ham qayta hisoblanadi.
  // Balandlik React holati EMAS — to'g'ridan-to'g'ri elementga yoziladi (2026-12-25): oldin holat edi va har o'zgarishda
  // (taxta ochilganda, oyna o'lchami o'zgarganda — har hodisada) butun taxta qayta chizilardi (diagnostika: onresize 265–294 ms).
  // Element paydo bo'lganda ulanadi (callback ref) — qo'shimcha qayta chizish kerak emas.
  const boardMeasureRef = useRef<(() => void) | null>(null)
  const boardCleanupRef = useRef<(() => void) | null>(null)
  const boardScrollRef = useCallback((el: HTMLDivElement | null) => {
    boardCleanupRef.current?.()
    boardCleanupRef.current = null
    boardMeasureRef.current = null
    if (!el) return
    const measure = () => {
      const r = el.getBoundingClientRect()
      const top = r.top + window.scrollY
      // Taxtadan pastdagi joy = sahifa ildizining pastki chekkasigacha (padding). Oldin hujjat balandligidan
      // olinardi — <main> min-h-screen bo'lgani uchun bo'sh joy ham "pastdagi" deb sanalib, oyna kattalashganda
      // (yoki masshtab kichraytirilganda) taxta hech qachon o'smasdi. Ildiz o'z mazmuni bo'yida — aylana bog'liqlik yo'q
      const root = el.closest('[data-board-root]')
      const below = root ? Math.max(0, root.getBoundingClientRect().bottom - r.bottom) : 16
      // Telefonda taxta ekranning qolgan qismini oladi (pastki chegara kichikroq)
      const minH = window.innerWidth < 640 ? 320 : 420
      const h = `${Math.max(minH, Math.floor(window.innerHeight - top - below))}px`
      if (el.style.height !== h) el.style.height = h
    }
    boardMeasureRef.current = measure
    measure()
    const ro = new ResizeObserver(measure)
    // Taxtadan yuqoridagi hamma narsa (sarlavha, tablar, bannerlar) — o'lchami o'zgarsa taxta joyi siljiydi
    const above = el.parentElement?.parentElement
    if (above) ro.observe(above)
    window.addEventListener('resize', measure)

    // Shift+g'ildirak — doska gorizontal aylanadi. Brauzer buni o'zi ham qiladi, lekin ba'zi sichqoncha
    // drayverlari va kompyuterlarda ishlamaydi — shuning uchun sayt o'zi boshqaradi (har kimda bir xil).
    // Silliq aylantirish: g'ildirak bir "qadam"da ~100 px beradi — birdan sakramasdan, har kadrda (60/120/144 Hz)
    // maqsadga yaqinlashib boradi. Ketma-ket aylantirilsa maqsad qo'shilib boradi.
    let target = el.scrollLeft
    let raf = 0
    let last = 0
    const tick = (t: number) => {
      const dt = last ? Math.min(t - last, 50) : 16.7
      last = t
      const diff = target - el.scrollLeft
      if (Math.abs(diff) < 1) { el.scrollLeft = target; raf = 0; last = 0; return }
      // ~120 ms da yetib boradi; kadr tezligiga bog'liq emas
      const k = 1 - Math.pow(0.78, dt / 16.7)
      const step = diff * k
      el.scrollLeft += Math.abs(step) < 1 ? Math.sign(diff) : step
      raf = requestAnimationFrame(tick)
    }
    const onWheel = (e: WheelEvent) => {
      if (!e.shiftKey || e.ctrlKey) return
      const delta = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX
      if (!delta || el.scrollWidth <= el.clientWidth) return
      e.preventDefault()
      if (!raf) target = el.scrollLeft
      // deltaMode 1 — qatorlar (ba'zi sichqonchalar), 0 — piksellar
      target = Math.max(0, Math.min(el.scrollWidth - el.clientWidth, target + (e.deltaMode === 1 ? delta * 40 : delta)))
      if (!raf) raf = requestAnimationFrame(tick)
    }
    // Aylanayotganda kartalar sichqonchani sezmaydi (globals.css: .board-scrolling) — kursor ostidan o'tgan
    // kartalar hover rangiga kirib-chiqib 'o'ynamasin'.
    // To'xtagach ~150 ms da qaytadi. React holati emas, to'g'ridan-to'g'ri klass — qayta chizish yo'q.
    let idle: ReturnType<typeof setTimeout> | undefined
    const onScroll = () => {
      if (!el.classList.contains('board-scrolling')) el.classList.add('board-scrolling')
      clearTimeout(idle)
      idle = setTimeout(() => el.classList.remove('board-scrolling'), 150)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('scroll', onScroll, { passive: true })
    boardCleanupRef.current = () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('scroll', onScroll)
      if (raf) cancelAnimationFrame(raf)
      clearTimeout(idle)
      el.classList.remove('board-scrolling')
    }
  }, [])
  // Tab almashganda yoki yuklanish tugaganda taxtadan yuqoridagi joy o'zgarishi mumkin — qayta o'lchanadi
  useLayoutEffect(() => { boardMeasureRef.current?.() }, [activeTab, loading])
  // "Yangi buyurtma" — buyurtma qabul qiladiganlar (dizayner, bosmachi, ishchilar uchun emas)
  const canCreateOrders = ['admin', 'manager', 'sales'].includes(userRole)
  // Klaviatura: "+" (asosiy qator yoki raqamlar paneli) — yangi buyurtma. Matn yozilayotganda,
  // ochiq oyna/menyu bo'lsa yoki Ctrl/Alt bilan (masshtab) bosilsa — ishlamaydi.
  useEffect(() => {
    if (!canCreateOrders || activeTab !== 'orders') return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '+' || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.defaultPrevented) return
      const t = e.target instanceof HTMLElement ? e.target : null
      if (t?.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return
      e.preventDefault()
      router.push(boardLine === 'uv' ? '/orders/new?kind=uv' : '/orders/new')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [canCreateOrders, activeTab, router, boardLine])
  // Oddiy taxtada (kitob qo'shimchasi yo'q) seh xodimlari hamma ustunni ko'radi: ish Yangi → … → Tayyor bo'ylab yuradi
  const visibleStages = !hasFeature('mes_books') && SHOP_FLOOR_ROLES.includes(userRole)
    ? STAGE_ORDER : (ROLE_COLUMNS[userRole] || ROLE_COLUMNS.admin)

  // ── Taxta ko'rinishi: bo'limlar, ustunlar tartibi, nomlari va yashirilganlar (lib/mes/boardLayout.ts).
  // Admin bo'lim yoki ustun sarlavhasida sichqonchaning o'ng tugmasi bilan o'zgartiradi; hamma xodim shu ko'rinishni ko'radi.
  // Avval shu brauzerda saqlangan nusxa qo'yiladi (taxta sakramasin), keyin bazadagisi keladi
  const [savedLayout, setSavedLayout] = useState<BoardLayout | null>(null)
  useEffect(() => {
    try { const c = localStorage.getItem('mes.board'); if (c) setSavedLayout(normalizeBoardLayout(JSON.parse(c))) } catch { /* jim */ }
    let off = false
    fetch('/api/mes/board', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => {
      if (off || !j) return
      const l = normalizeBoardLayout(j.layout)
      // Brauzerdagi nusxa bilan bir xil bölsa — taxta qayta yiğilmaydi
      bg(() => setSavedLayout((prev) => (sameJson(prev, l) ? prev : l)))
      try { if (l) localStorage.setItem('mes.board', JSON.stringify(l)); else localStorage.removeItem('mes.board') } catch { /* jim */ }
    }).catch(() => { /* tarmoq xatosi — standart yoki saqlangan nusxa qoladi */ })
    return () => { off = true }
  }, [])
  // Saqlangan ko'rinish bo'lmasa: kitob qo'shimchasi yoqilgan kompaniyada — bosmaxona taxtasi, aks holda oddiy taxta
  const board = useMemo(() => resolveBoard(BOARD_GROUPS,
    savedLayout ?? (hasFeature('mes_books') ? null : simpleBoardLayout(ALL_BOARD_COLUMNS.map(c => c.key))), makeCustomColumn), [savedLayout])
  // Qaytarish mumkin bo'lgan yashirin ustunlar: kitob qo'shimchasi o'chiq kompaniyada bosma va seh ustunlari taklif qilinmaydi
  // (ular faqat kitob buyurtmasida ishlaydi)
  const restorable = useMemo(() => (hasFeature('mes_books') ? board.hidden
    : board.hidden.filter(c => (['reception', 'design', 'design_ready', 'ready'] as OrderStage[]).includes(c.stage))), [board])
  // Erkin ustunlar kalitlari — karta qaysi erkin ustunda turganini aniqlash uchun (sudrash paytida ham eng yangisi)
  const customIds = useMemo(() => new Set(board.layout.custom.map(c => c.id)), [board])
  const customIdsRef = useRef(customIds)
  customIdsRef.current = customIds
  const customOf = useCallback((o: OrderWithRelations) => placementOf({ stage: o.stage, board_column: boardColumnOf(o) }, customIdsRef.current), [])
  /** Sudrash boshlangan erkin ustun (bo'lmasa null) */
  const fromCustomRef = useRef<string | null>(null)
  const saveLayout = useCallback(async (next: BoardLayout | null) => {
    setSavedLayout(next)
    try { if (next) localStorage.setItem('mes.board', JSON.stringify(next)); else localStorage.removeItem('mes.board') } catch { /* jim */ }
    try {
      const r = await fetch('/api/mes/board', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next ? { layout: next } : { reset: true }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `Xato (${r.status})`)
    } catch (e: any) {
      void alertDialog({ title: 'Taxta körinişi saqlanmadi', message: e?.message || 'Tarmoq xatosi', tone: 'error' })
    }
  }, [])
  // Oçiq tahrirlaş menyusi: ustun, bölim yoki taxta oxiridagi tugmalar ("add" — yangi bölim, "hidden" — yaşirilgan ustunlar)
  const [boardMenu, setBoardMenu] = useState<{ at: { x: number; y: number }; column?: string; group?: string; tool?: 'add' | 'hidden' } | null>(null)
  const openColumnMenu = useCallback((e: React.MouseEvent, key: string) => {
    e.preventDefault()
    setBoardMenu({ at: { x: e.clientX, y: e.clientY }, column: key })
  }, [])
  const closeBoardMenu = useCallback(() => setBoardMenu(null), [])

  // Sichqonça — 8px surilganda sudraladi; planşet/telefon — barmoq 200ms bosib turilsa (oddiy surişda taxta aylanadi)
  // Sozlamalar fayl darajasida (MOUSE_SENSOR, TOUCH_SENSOR): har renderda yangi obyekt bo'lsa, dnd-kit butun taxtani
  // (har bir ustun va kartani) qayta chizardi — Dashboard qotishining asosiy sababi (2026-12-18 o'lchovi)
  const sensors = useSensors(
    useSensor(LeftMouseSensor, MOUSE_SENSOR),
    useSensor(TouchSensor, TOUCH_SENSOR)
  )

  async function fetchOrders(showLoading = false) {
    if (activeAnimationsCountRef.current > 0) {
      setTimeout(() => fetchOrders(false), 500)
      return
    }
    if (showLoading) setLoading(true)
    try {
      // Serverdagi birinchi yuklash bilan bir xil so'rov (lib/orders/boardQuery): kerakli mijoz maydonlari,
      // kitoblar va muqova kichik rasmi — hammasi bitta so'rovda
      const { data, error } = await boardOrdersQuery(supabase)
      if (error) throw error
      setLoadErr('')

      // Yaqinda ko'chirilib, saqlanishi hali tugamagan kartalar eski joyiga qaytib qolmasin
      const ordersData: OrderWithRelations[] = applyPendingMoves((data || []) as unknown as OrderWithRelations[])

      // Birinchi yuklash (va sahifa yangilanishi) — kartalar shunchaki o'z joyida turadi, hech qanday animatsiyasiz.
      // DIQQAT: hisob-kitob setOrders(...) ichida emas — React (dev) u funksiyani ikki marta chaqiradi va
      // oldin shu sabab har yangilashda HAMMA karta "yangi" deb paydo bo'lish animatsiyasini olardi.
      if (!initialLoadDoneRef.current) {
        initialLoadDoneRef.current = true
        bg(() => setOrders(shareUnchanged(ordersRef.current, ordersData)))
        return
      }

      {
        const prev = ordersRef.current
        const newIds = new Set(ordersData.map(o => o.id))
        const preservedForExit: OrderWithRelations[] = []

        // A. Qayta yuklashda yangi chiqqan kartalar animatsiyasiz qo'shiladi (paydo bo'lish animatsiyasi —
        //    faqat realtime orqali haqiqatan yangi buyurtma kelganda)

        // B. Ko'chgan kartalar — FLIP o'zi siljitadi (joylar render paytida yoziladi)

        // C. Detect delivered/archived orders that left visible board -> slide exit animation
        prev.forEach(prevO => {
          if (!newIds.has(prevO.id)) {
            const cardEl = orderCardEls(prevO.id)[0]
            if (cardEl && !exitingOrderIdsRef.current.has(prevO.id)) {
              exitingOrderIdsRef.current.add(prevO.id)
              preservedForExit.push(prevO)
              activeAnimationsCountRef.current++
              animateOrderExitFrom(cardEl, () => {
                activeAnimationsCountRef.current = Math.max(0, activeAnimationsCountRef.current - 1)
                exitingOrderIdsRef.current.delete(prevO.id)
                setOrders(curr => curr.filter(c => c.id !== prevO.id))
              })
            } else if (exitingOrderIdsRef.current.has(prevO.id)) {
              preservedForExit.push(prevO)
            }
          }
        })

        // O'zgarmagan buyurtmalar eski obyekt bo'lib qoladi — ularning kartalari qayta chizilmaydi
        remoteChangeRef.current = true
        bg(() => setOrders([...shareUnchanged(prev, ordersData), ...preservedForExit]))
      }
    } catch (error) {
      console.error('Error fetching orders:', error)
      setLoadErr(navigator.onLine === false ? "Internet yöq — buyurtmalar yangilanmadi" : 'Buyurtmalarni yuklab bölmadi')
    } finally {
      setLoading(false)
    }
  }

  // "Yaroqsiz (brak)": oyna yopilgach buyurtma bekor qilingan — karta chiqib ketish animatsiyasi bilan yo'qoladi
  const [defectOrder, setDefectOrder] = useState<OrderWithRelations | null>(null)
  function handleDefectDone(orderId: string) {
    setDefectOrder(null)
    recentLocalMovesRef.current.set(orderId, { at: Date.now(), stage: 'cancelled' })
    const cardEl = orderCardEls(orderId)[0]
    if (cardEl && !exitingOrderIdsRef.current.has(orderId)) {
      exitingOrderIdsRef.current.add(orderId)
      animateOrderExitFrom(cardEl, () => {
        exitingOrderIdsRef.current.delete(orderId)
        setOrders(prev => prev.filter(o => o.id !== orderId))
      })
    } else {
      setOrders(prev => prev.filter(o => o.id !== orderId))
    }
  }

  async function handleCancelOrder(order: OrderWithRelations) {
    const label = formatOrderLabelText(order)
    const confirmed = await confirmDialog({
      title: `${label} bekor qilinsinmi?`,
      message: "Bekor qilingan buyurtma Kanban'dan yöqoladi.",
      tone: 'danger',
      confirmLabel: 'Ha, bekor qiliş',
      cancelLabel: 'Yöq',
    })
    if (!confirmed) return

    recentLocalMovesRef.current.set(order.id, { at: Date.now(), stage: 'cancelled' })
    const cardEl = orderCardEls(order.id)[0]
    if (cardEl && !exitingOrderIdsRef.current.has(order.id)) {
      exitingOrderIdsRef.current.add(order.id)
      activeAnimationsCountRef.current++
      animateOrderExitFrom(cardEl, () => {
        activeAnimationsCountRef.current = Math.max(0, activeAnimationsCountRef.current - 1)
        exitingOrderIdsRef.current.delete(order.id)
        setOrders(prev => prev.filter(o => o.id !== order.id))
      })
    } else {
      setOrders(prev => prev.filter(o => o.id !== order.id))
    }

    try {
      const response = await fetch('/api/orders/advance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: order.id, toStage: 'cancelled' })
      })
      const res = await response.json()
      if (!res.success) {
        void alertDialog({ title: 'Buyurtmani bekor qilib bölmadi', message: res.error, tone: 'error' })
        fetchOrders()
        return
      }
      offerStageUndo(order, (order.stage || 'reception') as OrderStage, 'cancelled')
    } catch (err: any) {
      console.error('handleCancelOrder error:', err)
      void alertDialog({ title: 'Buyurtmani bekor qilib bölmadi', message: err.message, tone: 'error' })
      fetchOrders()
    }
  }

  async function handleResolveIssue(order: OrderWithRelations) {
    const topic = order.issue_topic || 'e\'tiroz'
    const label = order.order_name || order.order_number
    if (!(await confirmDialog({
      title: 'Xatolik hal qilindimi?',
      message: `"${label}" buyurtmasidagi xatolik (${topic}) belgisi olib taşlanadi.`,
      tone: 'question',
      confirmLabel: 'Ha, hal qilindi',
      cancelLabel: 'Yöq',
    }))) {
      return
    }

    setOrders(prev => prev.map(o => o.id === order.id ? { ...o, has_issue: false, issue_topic: null } : o))

    try {
      // Server orqali (Tizim 3): brauzer buyurtmalar jadvaliga to'g'ridan-to'g'ri yozmaydi
      const res = await fetch(`/api/orders/${order.id}/issue`, { method: 'DELETE' })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Belgi olinmadi')
      // Holat yuqorida darhol yangilangan; realtime obuna qolganini o'zi tortadi
    } catch (err: any) {
      console.error('Error resolving issue:', err)
      void alertDialog({ title: 'Xatolik belgisini olib bölmadi', message: err.message, tone: 'error' })
      fetchOrders()
    }
  }

  // Realtime: o'zgargan buyurtmaning kitoblari/mijozi/muqovasi — butun taxtani emas, FAQAT o'zgarganlarini
  // qayta so'raymiz (oldin har o'zgarishda barcha buyurtmalar qayta yuklanib, hamma karta qayta chizilardi)
  const pendingRefreshIdsRef = useRef<Set<string>>(new Set())
  async function refreshChangedOrders() {
    if (activeAnimationsCountRef.current > 0) {
      realtimeDebounceRef.current = setTimeout(refreshChangedOrders, 500)
      return
    }
    const ids = Array.from(pendingRefreshIdsRef.current)
    pendingRefreshIdsRef.current.clear()
    if (ids.length === 0) return
    try {
      const { data, error } = await boardOrdersQuery(supabase).in('id', ids)
      if (error) throw error
      const fresh = applyPendingMoves((data || []) as unknown as OrderWithRelations[])
      const freshById = new Map(fresh.map((o) => [o.id, o]))
      // Taxtadan chiqqanlar (arxiv/bekor) — so'rov ularni qaytarmaydi
      const gone = new Set(ids.filter((id) => !freshById.has(id)))
      remoteChangeRef.current = true
      bg(() => setOrders((prev) => {
        let changed = false
        const prevIds = new Set(prev.map((o) => o.id))
        const updated = prev.flatMap((o) => {
          if (gone.has(o.id) && !exitingOrderIdsRef.current.has(o.id)) { changed = true; return [] }
          const f = freshById.get(o.id)
          if (!f || JSON.stringify(f) === JSON.stringify(o)) return [o]
          changed = true
          return [f]
        })
        const added = fresh.filter((f) => !prevIds.has(f.id))
        if (added.length) changed = true
        return changed ? [...added, ...updated] : prev
      }))
    } catch (err) {
      console.error('refreshChangedOrders:', err)
      fetchOrders(false)
    }
  }
  function scheduleOrderRefresh(orderId: string, delayMs = 850) {
    pendingRefreshIdsRef.current.add(orderId)
    if (realtimeDebounceRef.current) clearTimeout(realtimeDebounceRef.current)
    realtimeDebounceRef.current = setTimeout(refreshChangedOrders, delayMs)
  }

  // Realtime obuna
  useEffect(() => {
    // Server ma'lumot bergan bo'lsa qayta so'ramaymiz — kartalar allaqachon joyida.
    // Lekin "orqaga" qaytilganda brauzer xotirasidagi eski nusxa ko'rsatilgan bo'lsa — jimgina yangilaymiz.
    if (!initialBoard) fetchOrders()
    // Qayta ko'rsatilgan yoki fonda oldindan yuklangan (15 s dan eski) nusxa — darhol ko'rinadi, fonda yangilanadi (N2)
    else if (isReplayedBoard(initialBoard) || isStaleData(initialBoard?.generatedAt)) fetchOrders(false)
    // Boshqa sahifadan so'ralgan qayta yuklash (masalan, dizayn kartasidagi "Tayyor" server tomonidan rad etilsa)
    const onBoardRefresh = () => fetchOrders(false)
    window.addEventListener('pf-board-refresh', onBoardRefresh)

    // Ulanish uzilsa (tarmoq, token, uxlagan kompyuter) — qayta ulanadi va o'tkazib yuborilgan o'zgarishlar
    // uchun taxta bir marta jimgina yangilanadi. Aks holda kartalar F5 gacha "qotib" qolardi (HOLAT.md T6).
    let disposed = false
    let wasDown = false
    let attempt = 0
    let retryTimer: ReturnType<typeof setTimeout> | null = null
    function onStatus(status: string, err?: Error) {
      if (disposed) return
      if (status === 'SUBSCRIBED') {
        attempt = 0
        if (wasDown) { wasDown = false; fetchOrders(false) }
        return
      }
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        console.warn('Orders Realtime status:', status, err)
        wasDown = true
        // Xato/vaqt tugashida kutubxona o'zi qayta ulanadi; yopilgan kanalni esa qayta yaratamiz (2 s → 60 s gacha)
        if (status === 'CLOSED' && !retryTimer) {
          const delay = Math.min(60_000, 2000 * 2 ** attempt++)
          retryTimer = setTimeout(() => {
            retryTimer = null
            if (disposed) return
            const old = channel
            channel = makeChannel()
            void supabase.removeChannel(old)
          }, delay)
        }
      }
    }
    // Internet qaytganda — o'tkazib yuborilgan o'zgarishlar
    const onOnline = () => fetchOrders(false)
    window.addEventListener('online', onOnline)

    const makeChannel = () => supabase
      .channel(`orders-realtime-kanban-${Date.now()}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        (payload: any) => {
          const eventType = payload.eventType
          const newRec = payload.new
          const oldRec = payload.old
          const orderId = newRec?.id || oldRec?.id

          // Check if this was a recent local drag move by the user
          // O'zimiz ko'chirgan buyurtmaning aks-sadosi (xuddi shu bosqich) — e'tiborsiz. Boshqa xodim uni BOSHQA bosqichga
          // o'tkazgan bo'lsa (masalan, dizayner kartani ochib Dizayn TY ga olgan) — darhol ko'rsatiladi
          const local = orderId ? recentLocalMovesRef.current.get(orderId) : undefined
          if (local && Date.now() - local.at < 4500 && (!newRec?.stage || newRec.stage === local.stage)) {
            return
          }

          if (eventType === 'UPDATE' && newRec) {
            const newStage = newRec.stage as OrderStage
            const isDeliveredOrArchived =
              newStage === 'delivered' ||
              newStage === 'cancelled' ||
              newRec.status === 'archived' ||
              newRec.status === 'cancelled'

            // Arxivga o'tgan / bekor qilingan (boshqa xodim yoki avto-arxiv tomonidan):
            if (isDeliveredOrArchived) {
              const cardEl = orderCardEls(orderId)[0]
              if (cardEl && !exitingOrderIdsRef.current.has(orderId)) {
                exitingOrderIdsRef.current.add(orderId)
                activeAnimationsCountRef.current++
                animateOrderExitFrom(cardEl, () => {
                  activeAnimationsCountRef.current = Math.max(0, activeAnimationsCountRef.current - 1)
                  exitingOrderIdsRef.current.delete(orderId)
                  setOrders(prev => prev.filter(o => o.id !== orderId))
                })
                return
              }
              setOrders(prev => prev.filter(o => o.id !== orderId))
              return
            }

            // Uchish (FLIP) animatsiyasi FAQAT bosqich haqiqatan o'zgarganda. Oldin har yangilanishda (masalan,
            // "Bosma PDF bajarildi") joyidan qimirlamagan "Muqova" qismi ham PDF ustunidan uchib kelardi — sakrash.
            const prevOrder = ordersRef.current.find(o => o.id === orderId)
            const stageChanged = !prevOrder || (prevOrder.stage || 'design') !== newStage

            // Shu bosqich ichida bir qismi bajarildi (Bosma PDF / Tikiş ...): o'sha QISM silliq yopilib chiqadi,
            // qolgan qismlar joyida turadi; holat animatsiyadan keyin yangilanadi (keskin yo'qolish yo'q)
            // Oxirgi qism ham bajarildi — server buyurtmani keyingi bosqichga o'tkazadi (keyingi hodisa). Oraliq holatni
            // ko'rsatmaymiz: aks holda karta bir lahza "Bosma PDF" ustuniga qaytib, keyin uchib ketardi
            if (!stageChanged && prevOrder) {
              const merged = { ...prevOrder, ...newRec } as OrderWithRelations
              const allDone = newStage === 'print' ? pendingPrintTracks(merged).length === 0
                : newStage === 'cutting' ? pendingPostpress(merged).length === 0 : false
              // Bosqich o'zgarishi hodisasi odatda 1-2 soniyada keladi va o'zi yangilaydi; kelmasa (avto-o'tish
              // muvaffaqiyatsiz) — 3 soniyadan keyin haqiqiy holat so'raladi
              if (allDone) { scheduleOrderRefresh(orderId, 3000); return }
            }

            const goneParts = !stageChanged && prevOrder
              ? orderCardEls(orderId).filter(el => {
                  const col = COLUMN_BY_KEY.get(el.id.split('--')[1] || '')
                  return Boolean(col && !col.match({ ...prevOrder, ...newRec } as OrderWithRelations))
                })
              : []

            const applyUpdate = () => { remoteChangeRef.current = true; bg(() => setOrders(prev => {
              const exists = prev.some(o => o.id === orderId)
              if (!exists) {
                pendingEntrancesRef.current.add(orderId)
                return [newRec as OrderWithRelations, ...prev]
              }
              return prev.map(o => {
                if (o.id === orderId) {
                  return {
                    ...o,
                    ...newRec,
                    stage: newStage,
                    status: newRec.status ?? o.status,
                    tracks_done: newRec.tracks_done ?? o.tracks_done,
                    updated_at: newRec.updated_at ?? new Date().toISOString()
                  }
                }
                return o
              })
            })) }

            if (goneParts.length > 0) {
              activeAnimationsCountRef.current++
              let left = goneParts.length
              let applied = false
              const finish = () => {
                if (applied) return
                applied = true
                activeAnimationsCountRef.current = Math.max(0, activeAnimationsCountRef.current - 1)
                applyUpdate()
              }
              goneParts.forEach(el => animateCardExit(el, () => { if (--left === 0) finish() }))
              // Vkladka yashirin bo'lsa animatsiya kadrlari ishlamaydi — holat baribir yangilansin
              setTimeout(finish, 1200)
            } else {
              applyUpdate()
            }

            // To'liq ma'lumot (kitoblar, muqova...) — animatsiyadan keyin, FAQAT shu buyurtma uchun
            scheduleOrderRefresh(orderId)
            return
          }

          if (eventType === 'INSERT' && newRec?.id) {
            pendingEntrancesRef.current.add(newRec.id)
            remoteChangeRef.current = true
            bg(() => setOrders(prev => {
              if (prev.some(o => o.id === newRec.id)) return prev
              return [newRec as OrderWithRelations, ...prev]
            }))
            scheduleOrderRefresh(newRec.id)
            return
          }

          if (eventType === 'DELETE' && oldRec?.id) {
            const cardEl = orderCardEls(oldRec.id)[0]
            if (cardEl && !exitingOrderIdsRef.current.has(oldRec.id)) {
              exitingOrderIdsRef.current.add(oldRec.id)
              activeAnimationsCountRef.current++
              animateOrderExitFrom(cardEl, () => {
                activeAnimationsCountRef.current = Math.max(0, activeAnimationsCountRef.current - 1)
                exitingOrderIdsRef.current.delete(oldRec.id)
                setOrders(prev => prev.filter(o => o.id !== oldRec.id))
              })
              return
            }
            setOrders(prev => prev.filter(o => o.id !== oldRec.id))
            return
          }

          if (realtimeDebounceRef.current) {
            clearTimeout(realtimeDebounceRef.current)
          }
          realtimeDebounceRef.current = setTimeout(() => {
            fetchOrders(false)
          }, 850)
        }
      )
      // Faqat eng oxirgi kanal holati hisobga olinadi (almashtirilgan eskisining "CLOSED"i yangi qayta ulanish boshlamasin)
      .subscribe(((g) => (status: string, err?: Error) => { if (g === gen) onStatus(status, err) })(++gen))
    let gen = 0
    let channel = makeChannel()

    // Boshqa vkladkadan 30 soniyadan ko'p vaqtdan keyin qaytilsa — bir marta yangilaymiz
    // (uxlab qolgan vkladkada realtime ulanishi uzilgan bo'lishi mumkin). Doimiy so'rov (polling) yo'q.
    let hiddenAt = 0
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return }
      if (hiddenAt && Date.now() - hiddenAt > 30_000) fetchOrders(false)
      hiddenAt = 0
    }
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      if (realtimeDebounceRef.current) {
        clearTimeout(realtimeDebounceRef.current)
      }
      disposed = true
      if (retryTimer) clearTimeout(retryTimer)
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('pf-board-refresh', onBoardRefresh)
      window.removeEventListener('online', onOnline)
      supabase.removeChannel(channel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const findStageOfItem = useCallback((id: string, currentOrders: OrderWithRelations[]): OrderStage | null => {
    // Ustun (droppable) id → shu ustun bosqichi
    const col = COLUMN_BY_KEY.get(id)
    if (col) return col.stage
    // Soya ustiga tashlansa — u turgan ustun bosqichi (kartaning o'zi emas)
    const ghostCol = ghostColumnOf(id)
    if (ghostCol) return COLUMN_BY_KEY.get(ghostCol)?.stage ?? null
    if (id === 'delivered' || id === 'cancelled') return id as OrderStage
    // Ko'p ustunli bosqichdagi karta: "<orderId>::<ustun>"
    const orderId = id.includes(MULTI_ID_SEP) ? id.split(MULTI_ID_SEP)[0] : id
    const item = currentOrders.find(o => o.id === orderId)
    if (item && (item.stage || 'design') === 'design') return 'design_ready'
    return (item?.stage as OrderStage) || null
  }, [])

  const collisionDetectionStrategy: CollisionDetection = useCallback((args) => {
    // 1. Direct pointer collisions first
    const pointerCollisions = pointerWithin(args)
    if (pointerCollisions.length > 0) {
      // Prioritize card collisions over stage/column container collisions
      const cardCollisions = pointerCollisions.filter(c =>
        !COLUMN_BY_KEY.has(c.id as string) &&
        c.id !== 'delivered' &&
        c.id !== 'cancelled'
      )
      if (cardCollisions.length > 0) {
        return cardCollisions
      }
      return pointerCollisions
    }

    // 2. Corner distance fallback (e.g. fast pointer movement or near borders)
    const cornerCollisions = closestCorners(args)
    if (cornerCollisions.length > 0) {
      const cardCorners = cornerCollisions.filter(c =>
        !COLUMN_BY_KEY.has(c.id as string) &&
        c.id !== 'delivered' &&
        c.id !== 'cancelled'
      )
      if (cardCorners.length > 0) {
        return cardCorners
      }
      return cornerCollisions
    }

    return []
  }, [])

  // Bo'lingan buyurtmaning boshqa ustunlardagi qismlari: ushlanganda sudralayotgan karta ustiga "yig'iladi"
  const gatherAnimsRef = useRef<Animation[]>([])
  const [gatheredCount, setGatheredCount] = useState(1)
  // Diagnostika: doska qayta chizilganda qaysi holat özgargani belgilanadi (qotiş yozuviga «nima: doska[…]» bölib tuşadi)
  useWhyRender('doska', {
    orders, previewUrls, designChat, editAlerts, enabledFilters, printerUsers, printerStaff, kpiRates, savedLayout,
    activeTab, visitedTabs, loading, loadErr, searchQuery, archiveSearch, archiveCounts, highlightedId, activeId,
    hoverMultiStage, hoverStage, hoverColumn, corelWarn, draggedWidth, pendingAdvance, archiveModalOrders, boardMenu,
    defectOrder, gatheredCount, searchParams,
  })
  function gatherSiblings(rawId: string) {
    const orderId = orderIdOf(rawId)
    const activeEl = document.getElementById(rawId.includes(MULTI_ID_SEP) ? `order-card-${orderId}--${rawId.split(MULTI_ID_SEP)[1]}` : `order-card-${orderId}`)
    const target = activeEl?.getBoundingClientRect()
    const siblings = Array.from(document.querySelectorAll<HTMLElement>(`[id^="order-card-${orderId}--"]`)).filter(el => el !== activeEl)
    setGatheredCount(siblings.length + 1)
    if (!target) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    gatherAnimsRef.current = siblings.map((el, i) => {
      const body = (el.querySelector('[data-card-body="true"]') || el) as HTMLElement
      const r = body.getBoundingClientRect()
      const dx = target.left - r.left
      const dy = target.top - r.top
      return body.animate(
        [
          { transform: 'translate(0,0) scale(1)', opacity: 1 },
          { transform: `translate(${dx}px, ${dy}px) scale(0.9)`, opacity: 0 },
        ],
        { duration: reduce ? 0 : 320, delay: reduce ? 0 : i * 40, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'forwards' }
      )
    })
  }
  function releaseSiblings(returnHome: boolean) {
    // Bekor qilinsa — qismlar o'z joyiga qaytib uchadi; boshqa bosqichga tashlansa — ular baribir yo'qoladi
    for (const a of gatherAnimsRef.current) {
      if (returnHome) { a.reverse(); a.finished.then(() => a.cancel()).catch(() => {}) }
      else a.cancel()
    }
    gatherAnimsRef.current = []
    setGatheredCount(1)
  }

  /** Tashlash nishoni erkin ustunmi: ustunning o'zi yoki unda turgan karta (aks holda null) */
  function customTargetOf(overId: string): string | null {
    if (customIdsRef.current.has(overId)) return overId
    const o = orders.find(x => x.id === orderIdOf(overId))
    return o ? customOf(o) : null
  }
  /** Kartani erkin ustunga qo'yish (yoki undan olish — `columnId` null). Darhol ko'rinadi; xato bo'lsa joyiga qaytadi */
  async function commitCustomColumn(order: OrderWithRelations, columnId: string | null) {
    const before = boardColumnOf(order)
    const next = columnId ? placementValue(columnId, order.stage) : null
    const put = (v: string | null) => setOrders(prev => prev.map(o => (o.id === order.id ? ({ ...o, board_column: v } as OrderWithRelations) : o)))
    put(next)
    try {
      const r = await fetch('/api/orders/board-column', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: order.id, column: columnId }), keepalive: true,
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `Xato (${r.status})`)
    } catch (e: any) {
      put(before)
      void alertDialog({ title: 'Köçirib bölmadi', message: e?.message || 'Tarmoq xatosi', tone: 'error' })
    }
  }

  function handleDragStart(event: DragStartEvent) {
    const rawId = event.active.id as string
    const id = orderIdOf(rawId)
    setActiveId(id)
    blockFlipForDrag(true)
    blockedHoverRef.current = false

    const activeOrder = orders.find(o => o.id === id)
    if (activeOrder) {
      originalStageRef.current = (activeOrder.stage as OrderStage) || 'design'
    }
    fromCustomRef.current = activeOrder ? customOf(activeOrder) : null
    originalColumnRef.current = isAdminUser ? adminColumnOf(rawId, orders) : null
    if (rawId.includes(MULTI_ID_SEP)) gatherSiblings(rawId)

    const rectWidth = event.active.rect.current.initial?.width
    if (rectWidth && rectWidth > 50) {
      setDraggedWidth(rectWidth)
    } else {
      const el = orderCardEls(id)[0]
      if (el) {
        setDraggedWidth(el.getBoundingClientRect().width)
      }
    }
  }

  function handleDragOver(event: DragOverEvent) {
    const { active, over } = event
    if (!over) return

    const activeOrderId = orderIdOf(active.id as string)
    const overId = over.id as string

    // O'zining boshqa qismi ustida — hech narsa
    if (activeOrderId === overId || activeOrderId === orderIdOf(overId)) return

    // Erkin ustun (yoki undagi karta) ustida — faqat shu ustun yonadi; bosqich qoidalari bu yerda ishlamaydi
    const customOver = customTargetOf(overId)
    if (customOver) {
      blockedHoverRef.current = false
      hideCorelWarningSoon(0)
      setHoverMultiStage(null)
      setHoverStage(null)
      setHoverColumn(customOver !== fromCustomRef.current ? customOver : null)
      return
    }

    const activeStage = findStageOfItem(activeOrderId, orders)
    const overStage = findStageOfItem(overId, orders)

    if (!activeStage || !overStage) return

    // Corel fayli yo'q — bosmaga (va keyingi bosqichlarga) karta umuman kirmaydi: o'z joyida qoladi,
    // tepada sariq ogohlantirish chiqadi
    const activeOrder = orders.find(o => o.id === activeOrderId)
    blockedHoverRef.current = Boolean(activeOrder && blockedByCorel(activeOrder, originalStageRef.current, overStage))
    if (activeOrder && blockedHoverRef.current) {
      setHoverMultiStage(null)
      setHoverStage(null)
      showCorelWarning(activeOrder, true, overStage)
      const orig = originalStageRef.current
      if (orig && activeOrder.stage !== orig) setOrders(prev => prev.map(o => o.id === activeOrderId ? { ...o, stage: orig } : o))
      return
    }
    hideCorelWarningSoon(0)

    // Admin: aniq ustun yonadi (bir bosqich içidagi ustunlar orasida ham köçiradi)
    if (isAdminUser) {
      const col = adminColumnOf(overId, orders)
      if (col) {
        setHoverMultiStage(null)
        setHoverStage(null)
        setHoverColumn(col !== originalColumnRef.current ? col : null)
        return
      }
    }
    setHoverColumn(null)

    // Ko'p ustunli bosqichlar (Bosma, Bosmadan keyingi) ichida tartiblash yo'q — faqat tashlanganda bosqich o'zgaradi.
    // O'rniga shu bosqichning barcha ustunlari yonadi (o'z bosqichi emas bo'lsa)
    if (MULTI_STAGES.has(overStage)) {
      setHoverMultiStage(overStage !== originalStageRef.current ? overStage : null)
      setHoverStage(null)
      return
    }
    setHoverMultiStage(null)
    // Oddiy bosqich: karta ro'yxatda ko'chirilmaydi — faqat nishon ustun yonadi (o'z bosqichida — yonmaydi).
    // Oldin har ustun o'tishida setOrders(reorder…) butun taxtani qayta hisoblatardi va katta taxtada karta
    // sichqonchadan orqada qolardi (HOLAT.md T16). Ustun ichida tartib baribir raqam bo'yicha — oldindan ko'rsatish ma'nosiz edi
    setHoverStage(overStage !== originalStageRef.current ? overStage : null)
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    const activeOrderId = orderIdOf(event.active.id as string)
    setActiveId(null)
    blockFlipForDrag(false)
    setDraggedWidth(null)
    setHoverStage(null)
    setHoverColumn(null)

    const originalStage = originalStageRef.current
    originalStageRef.current = null
    const originalColumn = originalColumnRef.current
    originalColumnRef.current = null

    const overStageNow = over ? findStageOfItem(over.id as string, orders) : null
    const draggedOrder = orders.find(o => o.id === activeOrderId)
    const wasBlockedHover = blockedHoverRef.current
    blockedHoverRef.current = false
    // ── Erkin ustunlar: bosqich o'zgarmaydi, faqat kartaning taxtadagi joyi (orders.board_column)
    const fromCustom = fromCustomRef.current
    fromCustomRef.current = null
    const toCustom = over ? customTargetOf(over.id as string) : null
    if (draggedOrder && toCustom) {
      releaseSiblings(true)
      setHoverMultiStage(null)
      hideCorelWarningSoon(0)
      if (toCustom !== fromCustom) void commitCustomColumn(draggedOrder, toCustom)
      return
    }
    if (draggedOrder && fromCustom && over) {
      // Erkin ustundan oddiy ustunga: avval joyidan bo'shatiladi. O'z bosqichining ustuniga tashlangan bo'lsa — shu yetarli;
      // boshqa bosqichga — pastdagi odatdagi yo'l (tekshiruvlar, tasdiq, "Qaytariş") bilan davom etadi
      void commitCustomColumn(draggedOrder, null)
      if (!overStageNow || overStageNow === originalStage) {
        releaseSiblings(true)
        setHoverMultiStage(null)
        hideCorelWarningSoon(0)
        return
      }
    }
    // Corel fayli yo'q va bosmaga (yoki keyingi bosqichga) tashlandi — hech narsa o'zgarmaydi, serverga ham
    // bormaydi, karta o'z joyida. Ogohlantirish ko'rinib turgan payt tashlansa ham shunday: dnd-kit oxirgi
    // nishonni yo'lda o'tilgan boshqa ustun deb qaytarishi mumkin — unga ishonmaymiz.
    if (draggedOrder && (wasBlockedHover || (overStageNow && blockedByCorel(draggedOrder, originalStage, overStageNow)))) {
      releaseSiblings(true)
      setHoverMultiStage(null)
      if (originalStage) setOrders(prev => prev.map(o => o.id === activeOrderId ? { ...o, stage: originalStage } : o))
      showCorelWarning(draggedOrder, false, (wasBlockedHover ? corelWarn?.stage : overStageNow) || 'print')
      return
    }
    hideCorelWarningSoon(0)
    // Admin: ustunga tashlandi — ustun bo'yiça köçiriş (bir bosqich içida ham)
    const adminCol = isAdminUser && over ? adminColumnOf(over.id as string, orders) : null
    if (adminCol && originalStage) {
      releaseSiblings(adminCol === originalColumn)
      setHoverMultiStage(null)
      if (adminCol !== originalColumn) void commitAdminColumnMove(activeOrderId, adminCol, originalStage)
      return
    }
    // Bosqich o'zgarmasa (tashqariga yoki o'z bosqichiga tashlandi) — qismlar joyiga qaytadi
    releaseSiblings(!over || !overStageNow || overStageNow === originalStage)
    setHoverMultiStage(null)

    if (!over) {
      if (activeOrderId && originalStage) {
        setOrders(prev => prev.map(o => o.id === activeOrderId ? { ...o, stage: originalStage } : o))
      }
      return
    }

    const overId = over.id as string
    // O'zi ustiga tashlandi: sudrash paytida karta o'rni allaqachon yangi ustunga ko'chgan bo'lishi mumkin —
    // shuning uchun bosqich kartaning HOZIRGI (ko'rinib turgan) joyidan olinadi va bazaga yoziladi.
    // (Oldin bu holatda hech narsa yozilmasdi — karta ekranda ko'chib, sahifaga qaytganda eski joyiga qaytardi.)
    // Soya — o'zi emas: Bosma ustunlarida ko'rinib turgan 'tushadigan joy' ustiga tashlash bosqichni o'zgartiradi
    const droppedOnSelf = !ghostColumnOf(overId) && orderIdOf(overId) === activeOrderId
    const localStage = orders.find(o => o.id === activeOrderId)?.stage as OrderStage | undefined
    const finalStage = droppedOnSelf
      ? localStage
      : (findStageOfItem(overId, orders) || localStage)
    if (droppedOnSelf) {
      if (finalStage && originalStage && finalStage !== originalStage) commitStageChange(activeOrderId, finalStage, originalStage)
      return
    }

    // Ko'p ustunli bosqichga tashlandi: tartiblashsiz, faqat bosqichni o'zgartiramiz
    if (finalStage && MULTI_STAGES.has(finalStage)) {
      if (originalStage && finalStage !== originalStage) {
        setOrders(prev => prev.map(o => o.id === activeOrderId ? { ...o, stage: finalStage } : o))
        commitStageChange(activeOrderId, finalStage, originalStage)
      }
      return
    }

    // Ensure final precise placement
    if (activeOrderId !== overId && finalStage) {
      let isBelow = false
      const activeRect = active.rect.current.translated
      const activeCenterY = activeRect ? activeRect.top + activeRect.height / 2 : undefined

      if (COLUMN_BY_KEY.has(overId)) {
        const firstCard = orders.find(o => (o.stage || 'design') === finalStage && o.id !== activeOrderId)
        if (firstCard && activeCenterY !== undefined) {
          const firstEl = orderCardEls(firstCard.id)[0]
          if (firstEl) {
            const rect = firstEl.getBoundingClientRect()
            isBelow = activeCenterY > rect.top + rect.height / 2
          }
        }
      } else {
        const overCenterY = over.rect ? over.rect.top + over.rect.height / 2 : undefined
        if (activeCenterY !== undefined && overCenterY !== undefined) {
          isBelow = activeCenterY > overCenterY
        }
      }

      remoteChangeRef.current = false
      setOrders(prevOrders => reorderOrdersList(prevOrders, activeOrderId, overId, finalStage, isBelow))
    }

    if (!finalStage || !originalStage || finalStage === originalStage) {
      return
    }

    commitStageChange(activeOrderId, finalStage, originalStage)
  }

  function handleDragCancel() {
    const activeOrderId = activeId
    setActiveId(null)
    blockFlipForDrag(false)
    setDraggedWidth(null)
    releaseSiblings(true)
    setHoverMultiStage(null)
    setHoverStage(null)
    setHoverColumn(null)
    originalColumnRef.current = null
    hideCorelWarningSoon(0)
    blockedHoverRef.current = false
    if (activeOrderId && originalStageRef.current) {
      const origStage = originalStageRef.current
      originalStageRef.current = null
      setOrders(prev => prev.map(o => o.id === activeOrderId ? { ...o, stage: origStage } : o))
    }
  }

  /**
   * Köçirişdan keyin 10 soniya "Qaytariş" tugmasi. Server faqat şu foydalanuvçining oxirgi köçirişini qaytaradi
   * (3 daqiqa içida); Tayyor/Arxivga ötganda avtomatik qöyilgan "Bajarildi" belgilari va Tayyor bonusi ham bekor qilinadi.
   */
  function offerStageUndo(before: OrderWithRelations, fromStage: OrderStage, toStage: OrderStage) {
    showUndoToast({
      message: `${formatOrderLabelText(before)} → ${STAGE_LABELS[toStage]}`,
      onUndo: async () => {
        recentLocalMovesRef.current.set(before.id, { at: Date.now(), stage: fromStage })
        forgetStageMove(before.id)
        try {
          const r = await fetch('/api/orders/advance', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              orderId: before.id,
              toStage: fromStage,
              undo: { fromStage: toStage, tracksDone: before.tracks_done || [], postpressDone: before.postpress_done || [] },
            }),
          })
          const res = await r.json().catch(() => ({}))
          if (!res.success) return res.error || 'Qaytarib bölmadi'
          setOrders(prev => prev.some(o => o.id === before.id)
            ? prev.map(o => o.id === before.id ? { ...o, stage: fromStage, tracks_done: before.tracks_done, postpress_done: before.postpress_done } : o)
            : prev)
          // Arxiv/bekor qilingandan qaytgan karta taxtada yöq — serverdan qayta olinadi
          fetchOrders()
          return null
        } catch (e: any) {
          return e?.message || 'Qaytarib bölmadi'
        }
      },
    })
  }

  /**
   * Admin: kartani ustunga köçiriş (lib/orders/adminMove.ts). Orqaga köçirilsa qayta oçilgan işlar uçun berilgan
   * ballar bekor qilinadi (avval tasdiq söraladi); 10 soniyalik "Qaytariş" ballarni ham qaytaradi.
   */
  async function commitAdminColumnMove(orderId: string, columnKey: string, previousStage: OrderStage) {
    const target = ordersRef.current.find(o => o.id === orderId)
    const parsed = parseAdminColumn(columnKey)
    const plan = target ? adminMovePlan(target, columnKey) : null
    if (!target || !parsed || !plan) return
    const restore = () => setOrders(prev => prev.map(o => o.id === orderId
      ? { ...o, stage: target.stage, tracks_done: target.tracks_done, postpress_done: target.postpress_done, tracks_expected: target.tracks_expected, postpress_expected: target.postpress_expected }
      : o))
    if (blockedByCorel(target, previousStage, plan.stage)) {
      restore()
      showCorelWarning(target, false, plan.stage)
      return
    }
    const colTitle = COLUMN_BY_KEY.get(columnKey)?.title || STAGE_LABELS[plan.stage]
    const notes: string[] = []
    if (plan.reopened.length) {
      notes.push(`Qayta oçiladigan işlar: ${plan.reopened.map(kpiTrackLabel).join(', ')}. Ular uçun berilgan ballar bekor qilinadi.`)
    }
    if (previousStage === 'ready' && plan.stage !== 'ready') notes.push('Tayyor bonusi ham bekor qilinadi.')
    const risk = plan.stage !== previousStage ? riskyMoveMessage(target, previousStage, plan.stage) : null
    if (risk) notes.push(risk)
    if (notes.length && !(await confirmDialog({
      title: `${formatOrderLabelText(target)} «${colTitle}» ga ötkazilsinmi?`,
      message: notes.join(' '),
      tone: 'warning',
      confirmLabel: 'Ha, ötkaziş',
      cancelLabel: 'Yöq',
    }))) {
      restore()
      return
    }
    const patch = {
      stage: plan.stage,
      tracks_done: plan.tracks_done,
      postpress_done: plan.postpress_done,
      tracks_expected: plan.tracks_expected,
      postpress_expected: plan.postpress_expected,
    }
    recentLocalMovesRef.current.set(orderId, { at: Date.now(), stage: plan.stage })
    rememberStageMove(orderId, plan.stage)
    setOrders(prev => prev.map(o => o.id === orderId ? { ...o, ...patch } as OrderWithRelations : o))
    try {
      const r = await fetch('/api/orders/advance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, toColumn: columnKey }),
        keepalive: true,
      })
      const res = await r.json().catch(() => ({}))
      forgetStageMove(orderId)
      if (!res.success) {
        void alertDialog({ title: "Köçirib bölmadi", message: res.error || 'Xatolik', tone: 'error' })
        restore()
        fetchOrders()
        return
      }
      const before = res.before as typeof patch | undefined
      if (!before) return
      showUndoToast({
        message: `${formatOrderLabelText(target)} → ${colTitle}`,
        onUndo: async () => {
          recentLocalMovesRef.current.set(orderId, { at: Date.now(), stage: before.stage })
          try {
            const u = await fetch('/api/orders/advance', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ orderId, adminUndo: { ...before, voidedAt: res.voidedAt } }),
            })
            const ur = await u.json().catch(() => ({}))
            if (!ur.success) return ur.error || 'Qaytarib bölmadi'
            setOrders(prev => prev.map(o => o.id === orderId ? { ...o, ...before } as OrderWithRelations : o))
            return null
          } catch (e: any) {
            return e?.message || 'Qaytarib bölmadi'
          }
        },
      })
    } catch (err: any) {
      forgetStageMove(orderId)
      void alertDialog({ title: "Köçirib bölmadi", message: err?.message, tone: 'error' })
      restore()
      fetchOrders()
    }
  }

  async function commitStageChange(orderId: string, newStage: OrderStage, previousStage: OrderStage) {
    // Dizayner: sudrab faqat "PDF buyurtma" → "Dizayn TY"; boshqa joyga tashlansa karta joyiga qaytadi
    if (userRole === 'designer' && !(previousStage === 'reception' && newStage === 'design_ready')) {
      setOrders(prev => prev.map(o => o.id === orderId ? { ...o, stage: previousStage } : o))
      void alertDialog({
        title: "Bu yerga köçirib bölmaydi",
        message: "Dizayner kartani faqat «PDF buyurtma» dan «Dizayn TY» ga köçira oladi. Bosmaga — dizayn kartasidagi «Tayyor» tugmasi bilan.",
        tone: 'warning',
      })
      return
    }
    // Har qanday yo'l bilan (drag, menyu) — Corel fayli yo'q bo'lsa bosmaga o'tmaydi, serverga ham bormaydi
    const target = ordersRef.current.find(o => o.id === orderId)
    if (target && blockedByCorel(target, previousStage, newStage)) {
      setOrders(prev => prev.map(o => o.id === orderId ? { ...o, stage: previousStage } : o))
      showCorelWarning(target, false, newStage)
      return
    }
    // Bosqiç ötkazib yuborilsa yoki bajarilmagan iş bilan Tayyor/Arxivga ötsa — avval tasdiq
    if (target) {
      const risk = riskyMoveMessage(target, previousStage, newStage)
      if (risk && !(await confirmDialog({
        title: `${formatOrderLabelText(target)} «${STAGE_LABELS[newStage]}» ga ötkazilsinmi?`,
        message: risk,
        tone: 'warning',
        confirmLabel: 'Ha, ötkaziş',
        cancelLabel: 'Yöq',
      }))) {
        setOrders(prev => prev.map(o => o.id === orderId ? { ...o, stage: previousStage } : o))
        return
      }
    }
    // Qaytariş uçun köçirişdan oldingi holat ("Bajarildi" belgilari bilan)
    const beforeMove = target ? { ...target, stage: previousStage } : null
    recentLocalMovesRef.current.set(orderId, { at: Date.now(), stage: newStage })
    rememberStageMove(orderId, newStage)
    // Admin kartani dizayn ustunlariga qaytarsa — "Bajarildi" belgilari ekranda ham darhol tozalanadi (server ham tozalaydi)
    if (isAdminUser && (['reception', 'design', 'design_ready'] as OrderStage[]).includes(newStage)) {
      setOrders(prev => prev.map(o => o.id === orderId ? { ...o, tracks_done: [], postpress_done: [] } : o))
    }

    if (newStage === 'delivered' || newStage === 'cancelled') {
      const cardEl = orderCardEls(orderId)[0]
      if (cardEl && !exitingOrderIdsRef.current.has(orderId)) {
        exitingOrderIdsRef.current.add(orderId)
        animateOrderExitFrom(cardEl, () => {
          exitingOrderIdsRef.current.delete(orderId)
          setOrders(prev => prev.filter(o => o.id !== orderId))
        })
      } else {
        setOrders(prev => prev.filter(o => o.id !== orderId))
      }
    }

    try {
      const response = await fetch('/api/orders/advance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, toStage: newStage }),
        // Tashlangan zahoti boshqa sahifaga (masalan, kartaning ichiga) o'tilsa ham so'rov yetib borsin
        keepalive: true,
      })
      const res = await response.json()

      if (!res.success) {
        forgetStageMove(orderId)
        void alertDialog({ title: 'Bosqiçni özgartirib bölmadi', message: res.error, tone: 'error' })
        setOrders(prev => prev.map(o => o.id === orderId ? { ...o, stage: previousStage } : o))
        fetchOrders()
      } else {
        // Server tasdiqladi — eslatma o'chiriladi (keyingi amallar, masalan "Muammo bor", kartani qaytara olsin)
        forgetStageMove(orderId)
        if (beforeMove) offerStageUndo(beforeMove, previousStage, newStage)
      }
    } catch (err: any) {
      console.error('MES commitStageChange error:', err)
      forgetStageMove(orderId)
      void alertDialog({ title: 'Bosqiçni özgartirib bölmadi', message: err.message, tone: 'error' })
      setOrders(prev => prev.map(o => o.id === orderId ? { ...o, stage: previousStage } : o))
      fetchOrders()
    }
  }

  async function updateOrderStage(orderId: string, newStage: OrderStage, comment?: string, delivery?: DeliveryChoice) {
    const prevOrder = orders.find(o => o.id === orderId)
    if (!prevOrder) return
    const currentStage = prevOrder.stage || 'design'
    if (currentStage === newStage) return
    // Arxivga (sudrab yoki menyudan) — avval "Kim yetkazib berdi?" oynasi (egasi, 2026-12-21)
    if (newStage === 'delivered' && currentStage === 'ready' && !delivery) { setArchiveModalOrders([prevOrder]); return }
    if (blockedByCorel(prevOrder, currentStage, newStage)) { showCorelWarning(prevOrder, false, newStage); return }
    const risk = riskyMoveMessage(prevOrder, currentStage, newStage)
    if (risk && !(await confirmDialog({
      title: `${formatOrderLabelText(prevOrder)} «${STAGE_LABELS[newStage]}» ga ötkazilsinmi?`,
      message: risk,
      tone: 'warning',
      confirmLabel: 'Ha, ötkaziş',
      cancelLabel: 'Yöq',
    }))) return

    // Öz harakati — FLIP animatsiyasi bölsin (boşqa xodim özgarişi belgisi qolib ketgan bölsa ham)
    remoteChangeRef.current = false
    // Optimistic UI update: agar buyurtma delivered (arxiv) bo'lsa, slide exit bilan olib tashlaymiz
    if (newStage === 'delivered' || newStage === 'cancelled') {
      const cardEl = orderCardEls(orderId)[0]
      if (cardEl && !exitingOrderIdsRef.current.has(orderId)) {
        exitingOrderIdsRef.current.add(orderId)
        activeAnimationsCountRef.current++
        animateOrderExitFrom(cardEl, () => {
          activeAnimationsCountRef.current = Math.max(0, activeAnimationsCountRef.current - 1)
          exitingOrderIdsRef.current.delete(orderId)
          setOrders(prev => prev.filter(o => o.id !== orderId))
        })
      } else {
        setOrders(prev => prev.filter(o => o.id !== orderId))
      }
    } else {
      // Admin kartani dizayn ustunlariga qaytarsa — server bosma va bosmadan keyingi "Bajarildi" belgilarini tozalaydi;
      // ekranda ham darhol tozalanadi (aks holda eski belgilar sahifa yangilanguncha qoladi)
      const resetDone = isAdminUser && (['reception', 'design', 'design_ready'] as OrderStage[]).includes(newStage)
      setOrders(prev => prev.map(o =>
        o.id === orderId
          ? { ...o, stage: newStage, updated_at: new Date().toISOString(), ...(resetDone ? { tracks_done: [], postpress_done: [] } : {}) }
          : o
      ))
    }

    // Mark as locally moved to prevent Realtime from re-fetching and flickering
    recentLocalMovesRef.current.set(orderId, { at: Date.now(), stage: newStage })

    try {
      const response = await fetch('/api/orders/advance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, toStage: newStage, ...(newStage === 'delivered' && delivery ? { delivery } : {}) })
      })
      const res = await response.json()

      if (!res.success) {
        void alertDialog({ title: 'Bosqiçni özgartirib bölmadi', message: res.error, tone: 'error' })
        fetchOrders()
        return
      }
      offerStageUndo(prevOrder, currentStage as OrderStage, newStage)
    } catch (err: any) {
      console.error('MES updateOrderStage error:', err)
      void alertDialog({ title: 'Bosqiçni özgartirib bölmadi', message: err.message, tone: 'error' })
      fetchOrders()
    }
  }

  async function handleAdvanceConfirm(comment: string) {
    if (!pendingAdvance) return
    const nextStage = nextStageFor(pendingAdvance)
    if (!nextStage || nextStage === 'delivered') return
    await updateOrderStage(pendingAdvance.id, nextStage, comment)
    setPendingAdvance(null)
  }

  // Qidiruv — kechiktirilgan qiymat: harf yozish darhol chiqadi, taxta esa bo'sh vaqtda filtrlanadi
  const deferredSearch = useDeferredValue(searchQuery)
  const filteredOrders = useMemo(() => {
    const sq = deferredSearch.toLowerCase().replace(/^#/, '')
    const now = Date.now()
    return orders.filter(order => {
      // UV taxtasida — faqat UV buyurtmalar; zavod taxtasida UV buyurtma faqat dizayn ustunlarida (dizayner işi)
      if (boardLine === 'uv') { if (!isUvOrder(order)) return false }
      else if (isUvOrder(order) && !DESIGN_STAGES.includes((order.stage || 'reception') as OrderStage)) return false
      // B2B / B2C: bittasi tanlangan bo'lsa — faqat shu turdagilar; ikkalasi ham yoki hech biri — hammasi
      if (segmentFilter.size === 1) {
        const seg = segmentOf(order)
        if (!seg || !segmentFilter.has(seg)) return false
      }
      // Riso / Epson: faqat Bosma bosqiçidagilar filtrlanadi; printeri belgilanmagan (eski) buyurtma doim körinadi
      if (canPrinterFilter && printerFilter.size === 1 && order.stage === 'print') {
        const ps = printersOf(order)
        if (ps.length > 0 && !ps.some(p => printerFilter.has(p))) return false
      }
      if (!matchesBoardFilter(order, boardFilter, now)) return false
      if (!sq) return true
      return order.order_number?.toLowerCase().includes(sq) ||
        (order.order_name || '').toLowerCase().includes(sq) ||
        // Kartadagi kitob nomi (order_items) — oldin qidirilmasdi
        (order.order_items || []).some(i => (i.name || '').toLowerCase().includes(sq)) ||
        (order.hashtags || []).some(t => t.toLowerCase().includes(sq)) ||
        (order.client?.client_code || '').toLowerCase().includes(sq) ||
        `${order.client?.first_name || ''} ${order.client?.last_name || ''}`.toLowerCase().includes(sq) ||
        (order.client?.company_name || '').toLowerCase().includes(sq)
    })
  }, [orders, segmentFilter, printerFilter, canPrinterFilter, deferredSearch, boardLine, boardFilter])
  // Menejer filtri uçun: taxtadagi buyurtmalarni yozgan xodimlar
  const boardManagers = useMemo(() => {
    const m = new Map<string, string>()
    for (const o of orders) if (o.manager_id && !m.has(o.manager_id)) m.set(o.manager_id, o.creator?.full_name || 'Nomaʼlum')
    return Array.from(m, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
  }, [orders])

  // Rolga ko'ra ko'rinadigan guruhlar va ustunlar
  // Taxtada (Tayyor/Arxivdan oldin) qattiq muqovali buyurtma bormi — "Tashqi seh" bo'limi shunda ko'rinadi
  const hasHardCover = useMemo(() => orders.some((o) =>
    !['ready', 'delivered', 'cancelled'].includes(o.stage || '') &&
    (o.order_items || []).some((i) => (i.spec as { coverType?: string } | null)?.coverType === 'hard')
  ), [orders])
  const visibleGroups = useMemo(() => board.groups
    .map(g => ({
      ...g,
      // Bölimda umuman ustun yöq (admin yangi qöşgan) — rol yoki yönaliş bo'yiça yaşirilganidan farqi
      empty: g.columns.length === 0,
      columns: g.columns.filter(c => {
        // Erkin ustun — hamma rolga va ikkala yönalişda körinadi
        if (c.custom) return true
        const f = COLUMN_FLAGS.get(c.key)
        if (f?.onlyWithHardCover && !hasHardCover) return false
        if (boardLine === 'uv' ? f?.mainOnly : f?.uvOnly) return false
        return visibleStages.includes(c.stage)
      }),
    }))
    // Böş bölim faqat adminga körinadi — unga ustun köçiriladi
    .filter(g => g.columns.length > 0 || (g.empty && isAdminUser)), [board, visibleStages, hasHardCover, boardLine, isAdminUser])
  // Har ustun ro'yxati — tarkibi o'zgarmagan bo'lsa ESKI massiv qoladi, shunda o'sha ustun (memo) qayta chizilmaydi.
  // Sudrashda faqat karta chiqqan va kirgan ustunlar yangilanadi
  const columnListsRef = useRef<Record<string, OrderWithRelations[]>>({})
  const myEmployeeId = dashboardUser?.employeeId ?? null
  const ordersByColumn = useMemo(() => {
    const prev = columnListsRef.current
    const baseSort = boardSort === 'deadline' ? byDeadline : byOrderNumber
    // Bosma (Içki / Muqova): «Bosilmoqda» tepada — avval özim bosayotganlarim; ikkala ustunda bir xil tartib
    const printSort = pinPrinting<OrderWithRelations>(myEmployeeId, baseSort)
    const next: Record<string, OrderWithRelations[]> = {}
    for (const g of visibleGroups) {
      for (const c of g.columns) {
        // Erkin ustunga qöyilgan buyurtma faqat öşa yerda körinadi (bosqiçining öz ustunida emas)
        const list = filteredOrders.filter((o) => {
          const placed = placementOf({ stage: o.stage, board_column: boardColumnOf(o) }, customIds)
          return c.custom ? placed === c.key : !placed && (c.match(o) || isPrintShadow(c, o))
        }).sort(c.stage === 'print' && c.track ? printSort : baseSort)
        next[c.key] = sameItems(prev[c.key], list) ? prev[c.key] : list
      }
    }
    columnListsRef.current = next
    return next
  }, [filteredOrders, visibleGroups, customIds, boardSort, myEmployeeId])

  // Kartalarga beriladigan amallar — BIR MARTA yaratiladi (har renderda yangi funksiya bo'lsa `memo` ishlamaydi
  // va bitta harf yoki bitta sudrash butun taxtani qayta chizadi). Ichida doim eng yangi holat ishlatiladi.
  // "Tayyor": bitta mijozning barcha kitoblari bitta tasdiq bilan arxivga (oldin har kitob alohida bosilardi)
  async function archiveGroup(list: OrderWithRelations[]) {
    const ready = list.filter(o => o.stage === 'ready')
    if (!ready.length) return
    // Tasdiq oynasi — "Kim yetkazib berdi?" bilan (egasi, 2026-12-21)
    setArchiveModalOrders(ready)
  }
  /**
   * Oddiy oqimda kartaning keyingi qadami — taxtada ko'rinib turgan ustunlar tartibi bo'yicha:
   * erkin ustun ({custom}) yoki bosqich ustuni ({stage}). Keyingi ustun yo'q bo'lsa — null (umumiy qoida ishlaydi).
   */
  const nextBoardStep = (order: OrderWithRelations): { custom?: string; stage?: OrderStage } | null => {
    const cols = visibleGroups.flatMap(g => g.columns)
    const placed = customOf(order)
    const at = cols.findIndex(c => (placed ? c.key === placed : !c.custom && c.match(order)))
    if (at < 0) return null
    for (const c of cols.slice(at + 1)) {
      if (c.custom) return { custom: c.key }
      if (c.stage && c.stage !== order.stage) return { stage: c.stage }
    }
    return null
  }
  const latestHandlersRef = useRef({ updateOrderStage, handleCancelOrder, handleResolveIssue, router, archiveGroup, nextBoardStep, commitCustomColumn })
  latestHandlersRef.current = { updateOrderStage, handleCancelOrder, handleResolveIssue, router, archiveGroup, nextBoardStep, commitCustomColumn }
  const cardHandlers = useMemo(() => ({
    onStageChange: (id: string, stage: OrderStage) => { void latestHandlersRef.current.updateOrderStage(id, stage) },
    // "Keyingi bosqiçga" — darhol (tasdiq oynasisiz); xato bosilsa — "Bekor qiliş" (undo) xabari chiqadi
    onAdvance: (order: OrderWithRelations) => {
      // Oddiy oqim: taxtadagi keyingi ko'rinadigan ustunga (erkin ustun bo'lsa — faqat joyi, bosqich o'zgarmaydi)
      const step = isSimpleFlow(order) ? latestHandlersRef.current.nextBoardStep(order) : null
      if (step?.custom) { void latestHandlersRef.current.commitCustomColumn(order, step.custom); return }
      const next = step?.stage ?? nextStageFor(order)
      if (next && next !== 'delivered') void latestHandlersRef.current.updateOrderStage(order.id, next)
    },
    onArchive: (order: OrderWithRelations) => setArchiveModalOrders([order]),
    onArchiveGroup: (list: OrderWithRelations[]) => { void latestHandlersRef.current.archiveGroup(list) },
    // Tahrirlash — yaratish formasining o'zida (eski Telegram davri oynasi olib tashlangan)
    onEditOrder: (order: OrderWithRelations) => latestHandlersRef.current.router.push(`/orders/new?edit=${order.id}`),
    onCancelOrder: (order: OrderWithRelations) => { void latestHandlersRef.current.handleCancelOrder(order) },
    onDefect: (order: OrderWithRelations) => setDefectOrder(order),
    onResolveIssue: (order: OrderWithRelations) => { void latestHandlersRef.current.handleResolveIssue(order) },
  }), [])
  // Sudralayotgan buyurtma (Corel bloki uchun) — ustunlarga oddiy true/false beriladi
  const activeOrderForBlock = activeId && corelWarn ? orders.find(x => x.id === activeId) : undefined
  // Bo'lingan bosqich ustida: buyurtma o'sha bosqichga o'tgandagi holati — qaysi ustunlarga tushishini aniqlash uchun
  const hoverPreviewOrder = useMemo(() => {
    if (!activeId || !hoverMultiStage) return null
    const o = orders.find(x => x.id === activeId)
    return o ? ({ ...o, stage: hoverMultiStage } as OrderWithRelations) : null
  }, [activeId, hoverMultiStage, orders])

  const pendingNextStage = pendingAdvance
    ? (() => {
        const n = nextStageFor(pendingAdvance)
        return n && n !== 'delivered' ? n : null
      })()
    : null

  return (
    <div data-board-root className="px-3 sm:px-6 pt-4 pb-3 sm:py-4 space-y-3 max-lg:-mt-16">
      {/* ── Sarlavha (Xodimlar / Mijozlar bazasi uslubida) ──
          Keng ekranda (2xl) 3 ustunli to'r: sarlavha chapda, xabar paneli aynan markazda, "Yangi buyurtma" o'ngda.
          Tugmasi yo'q profillarda ham (o'ng ustun bo'sh qoladi) panel markazda turadi */}
      {/* Noutbukda (lg — 2xl) ham bir qatorda: panel o'rtadagi bo'sh joyga sig'adi va kerak bo'lsa torayadi
          (oldin 2xl dan kichik ekranda panel sarlavha va tugma ostiga, alohida qatorga tushib qolardi) */}
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 lg:grid lg:grid-cols-[max-content_minmax(0,1fr)_max-content] 2xl:grid-cols-[minmax(max-content,1fr)_minmax(0,54rem)_minmax(max-content,1fr)]">
        <div className="flex items-center gap-3 min-h-[calc(44*var(--px))] max-lg:pl-14 lg:col-start-1 lg:justify-self-start">
          <span className="hidden sm:flex w-9 h-9 rounded-lg bg-slate-900 text-white items-center justify-center" aria-hidden="true">
            {activeTab === 'archive' ? <Archive className="w-4 h-4" /> : <ClipboardList className="w-4 h-4" />}
          </span>
          <div>
            <h1 className="text-xl leading-tight font-semibold tracking-tight text-slate-900">{activeTab === 'archive' ? 'Arxiv' : 'Buyurtmalar'}</h1>
            <p className="text-xs text-slate-500 tabular-nums">
              {activeTab === 'archive' ? `${archiveCounts.total} ta buyurtma` : `${filteredOrders.length} ta faol buyurtma`}
            </p>
          </div>
        </div>
        {/* Bugungi holat — aylanuvchi xabarlar (muddati o'tgan, bugun tayyor bo'lishi kerak, muammo, bosilmoqda...) */}
        {activeTab === 'orders' && (
          <div className="order-last basis-full lg:order-none lg:col-start-2 min-w-0 flex justify-center">
            <OrdersTicker orders={orders as any} />
          </div>
        )}
        {activeTab === 'orders' && canCreateOrders && (
          <Link
            href={boardLine === 'uv' ? '/orders/new?kind=uv' : '/orders/new'}
            aria-keyshortcuts="+"
            aria-label="Yangi buyurtma"
            className="lg:col-start-3 lg:justify-self-end h-10 px-3 sm:px-4 rounded-[calc(12*var(--px))] bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:ring-offset-2 outline-none"
          >
            <Plus className="w-4 h-4" aria-hidden="true" /> <span className="max-sm:hidden">Yangi buyurtma</span>
          </Link>
        )}
      </header>

      {/* ── Tablar (tagi chizilgan) + o'ngda filtrlar va qidiruv ── */}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-slate-200">
        <OrdersTabSwitcher activeTab={activeTab} onTabChange={handleTabChange} />

        {activeTab === 'orders' && (
          // Telefonda qidiruv alohida qatorda, to'liq enida (filtrlar yonida ~60 px qolib, yozganing ko'rinmasdi)
          <div className="flex items-center gap-2 sm:gap-4 mb-1.5 max-sm:w-full max-sm:flex-wrap max-sm:gap-y-2">
            {/* Taxta: asosiy yönaliş / UV pechat — admin va menejer (2026-12-07) */}
            {canSwitchLine && <>
            <div role="radiogroup" aria-label="Taxta" className="flex items-center gap-1">
              {([['main', mainLineName], ['uv', 'UV']] as const).map(([k, label]) => {
                const on = lineChoice === k
                return (
                  <button key={k} type="button" role="radio" aria-checked={on} onClick={() => setLineChoice(k)}
                    title={k === 'uv' ? 'UV pechat buyurtmalari taxtasi' : `${mainLineName} taxtasi`}
                    className={cn('h-8 px-2.5 rounded-md text-xs font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-slate-400',
                      on ? (k === 'uv' ? 'bg-fuchsia-600 text-white' : 'bg-slate-900 text-white') : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100')}>
                    {label}
                  </button>
                )
              })}
            </div>
            <span className="h-5 w-px bg-slate-200" aria-hidden="true" />
            </>}
            {/* Ustun ičidagi tartib: Muddat / Buyurtma — hamma xodimga */}
            <div role="radiogroup" aria-label="Kartalar tartibi" className="flex items-center gap-1">
              {([['deadline', 'Muddat', 'Muddati yaqinlari yuqorida'], ['number', 'Buyurtma', 'Buyurtma raqami böyiça']] as const).map(([k, label, hint]) => {
                const on = boardSort === k
                return (
                  <button key={k} type="button" role="radio" aria-checked={on} onClick={() => setBoardSort(k)} title={hint}
                    className={cn('h-8 px-2.5 rounded-md text-xs font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-slate-400',
                      on ? 'bg-slate-900 text-white' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100')}>
                    {label}
                  </button>
                )
              })}
            </div>
            <span className="h-5 w-px bg-slate-200" aria-hidden="true" />
            {/* Mijoz turi: B2B / B2C — matnli tugmalar */}
            <div role="group" aria-label="Mijoz turi böyiça filtr" className="flex items-center gap-1">
              {(['b2b', 'b2c'] as const).map(s => {
                const on = segmentFilter.has(s)
                return (
                  <button key={s} type="button" aria-pressed={on} onClick={() => toggleSegment(s)}
                    title={s === 'b2b' ? 'Faqat kompaniyalar' : 'Faqat jismoniy şaxslar'}
                    className={cn('h-8 px-2.5 rounded-md text-xs font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-300',
                      on ? 'bg-slate-900 text-white' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100')}>
                    {s.toUpperCase()}
                  </button>
                )
              })}
            </div>
            {/* Printer: Riso / Epson — faqat Bosma bosqiçidagi buyurtmalarga ta'sir qiladi; kamida bittasi doim yoqiq.
                Faqat admin va menejerlarga körinadi */}
            {canPrinterFilter && <>
            <span className="h-5 w-px bg-slate-200" aria-hidden="true" />
            <div role="group" aria-label="Bosma bosqiçi: printer böyiça filtr" className="flex items-center gap-1">
              {(['riso', 'epson'] as const).map(p => {
                const on = printerFilter.has(p)
                const last = on && printerFilter.size === 1
                return (
                  <button key={p} type="button" aria-pressed={on} onClick={() => togglePrinter(p)}
                    aria-disabled={last || undefined}
                    title={last ? 'Kamida bitta printer tanlangan bölişi kerak'
                      : p === 'riso' ? 'Bosma bosqiçida Riso 9150 buyurtmalari' : 'Bosma bosqiçida Epson 5390 buyurtmalari'}
                    className={cn('h-8 px-2.5 rounded-md text-xs font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-300',
                      on ? 'bg-slate-900 text-white' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100',
                      last && 'cursor-default')}>
                    {p === 'riso' ? 'Riso' : 'Epson'}
                  </button>
                )
              })}
            </div>
            </>}
            {canBoardFilter && <>
            <span className="h-5 w-px bg-slate-200" aria-hidden="true" />
            <BoardFilterMenu value={boardFilter} onChange={setBoardFilter} enabled={enabledFilters} managers={boardManagers}
              isAdmin={isAdminUser} onEnabledChange={saveEnabledFilters}
              printers={isAdminUser && booksOn ? printerStaff : undefined} printerUsers={printerUsers} onPrinterUsersChange={savePrinterUsers} />
            </>}
            <label className="relative max-sm:basis-full max-sm:order-first">
              <span className="sr-only">Buyurtmalarni qidiriş</span>
              <Search className="absolute left-0 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                // Qidiruv nimani topishi aniq yozilgan (HOLAT.md I11): raqam, kitob nomi, mijoz (ism, kompaniya, #kod)
                placeholder={hasFeature('mes_books') ? "Raqam, kitob yoki mijoz" : "Raqam, nom yoki mijoz"}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="search-underline h-8 w-full sm:w-56 pl-6 pr-1 bg-transparent text-sm text-slate-900"
              />
            </label>
          </div>
        )}

        {activeTab === 'archive' && (
          <div className="flex items-center gap-4 mb-1.5 max-sm:flex-wrap max-sm:gap-y-2">
            <div role="group" aria-label="Arxiv holati" className="flex items-center gap-1">
              {([
                ['archived', `Yakunlangan ${archiveCounts.archived}`],
                ['cancelled', `Bekor qilingan ${archiveCounts.cancelled}`],
                ['all', `Barçasi ${archiveCounts.total}`],
              ] as const).map(([key, label]) => {
                const on = archiveStatusFilter === key
                return (
                  <button key={key} type="button" aria-pressed={on} onClick={() => setArchiveStatusFilter(key)}
                    className={cn('h-8 px-2.5 rounded-md text-xs font-semibold transition-colors tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-blue-300',
                      on ? 'bg-slate-900 text-white' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100')}>
                    {label}
                  </button>
                )
              })}
            </div>
            <label className="relative max-sm:basis-full">
              <span className="sr-only">Arxivdan qidiriş</span>
              <Search className="absolute left-0 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                placeholder="Raqam yoki #hashtag"
                value={archiveSearch}
                onChange={(e) => setArchiveSearch(e.target.value)}
                className="search-underline h-8 w-56 max-sm:w-full pl-6 pr-1 bg-transparent text-sm text-slate-900"
              />
            </label>
          </div>
        )}
      </div>

      {/* Corel fayli yo'q — bosmaga o'tib bo'lmaydi: ekran tepasidan sirpanib tushadigan sariq ogohlantirish */}
      {/* Rang va matn — karta sudralgan bosqich (ustun) rangida */}
      <CorelWarningBanner
        warn={corelWarn}
        tone={(CORREL_WARN_TONE[corelWarn?.stage || 'print'] || CORREL_WARN_TONE.print)!}
      />

      {/* ── CONTENT CONTAINER ── */}
      <div>
        {/* ── KANBAN VIEW ── */}
        <div className={activeTab === 'orders' ? 'space-y-3.5' : 'hidden'}>

      {/* Filtr yoki qidiruv buyurtmalarni yashirayotganini aniq ko'rsatadi (HOLAT.md I11) — oldin ustunlar shunchaki bo'sh edi */}
      {(segmentFilter.size === 1 || (canPrinterFilter && printerFilter.size === 1) || deferredSearch.trim()) && (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-xl border border-blue-200 bg-blue-50/90 px-4 py-2 text-sm text-blue-900">
          <SlidersHorizontal className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>
            Filtr yoqilgan:{' '}
            <b>{[
              segmentFilter.size === 1 ? Array.from(segmentFilter)[0].toUpperCase() : null,
              canPrinterFilter && printerFilter.size === 1 ? `faqat ${Array.from(printerFilter)[0] === 'riso' ? 'Riso' : 'Epson'} (Bosma)` : null,
              deferredSearch.trim() ? `«${deferredSearch.trim()}»` : null,
            ].filter(Boolean).join(' · ')}</b>
            {' '}— {filteredOrders.length} ta buyurtma körinmoqda, qolganlari yaşirin
          </span>
          <button type="button"
            onClick={() => {
              setSegmentList([])
              setSearchQuery('')
              if (canPrinterFilter && printerFilter.size === 1) togglePrinter(Array.from(printerFilter)[0] === 'riso' ? 'epson' : 'riso')
            }}
            className="ml-auto h-8 px-3 rounded-lg bg-white ring-1 ring-blue-200 hover:bg-blue-100 text-xs font-semibold">
            Filtrni tozalaş
          </button>
        </div>
      )}

      {loadErr && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">
          <span className="inline-flex items-center gap-2"><AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />{loadErr}{orders.length > 0 ? ' — körinayotganlar eski bölişi mumkin' : ''}</span>
          <button type="button" onClick={() => fetchOrders(orders.length === 0)}
            className="h-8 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0">
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Qayta uriniş
          </button>
        </div>
      )}

      {/* Kanban Board */}
      <CoverPreviewContext.Provider value={coverPreviews}>
      <InnerPreviewContext.Provider value={innerPreviews}>
      <PreviewUrlContext.Provider value={previewUrls}>
      {loading && orders.length === 0 ? (
        <div className="flex justify-center p-12"><Loader2 className="w-8 h-8 animate-spin text-blue-600" /></div>
      ) : (
        <KpiRatesContext.Provider value={kpiRates}>
        <EditAlertsContext.Provider value={editAlerts}>
        <DesignChatContext.Provider value={designChat}>
        <DndContext
          sensors={sensors}
          collisionDetection={collisionDetectionStrategy}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          {/* items-stretch: barcha guruhlar (va ichidagi ustunlar) eng baland ustun bilan bir xil bo'yda */}
          {/* Taxta ekran balandligida: sahifa pastga cho'zilmaydi, har ustun o'z ichida aylanadi (HOLAT.md I1) */}
          <div ref={boardScrollRef} className="flex gap-3 overflow-x-auto overflow-y-hidden pb-4 w-full items-stretch max-sm:snap-x max-sm:snap-proximity">
            {visibleGroups.map((group) => {
              const columns = group.columns.map((column) => {
                const list = ordersByColumn[column.key] || EMPTY_ORDERS
                const preview = hoverPreviewOrder && column.multi && column.stage === hoverMultiStage && column.match(hoverPreviewOrder)
                  && !list.some(x => x.id === hoverPreviewOrder.id)
                  ? hoverPreviewOrder : null
                return (
                <DroppableColumn
                  key={column.key}
                  column={column}
                  orders={list}
                  collapsed={list.length === 0 && !preview}
                  limit={!column.custom && column.stage === 'ready' ? READY_VISIBLE_LIMIT : undefined}
                  showAll={Boolean(deferredSearch.trim()) || Boolean(highlightedId && list.some(x => x.id === highlightedId))}
                  onStageChange={cardHandlers.onStageChange}
                  onAdvance={cardHandlers.onAdvance}
                  onArchive={cardHandlers.onArchive}
                  onArchiveGroup={cardHandlers.onArchiveGroup}
                  onEditOrder={cardHandlers.onEditOrder}
                  onCancelOrder={cardHandlers.onCancelOrder}
                  onDefect={cardHandlers.onDefect}
                  onResolveIssue={cardHandlers.onResolveIssue}
                  isAdmin={isAdminUser}
                  highlightedId={highlightedId}
                  stageHighlight={hoverColumn ? column.key === hoverColumn : column.custom ? false : Boolean(column.multi ? hoverMultiStage && column.stage === hoverMultiStage : hoverStage && column.stage === hoverStage)}
                  blocked={!column.custom && Boolean(activeOrderForBlock && blockedByCorel(activeOrderForBlock, activeOrderForBlock.stage, column.stage))}
                  preview={preview}
                  onHeaderMenu={isAdminUser ? openColumnMenu : undefined}
                />
                )
              })
              return (
                <section
                  key={group.id}
                  aria-label={group.title}
                  className="shrink-0 min-h-0 flex flex-col rounded-2xl border border-white/60 bg-white/25 p-2 max-sm:p-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]"
                >
                  {/* Admin: sarlavhada öng tugma — bölimni tahrirlaş (nom, joy, öçiriş) */}
                  <h2 className="px-1.5 pb-2 text-sm font-semibold text-gray-700 shrink-0"
                    title={isAdminUser ? 'Tahrirlaş uçun siçqonçaning öng tugmasini bosing' : undefined}
                    onContextMenu={isAdminUser ? (e) => { e.preventDefault(); setBoardMenu({ at: { x: e.clientX, y: e.clientY }, group: group.id }) } : undefined}>
                    {group.title}
                  </h2>
                  {/* flex-1 + stretch: bo'sh ustun ham pastgacha cho'ziladi (karta tashlash maydoni ham kattalashadi); min-h-0 — ustun ichida aylanadi */}
                  {columns.length > 0
                    ? <div className="flex flex-1 min-h-0 items-stretch gap-2.5">{columns}</div>
                    : (
                      <p className="w-44 flex-1 rounded-xl border border-dashed border-slate-300 p-3 text-xs leading-relaxed text-slate-500">
                        Bu bölimda ustun yöq. Bölim nomida öng tugmani bosib «Ustun qöşiş»ni tanlang yoki boşqa ustunni şu yerga köçiring.
                      </p>
                    )}
                </section>
              )
            })}
            {/* Admin: taxta oxirida — yangi bölim va yaşirilgan ustunlar */}
            {isAdminUser && (
              <div className="shrink-0 flex flex-col items-stretch gap-2 pr-2">
                <button type="button" disabled={board.layout.groups.length >= MAX_GROUPS}
                  onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setBoardMenu({ at: { x: r.left, y: r.bottom + 6 }, tool: 'add' }) }}
                  className="h-10 px-3.5 rounded-xl border border-dashed border-slate-300 text-sm font-semibold text-slate-600 hover:bg-white/70 hover:text-slate-900 disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors">
                  <IconAdd className="w-4 h-4" aria-hidden="true" /> Bölim qöşiş
                </button>
                {(restorable.length > 0 || savedLayout) && (
                  <button type="button"
                    onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setBoardMenu({ at: { x: r.left, y: r.bottom + 6 }, tool: 'hidden' }) }}
                    className="h-10 px-3.5 rounded-xl border border-slate-200 bg-white/60 text-sm font-semibold text-slate-600 hover:bg-white hover:text-slate-900 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors">
                    <IconHide className="w-4 h-4" aria-hidden="true" /> {restorable.length > 0 ? `Yaşirilgan ustunlar: ${restorable.length}` : 'Taxta körinişi'}
                  </button>
                )}
              </div>
            )}
          </div>
          {boardMenu && (() => {
            const l = board.layout
            const done = (next: BoardLayout | null) => { void saveLayout(next) }
            let heading = 'Taxta'
            let items: BoardMenuItem[] = []
            let initialView: number | undefined
            if (boardMenu.column) {
              const key = boardMenu.column
              const g = l.groups.find(x => x.columns.includes(key))
              const col = board.groups.flatMap(x => x.columns).find(c => c.key === key)
              if (!g || !col) return null
              const i = g.columns.indexOf(key)
              const count = (ordersByColumn[key] || []).length
              heading = `Ustun: ${col.title}`
              items = [
                { kind: 'input', label: 'Nomini özgartiriş', icon: IconRename, value: col.title, submitLabel: 'Saqlaş', onSubmit: v => done(renameColumn(l, key, v)) },
                { kind: 'action', label: 'Çapga suriş', icon: IconMoveLeft, disabled: i === 0, onSelect: () => done(moveColumn(l, key, -1)) },
                { kind: 'action', label: 'Öngga suriş', icon: IconMoveRight, disabled: i === g.columns.length - 1, onSelect: () => done(moveColumn(l, key, 1)) },
                { kind: 'sub', label: 'Boşqa bölimga köçiriş', icon: IconMoveTo, items: l.groups.filter(x => x.id !== g.id).map(x => ({ label: x.title, onSelect: () => done(moveColumnTo(l, key, x.id)) })) },
                { kind: 'sep' },
                col.custom ? { kind: 'action', label: 'Ustunni öçiriş', icon: IconRemove, danger: true, onSelect: () => {
                  void (async () => {
                    if (count > 0 && !(await confirmDialog({
                      title: `«${col.title}» ustuni öçirilsinmi?`,
                      message: `Bu ustunda hozir ${count} ta buyurtma bor. Ustun öçirilsa ular öz bosqiçining ustuniga qaytadi (öçmaydi).`,
                      tone: 'warning', confirmLabel: 'Öçiriş', cancelLabel: 'Yöq',
                    }))) return
                    done(removeCustomColumn(l, key))
                  })()
                } } : { kind: 'action', label: 'Ustunni yaşiriş', icon: IconHide, danger: true, onSelect: () => {
                  void (async () => {
                    if (count > 0 && !(await confirmDialog({
                      title: `«${col.title}» ustuni yaşirilsinmi?`,
                      message: `Bu ustunda hozir ${count} ta buyurtma bor. Ustun yaşirilsa ular taxtada körinmay qoladi (öçmaydi). Ustunni taxta oxiridagi «Yaşirilgan ustunlar» orqali qaytarasiz.`,
                      tone: 'warning', confirmLabel: 'Yaşiriş', cancelLabel: 'Yöq',
                    }))) return
                    done(hideColumn(l, key))
                  })()
                } },
              ]
            } else if (boardMenu.group) {
              const id = boardMenu.group
              const i = l.groups.findIndex(x => x.id === id)
              const g = l.groups[i]
              if (!g) return null
              heading = `Bölim: ${g.title}`
              items = [
                { kind: 'input', label: 'Nomini özgartiriş', icon: IconRename, value: g.title, submitLabel: 'Saqlaş', onSubmit: v => done(renameGroup(l, id, v)) },
                { kind: 'action', label: 'Çapga suriş', icon: IconMoveLeft, disabled: i === 0, onSelect: () => done(moveGroup(l, id, -1)) },
                { kind: 'action', label: 'Öngga suriş', icon: IconMoveRight, disabled: i === l.groups.length - 1, onSelect: () => done(moveGroup(l, id, 1)) },
                ...(l.custom.length < MAX_CUSTOM_COLUMNS ? [{ kind: 'input', label: 'Ustun qöşiş', icon: IconAdd, value: '', placeholder: 'Masalan: Yetkazilmoqda', submitLabel: 'Qöşiş', onSubmit: (v: string) => done(addColumn(l, id, v)) } as BoardMenuItem] : []),
                { kind: 'sep' },
                { kind: 'action', label: 'Bölimni öçiriş', icon: IconRemove, danger: true, disabled: l.groups.length <= 1, onSelect: () => {
                  void (async () => {
                    if (g.columns.length > 0 && !(await confirmDialog({
                      title: `«${g.title}» bölimi öçirilsinmi?`,
                      message: `Içidagi ${g.columns.length} ta ustun taxtadan olinadi: tizim ustunlari yaşiriladi (ulardagi buyurtmalar körinmay qoladi, «Yaşirilgan ustunlar» orqali qaytarasiz), özingiz qöşgan ustunlar öçadi (buyurtmalari öz bosqiçiga qaytadi). Buyurtmalar öçmaydi.`,
                      tone: 'warning', confirmLabel: 'Öçiriş', cancelLabel: 'Yöq',
                    }))) return
                    done(removeGroup(l, id))
                  })()
                } },
              ]
            } else if (boardMenu.tool === 'add') {
              heading = 'Yangi bölim'
              items = [{ kind: 'input', label: 'Yangi bölim nomi', icon: IconAdd, value: '', placeholder: 'Masalan: Yetkazib beriş', submitLabel: 'Qöşiş', onSubmit: v => done(addGroup(l, v)) }]
              initialView = 0
            } else {
              heading = 'Taxta körinişi'
              items = [
                ...restorable.map((c): BoardMenuItem => ({
                  kind: 'action', label: `Qaytariş: ${c.title}`, icon: IconAdd,
                  onSelect: () => done(moveColumnTo(l, c.key, l.groups.some(x => x.id === COLUMN_HOME.get(c.key)) ? COLUMN_HOME.get(c.key)! : l.groups[l.groups.length - 1].id)),
                })),
                ...(restorable.length > 0 ? [{ kind: 'sep' } as BoardMenuItem] : []),
                { kind: 'action', label: 'Standart körinişga qaytariş', icon: IconReset, danger: true, disabled: !savedLayout, onSelect: () => {
                  void (async () => {
                    if (!(await confirmDialog({ title: 'Taxta standart körinişga qaytarilsinmi?', message: 'Özgartirilgan nomlar, tartib va qöşilgan bölimlar bekor böladi. Buyurtmalarga taʼsir qilmaydi.', tone: 'warning', confirmLabel: 'Qaytariş', cancelLabel: 'Yöq' }))) return
                    done(null)
                  })()
                } },
              ]
            }
            return <BoardMenu at={boardMenu.at} heading={heading} items={items} initialView={initialView} onClose={closeBoardMenu} />
          })()}
          <DragOverlay
            dropAnimation={{
              duration: 180,
              easing: 'cubic-bezier(0.18, 0.67, 0.6, 1.22)'
            }}
          >
            {activeId ? (() => {
              const order = orders.find(o => o.id === activeId)
              if (!order) return null
              const dragUrgency = getOrderUrgency(order)
              const title = order.order_items?.[0]?.name || order.order_name || 'Nomsiz buyurtma'
              // Bo'lingan buyurtma (Bosma / Bosmadan keyingi): qo'lda bir nechta qism "dasta" bo'lib turadi
              const parts = gatheredCount
              return (
                <div
                  style={{ width: draggedWidth ? `${draggedWidth}px` : undefined, maxWidth: '100vw', willChange: 'transform' }}
                  className="relative pointer-events-none select-none cursor-grabbing rotate-1"
                >
                  {/* Dasta qatlamlari — orqada, biroz siljigan */}
                  {parts > 2 && <div aria-hidden="true" className="drag-solid absolute inset-0 translate-x-2.5 translate-y-2.5 rounded-xl border border-slate-200 bg-white/80 shadow-sm" />}
                  {parts > 1 && <div aria-hidden="true" className="drag-solid absolute inset-0 translate-x-1.5 translate-y-1.5 rounded-xl border border-slate-200 bg-white shadow-sm" />}
                  <div className="drag-solid relative px-2.5 py-2.5 rounded-xl border border-blue-300 bg-white shadow-2xl ring-2 ring-blue-500/30">
                    <UrgencyMark urgency={order.stage === 'ready' ? null : dragUrgency === 'urgent' || dragUrgency === 'warning' ? dragUrgency : null} />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-500 tabular-nums">{formatOrderLabel(order).label}</span>
                      {parts > 1 && (
                        <span className="inline-flex items-center gap-1 text-2xs font-semibold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded-md">
                          {parts} qism birga
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-sm font-semibold text-slate-900 leading-snug line-clamp-2">{title}</p>
                    <p className="mt-0.5 text-xs text-slate-500 truncate">{formatClientLabel(order.client, order.hashtags?.[0] || '—')}</p>
                  </div>
                </div>
              )
            })() : null}
          </DragOverlay>
        </DndContext>
        </DesignChatContext.Provider>
        </EditAlertsContext.Provider>
        </KpiRatesContext.Provider>
      )}
      </PreviewUrlContext.Provider>
      </InnerPreviewContext.Provider>
      </CoverPreviewContext.Provider>
      </div>

      {/* ── ARCHIVE VIEW ── */}
      {visitedTabs.has('archive') && (
        <div className={activeTab === 'archive' ? 'space-y-3.5' : 'hidden'}>
          <ArchiveView
            search={archiveSearch}
            statusFilter={archiveStatusFilter}
            onCountsChange={setArchiveCounts}
            hideHeader={true}
            active={activeTab === 'archive'}
          />
        </div>
      )}
      </div>

      {pendingAdvance && pendingNextStage && (
        <ConfirmAdvanceModal
          order={pendingAdvance}
          nextStage={pendingNextStage}
          onConfirm={handleAdvanceConfirm}
          onClose={() => setPendingAdvance(null)}
        />
      )}

      {defectOrder && (
        <DefectModal order={defectOrder} onClose={() => setDefectOrder(null)} onDone={handleDefectDone} />
      )}

      {archiveModalOrders && (
        <ConfirmArchiveModal
          orders={archiveModalOrders}
          canSelf={isAdminUser || userRole === 'manager'}
          onConfirm={async (delivery) => {
            const list = archiveModalOrders
            setArchiveModalOrders(null)
            // Ketma-ket: har biri server tekshiruvidan o'tadi; har birida "Qaytariş" bildirishnomasi chiqadi
            for (const o of list) await updateOrderStage(o.id, 'delivered', undefined, delivery)
          }}
          onClose={() => setArchiveModalOrders(null)}
        />
      )}
    </div>
  )
}

export default function OrdersPage() {
  return (
    <MotionProvider>
    <Suspense fallback={
      <div className="p-4 sm:p-6 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <OrdersTabSwitcher activeTab="orders" />
        </div>
        <div className="h-8 bg-gray-200 rounded w-1/4 animate-pulse" />
      </div>
    }>
      <OrdersPageContent />
    </Suspense>
    </MotionProvider>
  )
}
