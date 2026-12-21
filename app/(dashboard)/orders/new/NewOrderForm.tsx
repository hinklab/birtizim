'use client'

// Yangi kitob buyurtmasi — bitta sahifa ("Kitob texnik ko'rsatkichi" asosida).
// Har bir kitob ALOHIDA buyurtma (alohida Kanban kartasi) bo'lib yaratiladi; Kanban'da bir ustundagi
// bir mijozning kitoblari bitta katta kartaga birlashadi.
// Tanlovga bog'liq maydonlar (Tikiliş, Daftar, muqova fayli) silliq ochiladi.
// Eski forma: EduSystem\legacy-backup\orders-new\page.tsx.bak

import { hasFeature } from '@/lib/company/features'
import { selectAll } from '@/lib/supabase/fetchAll'
import { requestIdFor } from '@/lib/utils/requestId'
import { PhoneInput } from '@/components/ui/phone-input'
import { confirmDialog } from '@/components/ui/app-dialog'
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, m, useReducedMotion, type Variants } from 'motion/react'
import { MotionProvider } from '@/components/motion/MotionProvider'
import { requiredWorkDays, urgencyForDaysLeft } from '@/lib/utils/capacity'
import { formatUzPhone } from '@/lib/phone'
import {
  UZ_REGIONS, calculateNextRetailSequence, calculateNextSequence, isRetailCode, nameFromCode, phoneProblem,
  slugifyNameForCode, telegramProblem, validateClientCode, baseNameForCode, clientHasNoPhone,
} from '@/lib/clients/rules'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import {
  AlertTriangle, ArrowLeft, BookOpen, CalendarDays, Check, ClipboardPlus, Clock, Pencil, Mic, Play, Video, ChevronDown, ChevronLeft, ChevronRight, Copy, FileText, Loader2, Plus, Search, Send, Trash2, Upload, X, RotateCcw, Image as ImageIcon,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'
import { formatClientOptionLabel } from '@/lib/orders/displayNumber'
import { fileDownloadUrl, uploadOrderFile, type UploadKind } from '@/lib/storage/uploadClient'
import { FileLinkChip } from '@/components/media/FileLinkChip'
import { useFileDrop } from '@/lib/hooks/useFileDrop'
import { MediaPlayer, type MediaKind } from '@/components/media/MediaPlayer'
import { PdfViewer } from '@/components/media/PdfViewer'
import { isPdfFile } from '@/components/media/usePdfViewer'
import { loadPdfJs } from '@/lib/pdf/loadPdfJs'
import { openLocalPdf } from '@/lib/pdf/openLocalPdf'
import { closePdf } from '@/lib/pdf/closePdf'
import { POSTPRESS_LABELS, POSTPRESS_OPS, type PostpressOp } from '@/lib/orders/workflow'
import {
  BINDINGS, BOOK_TYPES, COVER_PAPERS, COVER_SOURCES, COVER_TYPES, EMPTY_BOOK_SPEC, FORMATS, LAMINATIONS, PAPERS, isHardCover, isNoCover,
  PRINTERS, READING_SIDES, SIGNATURES, STAPLE_SIDES, STITCHINGS,
  normalizeSpec, optionLabel, parseSpec, postpressFromSpec, specChips, spineFromSpec, bookPages, isBooklet, printPagesFromPdf, usesTermokley, validateSpec,
  type BookSpec, type SpecErrors,
} from '@/lib/orders/bookSpec'

type ClientOption = {
  id: string
  client_code?: string
  first_name?: string
  last_name?: string
  company_name?: string
  phone_primary?: string
  type: string
  telegram_username?: string
}

type ArchiveFile = {
  id: string
  fileName: string
  sizeBytes: number
  uploadedAt: string
  orderNumber: string
  orderName: string
  /** Fayl olingan buyurtmada muqova Corel (.cdr) bor — dizaynersiz bosmaga o'tsa bo'ladi */
  coverReady?: boolean
  /** O'sha buyurtmaning muqova fayllari (dizaynersiz bosmaga o'tsa aynan shular nusxalanadi) va muqova rasmi */
  coverFiles?: string[]
  coverPreviewId?: string | null
  /** Shu kitob oldin qanday bosilgan (qayta pechatda menejer ko'rib to'ldiradi) */
  prev?: ArchivePrev | null
}
type ArchivePrev = {
  pages: number | null
  format: string | null
  paper: string | null
  coverType: string | null
  coverPaper: string | null
  lamination: string | null
  unitPrice: number | null
  copies: number | null
}

/** Qayta pechat: oldingi kitobning format, ichki/muqova qog'ozi va laminatsiyasi — faqat ro'yxatda bor qiymatlar */
function archivePrevSpec(p: ArchivePrev | null | undefined): Partial<BookSpec> {
  if (!p) return {}
  const has = (list: readonly { value: string }[], v: string | null) => (v && list.some((o) => o.value === v) ? v : null)
  const out: Partial<BookSpec> = {}
  const format = has(FORMATS, p.format)
  const paper = has(PAPERS, p.paper)
  const coverPaper = has(COVER_PAPERS, p.coverPaper)
  const lamination = has(LAMINATIONS, p.lamination)
  if (format) out.format = format as BookSpec['format']
  if (paper) out.paper = paper as BookSpec['paper']
  if (coverPaper) out.coverPaper = coverPaper as BookSpec['coverPaper']
  if (lamination) out.lamination = lamination as BookSpec['lamination']
  return out
}

/** Oldingi buyurtmadagi kitob: laminatsiya, bet, format, 1 dona narxi, muqova va ichki qog'oz */
function archivePrevItems(p: ArchivePrev | null | undefined): { label: string; value: string }[] {
  if (!p) return []
  const out: { label: string; value: string }[] = []
  const noCover = p.coverType === 'none'
  if (!noCover && p.lamination) out.push({ label: 'Laminatsiya', value: optionLabel('lamination', p.lamination) })
  if (p.pages) out.push({ label: 'Bet', value: String(p.pages) })
  if (p.format) out.push({ label: 'Format', value: optionLabel('format', p.format) })
  if (p.unitPrice) out.push({ label: '1 dona', value: `${fmtSum(p.unitPrice)} söm${p.copies ? ` (${p.copies} nusxa)` : ''}` })
  if (noCover) out.push({ label: 'Muqova', value: 'Muqovasiz' })
  else if (p.coverPaper) out.push({ label: 'Muqova qoğozi', value: optionLabel('coverPaper', p.coverPaper) })
  if (p.paper) out.push({ label: 'Içki qoğoz', value: optionLabel('paper', p.paper) })
  return out
}

type BookErrors =SpecErrors & Partial<Record<'copies' | 'pdf' | 'cover', string>>

/** Bitta kitob (forma ichidagi qoralama) → alohida buyurtma bo'lib yaratiladi */
/** Fayl nomidagi booklet belgisi: booklet, buklet, booklet16, booklet-24, Buklet_24 ... (egasi, 2026-11-28) */
const BOOKLET_IN_NAME = /b(?:oo|u)klet/i
const BOOKLET_TAG = /[\s_-]*b(?:oo|u)klet[\s_-]*\d*/gi

type BookDraft = {
  key: string
  spec: BookSpec
  copies: string
  pdfFile: File | null
  /** "Fayllari tayyor": ichki blok mijoz arxividan tanlanadi (qayta yuklanmaydi, R2 ichida nusxalanadi) */
  archiveFile: ArchiveFile | null
  /** "Fayl tayyor" — shu kitob uchun; belgilansa ichki blok mijoz arxividan tanlanadi */
  fileReady: boolean
  /** "Fayl tayyor"da: dizaynerga yuborish. Yo'q bo'lsa — arxivdagi tayyor fayl va muqova bilan to'g'ridan-to'g'ri Bosma */
  toDesigner: boolean
  /** "Dizayn kerak": logo, rasm va boshqa qo'shimcha fayllar */
  designFiles: File[]
  /** Dizayner uchun audio (.ogg, ovozli xabar) va video izohlar */
  briefMedia: File[]
  pagesGuessed: boolean
  /** PDF dan aniqlangan asl bet soni (A5 da "Sahifalar" = shuning yarmi — peçat betlari) */
  pdfPages: number | null
  /** Yuklangan PDF nomida "booklet"/"buklet" (booklet16, booklet24...) — fayl allaqaçon booklet, betlar ÷2 qilinmaydi */
  pdfBooklet?: boolean
  titleFromFile: boolean
  pagesStatus: 'idle' | 'detecting' | 'failed'
  postpress: PostpressOp[] | null // null — texnik ko'rsatkichdan avtomatik
  /** 1 kitob narxi (so'm): null — avto (Sozlamalar → Narxlar kalkulyatori), matn — menejer qo'lda kiritgan */
  unitPrice: string | null
}

/** Narxlar kalkulyatoridagi kitob narxi (format bo'yicha): 1 bet narxi va muqova */
type BookRate = { price_per_page: number; binding_fee: number }
/** Avto narx shu tarif bo'yicha hisoblanadi (kalkulyatordagi standart tarif) */
const PRICE_TARIFF = 'optimal'
const PRICE_TARIFF_LABEL = 'Optimal'
/** Mingliklar bo'sh joy bilan ajratiladi: 2500000 → "2 500 000" (brauzer tiliga bog'liq emas) */
const groupDigits = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
const fmtSum = (n: number) => groupDigits(String(Math.max(0, Math.round(n))))
/** Ulush → foiz: 0.1172 → "11,7%", 0.2 → "20%" */
const fmtPct = (share: number) => `${String(Math.round(share * 1000) / 10).replace('.', ',')}%`

/**
 * Pul maydoni: yozayotganda ham mingliklar ajratilib turadi ("50 000"). Qiymat — faqat raqamlar satri.
 * Kursor joyi saqlanadi (o'rtadan tahrirlaganda oxiriga sakramaydi).
 */
function MoneyInput({ id, value, onChange, onBlur, describedBy, className }: {
  id: string
  /** faqat raqamlar ("50000") yoki bo'sh */
  value: string
  onChange: (digits: string) => void
  onBlur?: () => void
  describedBy?: string
  className?: string
}) {
  const ref = useRef<HTMLInputElement>(null)
  const caretDigits = useRef<number | null>(null)
  const shown = groupDigits(value)
  useEffect(() => {
    const el = ref.current
    if (!el || caretDigits.current === null || document.activeElement !== el) return
    // Kursorni o'zidan oldingi raqamlar soni bo'yicha qayta qo'yamiz
    let pos = 0
    for (let seen = 0; pos < shown.length && seen < caretDigits.current; pos++) if (/\d/.test(shown[pos])) seen++
    el.setSelectionRange(pos, pos)
    caretDigits.current = null
  }, [shown])
  return (
    <input
      ref={ref}
      id={id}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={shown}
      placeholder="0"
      aria-describedby={describedBy}
      onChange={(ev) => {
        const raw = ev.target.value
        const caret = ev.target.selectionStart ?? raw.length
        caretDigits.current = raw.slice(0, caret).replace(/\D/g, '').length
        onChange(raw.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 12))
      }}
      onBlur={onBlur}
      className={className}
    />
  )
}

/** 1 kitobning avto narxi: sahifalar × 1 bet narxi + muqova. Sahifa/format yo'q yoki narx sozlanmagan — null */
function autoUnitPrice(b: BookDraft, rates: Record<string, BookRate>): number | null {
  const rate = rates[b.spec.format || '']
  // Kitobning haqiqiy sahifalari (tayyor booklet faylda — fayl betlari ×2)
  const pages = bookPages(b.spec) || 0
  if (!rate || pages <= 0) return null
  return pages * rate.price_per_page + rate.binding_fee
}
/** Amaldagi 1 kitob narxi: qo'lda kiritilgan bo'lsa — o'sha, aks holda avto */
function unitPriceOf(b: BookDraft, rates: Record<string, BookRate>): number {
  // Bepul namuna — kitob tekin
  if (b.spec.freeSample) return 0
  // '' — menejer maydonni o'chirib, yangi narx yozmoqda (hozircha 0)
  if (b.unitPrice !== null) return Math.max(0, Math.round(Number(b.unitPrice) || 0))
  return autoUnitPrice(b, rates) ?? 0
}
const copiesOf = (b: BookDraft) => Math.max(1, Math.floor(Number(b.copies) || 1))

function newBook(spec?: Partial<BookSpec>): BookDraft {
  return {
    key: Math.random().toString(36).slice(2),
    spec: { ...EMPTY_BOOK_SPEC, ...spec },
    copies: '1',
    pdfFile: null,
    archiveFile: null,
    fileReady: false,
    toDesigner: false,
    designFiles: [],
    briefMedia: [],
    pagesGuessed: false,
    pdfPages: null,
    titleFromFile: false,
    pagesStatus: 'idle',
    postpress: null,
    unitPrice: null,
  }
}

/**
 * To'g'ridan-to'g'ri Bosma (dizaynersiz): "Fayl tayyor", arxivdan fayl tanlangan, o'sha buyurtmada muqova Corel bor,
 * muqova "Dizayn kerak" emas va menejer "Dizaynerga yuborish"ni yoqmagan.
 */
function goesDirectToPrint(b: BookDraft): boolean {
  // Muqovasiz: muqova fayli kerak emas — arxivdagi tayyor ichki blok yetadi
  if (isNoCover(b.spec)) return b.fileReady && Boolean(b.archiveFile) && !b.toDesigner
  return b.fileReady && Boolean(b.archiveFile?.coverReady) && b.spec.coverSource !== 'design' && !b.toDesigner
}
/** Nega dizaynerga majburan tushadi (bo'lmasa — null) */
function designerRequiredReason(b: BookDraft): string | null {
  if (isNoCover(b.spec)) return null
  if (b.spec.coverSource === 'design') return 'Muqova "Dizayn kerak" — dizaynerga tuşadi'
  if (b.archiveFile && !b.archiveFile.coverReady) return 'Bu fayl olingan buyurtmada muqova Corel (.cdr) yöq — dizaynerga tuşadi'
  return null
}

/** Fayl olib tashlanganda: fayldan avto olingan nom va sahifalar tozalanadi; qo'lda kiritilgani qoladi */
function clearedFromFile(x: BookDraft): Partial<BookDraft> {
  return {
    pagesGuessed: false,
    pdfPages: null,
    pdfBooklet: false,
    titleFromFile: false,
    pagesStatus: 'idle',
    spec: { ...x.spec, bookletFile: x.fileReady, title: x.titleFromFile ? '' : x.spec.title, pages: x.pagesGuessed ? null : x.spec.pages },
  }
}

// ─── Kichik UI qismlari ───────────────────────────────────────────────────────

/** Tanlovga bog'liq qism — silliq ochiladi/yopiladi (globals.css: .smooth-slide-banner) */
function Reveal({ open, children }: { open: boolean; children: React.ReactNode }) {
  return (
    // !mt-0: ota-ona space-y yopiq bo'limga ham bo'shliq bermasin; ochiqda bo'shliqni ichki pt-3 beradi
    <div className="smooth-slide-banner !mt-0" data-state={open ? 'open' : 'closed'} aria-hidden={!open}>
      <div className="smooth-slide-banner-inner">
        {/* yopiq bo'lganda ichidagi tugmalar Tab bilan tanlanmasin */}
        <div {...(!open ? { inert: true } : {})} className="pt-3 space-y-3">{children}</div>
      </div>
    </div>
  )
}

function FieldError({ id, msg }: { id: string; msg?: string }) {
  if (!msg) return null
  return <p id={id} className="mt-1 text-xs text-red-600">{msg}</p>
}

/** Excel'dagi kabi bitta variant tanlash (majburiy) — ixcham pill tugmalar */
function Choice<T extends string>({
  name, label, options, value, onChange, error,
}: {
  name: string
  label: string
  options: readonly { value: T; label: string }[]
  value: string | undefined
  onChange: (v: T) => void
  error?: string
}) {
  const errId = `${name}-error`
  return (
    <div role="radiogroup" aria-label={label} aria-describedby={error ? errId : undefined} aria-invalid={Boolean(error)}>
      <p className="text-sm font-medium text-slate-800 mb-1">
        {label} <span className="text-red-600" aria-hidden="true">*</span>
      </p>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const active = value === o.value
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(o.value)}
              className={cn(
                // 32 px (oldin 36): forma bir ekranga sig'sin (HOLAT.md 6.1, Y3)
                'min-h-[calc(32*var(--px))] px-3 rounded-lg border text-sm font-medium transition-colors inline-flex items-center gap-1.5 whitespace-nowrap',
                active
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : error
                    ? 'border-red-300 bg-white text-slate-700 hover:border-red-400'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
              )}
            >
              {active && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
              {o.label}
            </button>
          )
        })}
      </div>
      <FieldError id={errId} msg={error} />
    </div>
  )
}

/** Kitob ikonkasi: tik (knijniy) yoki yotiq (albomniy) to'rtburchak, chap tomonida kitob qirrasi */
function BookShapeIcon({ landscape }: { landscape: boolean }) {
  // 56×56 maydon ichida markazlashgan: tik 28×38, yotiq 40×28
  const w = landscape ? 40 : 28
  const h = landscape ? 28 : 38
  const x = (56 - w) / 2 - 1.5
  const y = (56 - h) / 2 - 1.5
  return (
    <svg width="28" height="28" viewBox="0 0 56 56" aria-hidden="true" className="shrink-0">
      {/* sahifalar qirrasi (orqadagi soya) */}
      <rect x={x + 3} y={y + 3} width={w} height={h} rx="3" fill="currentColor" opacity="0.15" />
      {/* muqova */}
      <rect x={x} y={y} width={w} height={h} rx="3" fill="white" stroke="currentColor" strokeWidth="1.75" />
      {/* kitob qirrasi (koreshok) */}
      <line x1={x + 6} y1={y} x2={x + 6} y2={y + h} stroke="currentColor" strokeWidth="1.75" />
      {/* sarlavha chiziqlari */}
      <line x1={x + 11} y1={y + 8} x2={x + w - 5} y2={y + 8} stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" opacity="0.6" />
      <line x1={x + 11} y1={y + 13} x2={x + w - 10} y2={y + 13} stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" opacity="0.35" />
    </svg>
  )
}

/** Kitob turi — katta, ko'zga tashlanadigan ikonkali tanlov */
function BookTypeChoice({
  name, value, onChange, error,
}: {
  name: string
  value: string | undefined
  onChange: (v: (typeof BOOK_TYPES)[number]['value']) => void
  error?: string
}) {
  const errId = `${name}-error`
  return (
    <div role="radiogroup" aria-label="Kitob turi" aria-describedby={error ? errId : undefined} aria-invalid={Boolean(error)}>
      <p className="text-sm font-medium text-slate-800 mb-1">
        Kitob turi <span className="text-red-600" aria-hidden="true">*</span>
      </p>
      <div className="grid grid-cols-2 gap-2">
        {BOOK_TYPES.map((o) => {
          const active = value === o.value
          const landscape = o.value === 'albomniy'
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={`${o.label} (${landscape ? 'yotiq' : 'tik'})`}
              onClick={() => onChange(o.value)}
              className={cn(
                // ikonka chapda alohida "plitka"da, matn o'ngda — kartada havo bor
                'relative flex items-center gap-2 rounded-lg border p-1 pr-3 text-left transition-all',
                'focus-visible:outline-offset-2',
                active
                  ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900'
                  : error
                    ? 'border-red-300 bg-white hover:border-red-400'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
              )}
            >
              <span className={cn('rounded-md shrink-0 transition-colors',
                active ? 'bg-white text-slate-900' : 'bg-slate-100 text-slate-400')}>
                <BookShapeIcon landscape={landscape} />
              </span>
              <span className="min-w-0 text-sm">
                <span className={cn('font-semibold', active ? 'text-slate-900' : 'text-slate-800')}>{o.label}</span>
                <span className="text-xs text-slate-500"> · {landscape ? 'yotiq' : 'tik'}</span>
              </span>
              <span aria-hidden="true" className={cn(
                'ml-auto w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors',
                active ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white'
              )}>
                {active && <Check className="w-3 h-3" strokeWidth={3} />}
              </span>
            </button>
          )
        })}
      </div>
      <FieldError id={errId} msg={error} />
    </div>
  )
}

// ─── Sana (kun.oy.yil) ────────────────────────────────────────────────────────

/** Mahalliy bugungi sana, YYYY-MM-DD */
function todayIso() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
/** Istalgan sana (ISO/timestamp) → kk.oo.yyyy, mahalliy vaqt bo'yicha */
function formatDmy(v: string) {
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? '' : `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`
}
function isoToDmy(iso: string) {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return m ? `${m[3]}.${m[2]}.${m[1]}` : ''
}
/** "kk.oo.yyyy" → YYYY-MM-DD; noto'g'ri sana bo'lsa null */
function dmyToIso(s: string): string | null {
  const m = s.match(/^(\d{2})\.(\d{2})\.(\d{4})$/)
  if (!m) return null
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const dt = new Date(y, mo - 1, d)
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null
  return `${m[3]}-${m[2]}-${m[1]}`
}

const MONTHS = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr']
const WEEKDAYS = ['Du', 'Se', 'Ço', 'Pa', 'Ju', 'Şa', 'Ya']
const pad2 = (n: number) => String(n).padStart(2, '0')
const toIso = (y: number, m: number, d: number) => `${y}-${pad2(m + 1)}-${pad2(d)}`

/** Kun rangi — muddat xavfi (Kanban kartasidagi qoida bilan bir xil): qizil / sariq / yashil */
const DAY_TONE = {
  urgent: 'bg-red-50 text-red-700 hover:bg-red-100',
  warning: 'bg-amber-50 text-amber-800 hover:bg-amber-100',
  normal: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100',
} as const
const DAY_TONE_DOT = { urgent: 'bg-red-500', warning: 'bg-amber-400', normal: 'bg-emerald-500' } as const
const DAY_TONE_LABEL = { urgent: 'Şoşilinç', warning: 'Örtaça', normal: 'Bemalol' } as const
const DAY_MS = 86_400_000

// ── Kalendar harakati (variantlar komponentdan tashqarida — har renderda yangi obyekt yaratilmaydi)
const CAL_SPRING = { type: 'spring', stiffness: 520, damping: 34, mass: 0.8 } as const
/** Kun katagi: bugundan boshlab to'lqin (uzoqlik — qator + ustun farqi) */
const DAY_CELL: Variants = {
  hidden: { opacity: 0, scale: 0.82 },
  show: (dist: number) => ({ opacity: 1, scale: 1, transition: { ...CAL_SPRING, delay: 0.05 + Math.min(dist, 14) * 0.018 } }),
}
/** Oy to'ri: keyingi oy — o'ngdan, oldingi oy — chapdan */
const MONTH_GRID: Variants = {
  enter: (dir: number) => ({ x: dir * 28, opacity: 0 }),
  center: { x: 0, opacity: 1, transition: CAL_SPRING },
  exit: (dir: number) => ({ x: dir * -28, opacity: 0, transition: { duration: 0.14, ease: [0.4, 0, 1, 1] } }),
}
const daysBetween = (fromIso: string, toIso: string) =>
  Math.round((Date.UTC(+toIso.slice(0, 4), +toIso.slice(5, 7) - 1, +toIso.slice(8, 10)) -
    Date.UTC(+fromIso.slice(0, 4), +fromIso.slice(5, 7) - 1, +fromIso.slice(8, 10))) / DAY_MS)

/**
 * Saytning o'z uslubidagi kalendar (dushanbadan boshlanadi, bugundan oldingi kunlar o'chiq).
 * Sahifa ustida ochiladi (portal, fixed) — sahifani surmaydi; pastda joy bo'lmasa — maydon ustida.
 * Kunlar bo'yalgan: shu buyurtmaga kerakli ish kunlariga qarab qizil (shoshilinch), sariq (o'rtacha), yashil (bemalol).
 */
function CalendarPopover({
  value, min, onPick, onClose, anchorRef, popRef, requiredDays,
}: {
  value: string
  min: string
  onPick: (iso: string) => void
  onClose: () => void
  /** Kalendar shu element (sana maydoni) tagida ochiladi */
  anchorRef: React.RefObject<HTMLElement>
  popRef: React.RefObject<HTMLDivElement>
  /** Shu buyurtmani tayyorlashga kerakli ish kunlari (kitob ko'rsatkichlaridan) */
  requiredDays: number
}) {
  const reduce = !!useReducedMotion()
  const [pos, setPos] = useState<{ top: number; left: number; up: boolean } | null>(null)
  useLayoutEffect(() => {
    const place = () => {
      const a = anchorRef.current?.getBoundingClientRect()
      const p = popRef.current
      if (!a || !p) return
      const w = p.offsetWidth, h = p.offsetHeight, gap = 6, edge = 8
      const left = Math.min(Math.max(edge, a.right - w), window.innerWidth - w - edge)
      const below = a.bottom + gap
      const up = below + h > window.innerHeight - edge && a.top - gap - h > edge
      setPos({ top: up ? a.top - gap - h : below, left, up })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
  }, [anchorRef, popRef])
  const start = value || min
  const [view, setView] = useState(() => ({ y: Number(start.slice(0, 4)), m: Number(start.slice(5, 7)) - 1 }))
  const [focusIso, setFocusIso] = useState(start)
  const gridRef = useRef<HTMLDivElement>(null)
  const minY = Number(min.slice(0, 4))
  const minM = Number(min.slice(5, 7)) - 1
  const canPrev = view.y > minY || (view.y === minY && view.m > minM)

  const first = new Date(view.y, view.m, 1)
  const lead = (first.getDay() + 6) % 7 // dushanba = 0
  const daysInMonth = new Date(view.y, view.m + 1, 0).getDate()
  const cells: ({ d: number; iso: string } | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => ({ d: i + 1, iso: toIso(view.y, view.m, i + 1) })),
  ]
  while (cells.length % 7) cells.push(null)

  const [dir, setDir] = useState(1)
  const [ripple, setRipple] = useState(true)
  const shiftMonth = (delta: number) => {
    setDir(delta > 0 ? 1 : -1)
    setRipple(false)
    setView((v) => {
      const dt = new Date(v.y, v.m + delta, 1)
      return { y: dt.getFullYear(), m: dt.getMonth() }
    })
  }

  // Klaviatura: strelkalar bilan kun bo'ylab yurish, Enter — tanlash, Esc — yopish
  useEffect(() => {
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-iso="${focusIso}"]`)?.focus()
  }, [focusIso, view])
  function onKey(e: React.KeyboardEvent) {
    if (e.key === 'Escape') { e.preventDefault(); onClose(); return }
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key as string]
    if (!step) return
    e.preventDefault()
    const [y, m, d] = focusIso.split('-').map(Number)
    const dt = new Date(y, m - 1, d + step)
    const iso = toIso(dt.getFullYear(), dt.getMonth(), dt.getDate())
    if (iso < min) return
    if (dt.getMonth() !== view.m || dt.getFullYear() !== view.y) { setDir(step > 0 ? 1 : -1); setRipple(false) }
    setView({ y: dt.getFullYear(), m: dt.getMonth() })
    setFocusIso(iso)
  }

  const today = todayIso()
  // To'lqin markazi: tanlangan kun, bo'lmasa bugun (shu oyda bo'lsa), bo'lmasa oyning boshi
  const originIso = [value, today].find((x) => x && x.slice(0, 7) === toIso(view.y, view.m, 1).slice(0, 7))
  const originIdx = Math.max(0, cells.findIndex((c) => c?.iso === originIso))
  const distOf = (i: number) => Math.abs(Math.floor(i / 7) - Math.floor(originIdx / 7)) + Math.abs((i % 7) - (originIdx % 7))
  const monthKey = `${view.y}-${view.m}`
  return createPortal(
    <m.div
      ref={popRef}
      role="dialog"
      aria-label="Kalendar"
      onKeyDown={onKey}
      // Kalendar tugmasi burchagidan ochiladi (pastga — o'ng-yuqori, yuqoriga — o'ng-pastki burchakdan)
      initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: pos?.up ? 8 : -8 }}
      animate={{ opacity: 1, scale: 1, y: 0, transition: reduce ? { duration: 0.15 } : CAL_SPRING }}
      exit={reduce ? { opacity: 0, transition: { duration: 0.1 } } : { opacity: 0, scale: 0.97, y: pos?.up ? 4 : -4, transition: { duration: 0.14, ease: [0.4, 0, 1, 1] } }}
      style={{
        top: pos?.top ?? -9999, left: pos?.left ?? -9999, visibility: pos ? 'visible' : 'hidden',
        transformOrigin: pos?.up ? '90% 100%' : '90% 0%',
      }}
      className="fixed z-[9500] w-[calc(300*var(--px))] rounded-xl border border-slate-200 bg-white p-3 shadow-xl"
    >
      <div className="flex items-center justify-between mb-2">
        <button type="button" onClick={() => shiftMonth(-1)} disabled={!canPrev} aria-label="Oldingi oy"
          className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-transparent">
          <ChevronLeft className="w-4 h-4" aria-hidden="true" />
        </button>
        <div className="relative h-5 flex-1 overflow-hidden text-center" aria-live="polite">
          <AnimatePresence initial={false} mode="popLayout" custom={dir}>
            <m.p
              key={monthKey}
              custom={dir}
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: dir * 10 }}
              animate={{ opacity: 1, y: 0, transition: reduce ? { duration: 0.15 } : CAL_SPRING }}
              exit={reduce ? { opacity: 0, transition: { duration: 0.1 } } : { opacity: 0, y: dir * -10, transition: { duration: 0.12 } }}
              className="text-sm font-semibold text-slate-900"
            >
              {MONTHS[view.m]} {view.y}
            </m.p>
          </AnimatePresence>
        </div>
        <button type="button" onClick={() => shiftMonth(1)} aria-label="Keyingi oy"
          className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100">
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
      <div className="grid grid-cols-7 mb-1" aria-hidden="true">
        {WEEKDAYS.map((w, i) => (
          <span key={w} className={cn('h-7 flex items-center justify-center text-2xs font-semibold', i === 6 ? 'text-red-500' : 'text-slate-400')}>{w}</span>
        ))}
      </div>
      <div ref={gridRef} className="relative overflow-hidden">
      <AnimatePresence initial={false} mode="popLayout" custom={dir}>
      <m.div
        key={monthKey}
        role="grid"
        custom={dir}
        variants={reduce ? undefined : MONTH_GRID}
        initial={reduce ? { opacity: 0 } : 'enter'}
        animate={reduce ? { opacity: 1 } : 'center'}
        exit={reduce ? { opacity: 0 } : 'exit'}
        className="grid grid-cols-7 gap-0.5"
      >
        {cells.map((c, i) => {
          if (!c) return <span key={`e${i}`} />
          const disabled = c.iso < min
          const selected = c.iso === value
          const isToday = c.iso === today
          const tone = disabled ? null : urgencyForDaysLeft(daysBetween(today, c.iso), requiredDays)
          return (
            <m.button
              key={c.iso}
              // Birinchi ochilishda — bugundan to'lqin bo'lib chiqadi; oy almashganda to'r butunligicha suriladi
              custom={distOf(i)}
              variants={DAY_CELL}
              initial={ripple && !reduce ? 'hidden' : false}
              animate="show"
              type="button"
              data-iso={c.iso}
              disabled={disabled}
              tabIndex={c.iso === focusIso ? 0 : -1}
              aria-pressed={selected}
              aria-label={`${c.d} ${MONTHS[view.m]} ${view.y}${isToday ? ', bugun' : ''}${tone ? ', ' + DAY_TONE_LABEL[tone].toLowerCase() : ''}`}
              onClick={() => onPick(c.iso)}
              className={cn(
                'h-9 rounded-lg text-sm tabular-nums transition-colors',
                disabled && 'text-slate-300 cursor-not-allowed',
                tone && !selected && cn(DAY_TONE[tone], 'font-medium'),
                selected && 'bg-slate-900 text-white font-semibold',
                isToday && !selected && 'ring-1 ring-inset ring-slate-400 font-semibold'
              )}
            >
              {c.d}
            </m.button>
          )
        })}
      </m.div>
      </AnimatePresence>
      </div>
      {/* Ranglar nimani bildiradi — menejer qaysi kunga qo'yish mumkinligini bir qarashda ko'radi */}
      <div className="mt-2.5 rounded-lg bg-slate-50 px-2.5 py-2">
        <p className="text-2xs leading-snug text-slate-600">
          Bu buyurtmaga taxminan <b className="font-semibold text-slate-800">{requiredDays} iş kuni</b> kerak
        </p>
        <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-2xs text-slate-600">
          {(['urgent', 'warning', 'normal'] as const).map((t) => (
            <li key={t} className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className={cn('h-2.5 w-2.5 rounded-full', DAY_TONE_DOT[t])} />
              {DAY_TONE_LABEL[t]}
            </li>
          ))}
        </ul>
      </div>
      <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-100">
        <button type="button" onClick={() => onPick('')} className="text-xs font-semibold text-slate-500 hover:text-red-600 px-1.5 py-1">
          Tozalaş
        </button>
        <button type="button" onClick={() => onPick(today)} className="text-xs font-semibold text-blue-700 hover:underline px-1.5 py-1">
          Bugun
        </button>
      </div>
    </m.div>,
    document.body
  )
}

/**
 * Sana maydoni: har doim kun.oy.yil ko'rinishida (brauzer tiliga bog'liq emas), kalendar tugmasi bilan.
 * Bugundan oldingi sanani na kalendarda, na qo'lda kiritib bo'lmaydi.
 */
/** "HH:MM" to'g'rimi (00:00–23:59) */
const isValidTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)

/** Toshkentda hozir: [soat, daqiqa] */
function nowTashkentHM(): [number, number] {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tashkent', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date()).map((x) => [x.type, x.value]))
  return [Number(p.hour), Number(p.minute)]
}

/**
 * Soat maydoni: tugma (ichida tanlangan soat) — bosilganda g'ildirakli tanlagich ochiladi.
 * Klaviaturada raqam yozib bo'lmaydi; g'ildirakni sichqoncha g'ildiragi, sudrash, barmoq yoki strelkalar aylantiradi.
 */
function TimeField({ id, value, onChange, open, setOpen, dateIso, error }: {
  id: string
  value: string
  onChange: (hhmm: string) => void
  open: boolean
  setOpen: (v: boolean | ((o: boolean) => boolean)) => void
  /** Tanlangan sana — bugun bo'lsa o'tib ketgan soatlar xira va tanlab bo'lmaydi */
  dateIso: string
  error?: string
}) {
  const btnRef = useRef<HTMLButtonElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (!btnRef.current?.contains(t) && !popRef.current?.contains(t)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open, setOpen])
  return (
    <>
      <button
        ref={btnRef}
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={value ? `Soat ${value}, özgartiriş` : 'Soatni tanlaş'}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'w-[calc(100*var(--px))] shrink-0 h-10 px-2.5 rounded-lg border bg-white text-sm tabular-nums inline-flex items-center justify-center gap-1.5 outline-none transition-colors',
          error ? 'border-red-300' : open ? 'border-slate-400' : 'border-slate-200 hover:border-slate-300 focus-visible:border-slate-400'
        )}
      >
        <Clock className={cn('w-4 h-4 shrink-0', value ? 'text-slate-700' : 'text-slate-400')} aria-hidden="true" />
        <span className={value ? 'font-semibold text-slate-900' : 'text-slate-400'}>{value || 'ss:dd'}</span>
      </button>
      <MotionProvider>
        <AnimatePresence>
          {open && (
            <TimePopover
              key="time"
              value={value}
              dateIso={dateIso}
              anchorRef={btnRef}
              popRef={popRef}
              onPick={(t) => { onChange(t); setOpen(false); btnRef.current?.focus() }}
              onClear={() => { onChange(''); setOpen(false); btnRef.current?.focus() }}
              onClose={() => { setOpen(false); btnRef.current?.focus() }}
            />
          )}
        </AnimatePresence>
      </MotionProvider>
    </>
  )
}

const QUICK_TIMES = ['09:00', '12:00', '15:00', '18:00']

function TimePopover({ value, dateIso, anchorRef, popRef, onPick, onClear, onClose }: {
  value: string
  dateIso: string
  anchorRef: React.RefObject<HTMLElement>
  popRef: React.RefObject<HTMLDivElement>
  onPick: (hhmm: string) => void
  onClear: () => void
  onClose: () => void
}) {
  const reduce = !!useReducedMotion()
  const [pos, setPos] = useState<{ top: number; left: number; up: boolean } | null>(null)
  useLayoutEffect(() => {
    const place = () => {
      const a = anchorRef.current?.getBoundingClientRect()
      const p = popRef.current
      if (!a || !p) return
      const w = p.offsetWidth, h = p.offsetHeight, gap = 6, edge = 8
      const left = Math.min(Math.max(edge, a.right - w), window.innerWidth - w - edge)
      const below = a.bottom + gap
      const up = below + h > window.innerHeight - edge && a.top - gap - h > edge
      setPos({ top: up ? a.top - gap - h : below, left, up })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
  }, [anchorRef, popRef])

  const isToday = dateIso === todayIso()
  const [nowH, nowM] = nowTashkentHM()
  // Boshlang'ich: tanlangan soat; yo'q bo'lsa — bugun uchun keyingi to'liq soat, boshqa kunga 10:00
  const [h, setH] = useState(() => (isValidTime(value) ? Number(value.slice(0, 2)) : isToday ? Math.min(23, nowH + 1) : 10))
  const [mm, setMm] = useState(() => (isValidTime(value) ? Number(value.slice(3, 5)) : 0))
  const past = isToday && (h < nowH || (h === nowH && mm <= nowM))
  const hhmm = `${pad2(h)}:${pad2(mm)}`

  return createPortal(
    <m.div
      ref={popRef}
      role="dialog"
      aria-label="Soatni tanlaş"
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onClose() } }}
      initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: pos?.up ? 8 : -8 }}
      animate={{ opacity: 1, scale: 1, y: 0, transition: reduce ? { duration: 0.15 } : CAL_SPRING }}
      exit={reduce ? { opacity: 0, transition: { duration: 0.1 } } : { opacity: 0, scale: 0.97, y: pos?.up ? 4 : -4, transition: { duration: 0.14, ease: [0.4, 0, 1, 1] } }}
      style={{
        top: pos?.top ?? -9999, left: pos?.left ?? -9999, visibility: pos ? 'visible' : 'hidden',
        transformOrigin: pos?.up ? '85% 100%' : '85% 0%',
      }}
      className="fixed z-[9500] w-[calc(248*var(--px))] rounded-xl border border-slate-200 bg-white p-3 shadow-xl"
    >
      {/* Katta ko'rinishdagi tanlangan soat — raqam almashganda yuqoriga/pastga varaqlanadi */}
      <div className="flex items-center justify-center gap-1 pb-2 text-[length:calc(30*var(--px))] font-bold leading-none tabular-nums text-slate-900" aria-live="polite">
        <FlipNum value={pad2(h)} reduce={reduce} />
        <span className="pb-1 text-slate-400">:</span>
        <FlipNum value={pad2(mm)} reduce={reduce} />
      </div>

      <div className="relative flex items-stretch justify-center gap-2">
        {/* Markaziy tanlov chizig'i */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-1 top-1/2 h-9 -translate-y-1/2 rounded-lg bg-slate-100" />
        <Wheel label="Soat" count={24} value={h} onChange={setH} dim={(i) => isToday && i < nowH} reduce={reduce} />
        <span aria-hidden="true" className="relative z-10 self-center text-xl font-bold text-slate-400">:</span>
        <Wheel label="Daqiqa" count={60} value={mm} onChange={setMm} dim={(i) => isToday && h === nowH && i <= nowM} reduce={reduce} />
      </div>

      <div className="mt-2.5 grid grid-cols-4 gap-1">
        {QUICK_TIMES.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => { setH(Number(t.slice(0, 2))); setMm(Number(t.slice(3, 5))) }}
            className={cn('h-7 rounded-md text-xs font-semibold tabular-nums transition-colors',
              hhmm === t ? 'bg-slate-900 text-white' : 'bg-slate-50 text-slate-600 hover:bg-slate-100')}
          >
            {t}
          </button>
        ))}
      </div>

      {past && <p className="mt-2 text-2xs font-medium text-rose-600">Bu soat bugun allaqaçon ötib ketgan</p>}

      <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-100">
        <button type="button" onClick={onClear} className="text-xs font-semibold text-slate-500 hover:text-red-600 px-1.5 py-1">
          Tozalaş
        </button>
        <button
          type="button"
          disabled={past}
          onClick={() => onPick(hhmm)}
          className="h-8 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
        >
          Tayyor
        </button>
      </div>
    </m.div>,
    document.body
  )
}

/** Ikki xonali son — almashganda eski raqam yuqoriga ketib, yangisi pastdan chiqadi */
function FlipNum({ value, reduce }: { value: string; reduce: boolean }) {
  return (
    <span className="relative inline-flex h-[calc(34*var(--px))] w-[calc(38*var(--px))] justify-center overflow-hidden">
      <AnimatePresence initial={false} mode="popLayout">
        <m.span
          key={value}
          initial={reduce ? { opacity: 0 } : { y: 22, opacity: 0 }}
          animate={{ y: 0, opacity: 1, transition: reduce ? { duration: 0.12 } : { type: 'spring', stiffness: 520, damping: 32 } }}
          exit={reduce ? { opacity: 0, transition: { duration: 0.1 } } : { y: -22, opacity: 0, transition: { duration: 0.14 } }}
          className="absolute inset-0 flex items-center justify-center"
        >
          {value}
        </m.span>
      </AnimatePresence>
    </span>
  )
}

const WHEEL_ITEM = 36
const WHEEL_ROWS = 5
/**
 * Baraban g'ildirak: raqamlar silindr sirtida aylanadi (markazdan uzoqlashgani egiladi va xiralashadi).
 * Sichqoncha g'ildiragi — bir pog'onaga bir raqam; sichqoncha bilan sudrash; barmoq bilan surish (snap);
 * raqamni bosish; strelkalar (PageUp/PageDown — 5 tadan).
 */
function Wheel({ label, count, value, onChange, dim, reduce }: {
  label: string
  count: number
  value: number
  onChange: (n: number) => void
  dim: (i: number) => boolean
  reduce: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const valueRef = useRef(value)
  valueRef.current = value
  const settleTimer = useRef<number | undefined>(undefined)
  const dragging = useRef<{ y: number; top: number } | null>(null)
  // Dastur o'zi aylantirayotgan raqam: shu yetib kelguncha oraliq holat "tanlandi" deb olinmaydi
  const target = useRef<number | null>(null)
  const clamp = (n: number) => Math.max(0, Math.min(count - 1, n))
  /** Tezda ketma-ket bosilganda ham har biri oxirgi qiymatdan sanalsin */
  const set = (n: number) => { valueRef.current = n; onChange(n) }

  // Har bir raqamning burilishi markazdan uzoqligiga qarab (to'g'ridan-to'g'ri stil — har kadrda React render yo'q)
  const paint = useCallback(() => {
    const el = ref.current
    if (!el) return
    const top = el.scrollTop
    el.querySelectorAll<HTMLElement>('[data-i]').forEach((node) => {
      const d = (Number(node.dataset.i) * WHEEL_ITEM - top) / WHEEL_ITEM
      const ad = Math.min(Math.abs(d), 3)
      node.style.transform = reduce ? '' : `rotateX(${(-d * 22).toFixed(1)}deg) scale(${(1 - ad * 0.07).toFixed(3)})`
      node.style.opacity = String(Math.max(0.15, 1 - ad * 0.32))
    })
  }, [reduce])

  useLayoutEffect(() => {
    if (ref.current) ref.current.scrollTop = value * WHEEL_ITEM
    paint()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Qiymat tashqaridan (tez tanlov, strelka, bosish) o'zgarsa — g'ildirak shu raqamga aylanadi
  useEffect(() => {
    const el = ref.current
    if (!el || dragging.current) return
    if (Math.round(el.scrollTop / WHEEL_ITEM) !== value || el.scrollTop % WHEEL_ITEM !== 0) {
      target.current = value
      el.scrollTo({ top: value * WHEEL_ITEM, behavior: reduce ? 'auto' : 'smooth' })
    }
  }, [value, reduce])

  // Sichqoncha g'ildiragi: bir pog'ona — bitta raqam (brauzer odatdagidek 3–4 tasini o'tkazib yubormasin)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let acc = 0
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      acc += e.deltaY
      if (Math.abs(acc) < 30) return
      const step = acc > 0 ? 1 : -1
      acc = 0
      set(clamp(valueRef.current + step))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [onChange]) // eslint-disable-line react-hooks/exhaustive-deps

  const onScroll = () => {
    requestAnimationFrame(paint)
    window.clearTimeout(settleTimer.current)
    // Aylanish to'xtagach — markazdagi raqam tanlanadi
    settleTimer.current = window.setTimeout(() => {
      const el = ref.current
      if (!el || dragging.current) return
      const idx = clamp(Math.round(el.scrollTop / WHEEL_ITEM))
      if (target.current !== null) {
        // Dastur aylantirayotgan edi: yetib kelgan bo'lsa — tamom, yetmagan bo'lsa — kutamiz
        if (idx === target.current) target.current = null
        return
      }
      if (idx !== valueRef.current) set(idx)
    }, 120)
  }
  // Foydalanuvchi o'zi ushlasa — dastur aylantirishi bekor, endi uning harakati hisoblanadi
  const userTakesOver = () => { target.current = null }

  return (
    <div
      ref={ref}
      role="spinbutton"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={count - 1}
      aria-valuenow={value}
      aria-valuetext={pad2(value)}
      onScroll={onScroll}
      onKeyDown={(e) => {
        const step = { ArrowUp: -1, ArrowDown: 1, PageUp: -5, PageDown: 5 }[e.key as string]
        if (e.key === 'Home') { e.preventDefault(); set(0); return }
        if (e.key === 'End') { e.preventDefault(); set(count - 1); return }
        if (!step) return
        e.preventDefault()
        set(clamp(valueRef.current + step))
      }}
      onTouchStart={userTakesOver}
      onPointerDown={(e) => {
        userTakesOver()
        if (e.pointerType !== 'mouse' || e.button !== 0 || !ref.current) return
        dragging.current = { y: e.clientY, top: ref.current.scrollTop }
        ref.current.style.scrollSnapType = 'none'
        ref.current.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        if (!dragging.current || !ref.current) return
        ref.current.scrollTop = dragging.current.top - (e.clientY - dragging.current.y)
      }}
      onPointerUp={(e) => {
        if (!dragging.current || !ref.current) return
        const moved = Math.abs(e.clientY - dragging.current.y) > 3
        dragging.current = null
        ref.current.style.scrollSnapType = ''
        if (!moved) {
          // Bosish: qaysi raqam ustida bosilgan bo'lsa — o'sha tanlanadi
          // (pointer capture tufayli e.target — g'ildirakning o'zi, shuning uchun nuqta bo'yicha topiladi)
          const t = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-i]')
          if (t) { set(Number(t.dataset.i)); return }
        }
        const idx = clamp(Math.round(ref.current.scrollTop / WHEEL_ITEM))
        target.current = idx
        ref.current.scrollTo({ top: idx * WHEEL_ITEM, behavior: reduce ? 'auto' : 'smooth' })
        if (idx !== valueRef.current) set(idx)
      }}
      style={{ height: WHEEL_ITEM * WHEEL_ROWS, perspective: 520 }}
      className={cn(
        'relative z-10 w-[calc(64*var(--px))] cursor-grab touch-pan-y select-none overflow-y-auto overscroll-contain rounded-lg outline-none',
        'snap-y snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
        '[mask-image:linear-gradient(to_bottom,transparent,black_28%,black_72%,transparent)]',
        'focus-visible:ring-2 focus-visible:ring-blue-200 active:cursor-grabbing'
      )}
    >
      <div style={{ paddingTop: WHEEL_ITEM * 2, paddingBottom: WHEEL_ITEM * 2 }}>
        {Array.from({ length: count }, (_, i) => (
          <div
            key={i}
            data-i={i}
            style={{ height: WHEEL_ITEM }}
            className={cn(
              'flex snap-center items-center justify-center text-lg tabular-nums will-change-transform',
              i === value ? 'font-bold text-slate-900' : dim(i) ? 'text-slate-300' : 'font-medium text-slate-600'
            )}
          >
            {pad2(i)}
          </div>
        ))}
      </div>
    </div>
  )
}

function DateField({
  id, label, value, onChange, error, required, allowIso, requiredDays = 1, time = '', onTimeChange, timeRequired = false, timeError,
}: {
  id: string
  label: string
  value: string // YYYY-MM-DD yoki ''
  onChange: (iso: string) => void
  error?: string
  required?: boolean
  /** Tahrirlashda avvalgi sana o'tib ketgan bo'lsa ham qolishi mumkin (faqat shu sana) */
  allowIso?: string
  /** Kalendardagi kun ranglari uchun: shu buyurtmaga kerakli ish kunlari */
  requiredDays?: number
  /** Aniq soat ("HH:MM") — shoshilinch (qizil) kun tanlanganda majburiy */
  time?: string
  onTimeChange?: (hhmm: string) => void
  timeRequired?: boolean
  timeError?: string
}) {
  // Kalendardan kun tanlangach, soat hali tanlanmagan bo'lsa — soat g'ildiragi o'zi ochiladi
  const [timeOpen, setTimeOpen] = useState(false)
  const openTimeNext = useRef(false)
  useEffect(() => {
    if (!openTimeNext.current) return
    openTimeNext.current = false
    if (timeRequired && !time) setTimeOpen(true)
  }, [timeRequired, value]) // eslint-disable-line react-hooks/exhaustive-deps
  const [text, setText] = useState(isoToDmy(value))
  const [localError, setLocalError] = useState('')
  const [open, setOpen] = useState(false)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const fieldRef = useRef<HTMLDivElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const min = todayIso()
  // tashqariga bosilganda kalendar yopiladi (kalendar portal ichida — u ham "ichkari" hisoblanadi)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (!wrapRef.current?.contains(t) && !popRef.current?.contains(t)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])
  useEffect(() => { if (value && isoToDmy(value) !== text) setText(isoToDmy(value)) }, [value]) // eslint-disable-line react-hooks/exhaustive-deps

  function handleText(raw: string) {
    // faqat raqamlar; nuqtalar avtomatik qo'yiladi: 25122026 → 25.12.2026
    const digits = raw.replace(/\D/g, '').slice(0, 8)
    const formatted = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter(Boolean).join('.')
    setText(formatted)
    setLocalError('')
    if (digits.length < 8) { onChange(''); return }
    const iso = dmyToIso(formatted)
    if (!iso) { setLocalError("Bunday sana yöq — kk.oo.yyyy körinişida kiriting"); onChange(''); return }
    if (iso < min && iso !== allowIso) { setLocalError('Bugundan oldingi sanani tanlab bölmaydi'); onChange(''); return }
    onChange(iso)
  }

  const shownError = localError || error
  // Soat maydoni doim turadi (har qanday kun uchun); sana tanlangach majburiy
  const showTime = Boolean(onTimeChange)
  return (
    <div ref={wrapRef}>
      <label htmlFor={id} className="block text-sm font-medium text-slate-800 mb-1.5">
        {showTime ? `${label} va soat` : label} {required && <span className="text-red-600" aria-hidden="true">*</span>}
      </label>
      <div className="flex gap-2">
      <div ref={fieldRef} className="relative min-w-0 flex-1">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="kk.oo.yyyy"
          value={text}
          onChange={(e) => handleText(e.target.value)}
          aria-invalid={Boolean(shownError)}
          aria-describedby={shownError ? `${id}-error` : undefined}
          className={cn(
            'w-full h-10 pl-3 pr-11 rounded-lg border text-sm bg-white text-slate-900 placeholder:text-slate-400 tabular-nums',
            shownError ? 'border-red-300' : 'border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none'
          )}
        />
        <button
          ref={toggleRef}
          type="button"
          aria-label="Kalendardan tanlaş"
          aria-expanded={open}
          aria-haspopup="dialog"
          onClick={() => setOpen((o) => !o)}
          className={cn(
            'absolute right-1 top-1/2 -translate-y-1/2 p-2 rounded-md hover:text-slate-900 hover:bg-slate-100',
            open ? 'text-slate-900 bg-slate-100' : 'text-slate-500'
          )}
        >
          <CalendarDays className="w-4 h-4" aria-hidden="true" />
        </button>
        <MotionProvider>
        <AnimatePresence>
        {open && (
          <CalendarPopover
            key="calendar"
            value={value}
            min={min}
            anchorRef={fieldRef}
            popRef={popRef}
            requiredDays={requiredDays}
            onClose={() => { setOpen(false); toggleRef.current?.focus() }}
            onPick={(iso) => {
              setLocalError('')
              setText(isoToDmy(iso))
              onChange(iso)
              setOpen(false)
              toggleRef.current?.focus()
              openTimeNext.current = true
            }}
          />
        )}
        </AnimatePresence>
        </MotionProvider>
      </div>
      {/* Aniq soat — Kanban panelida muddatgacha qolgan / kechikkan vaqt shu soatdan sanaladi.
          Klaviaturada yozilmaydi: g'ildiraklarda (24 soat × 60 daqiqa) aylantirib tanlanadi */}
      {showTime && (
        <TimeField
          id={`${id}-time`}
          value={time}
          onChange={(t) => onTimeChange?.(t)}
          open={timeOpen}
          setOpen={setTimeOpen}
          dateIso={value}
          error={timeError}
        />
      )}
      </div>
      <FieldError id={`${id}-error`} msg={shownError} />
      {showTime && !shownError && <FieldError id={`${id}-time-error`} msg={timeError} />}
    </div>
  )
}

function Field({
  id, label, value, onChange, error, required, type = 'text', placeholder, hint, inputMode, min, className,
}: {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
  error?: string
  required?: boolean
  type?: string
  placeholder?: string
  hint?: string
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode']
  min?: number | string
  className?: string
}) {
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-sm font-medium text-slate-800 mb-1.5">
        {label} {required && <span className="text-red-600" aria-hidden="true">*</span>}
      </label>
      {type === 'tel' ? (
        // Telefon — saytdagi umumiy maydon: boshida doim "+998 "
        <PhoneInput
          id={id}
          value={value}
          onValueChange={onChange}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
          className={cn(
            'w-full h-10 px-3 rounded-lg border text-sm bg-white text-slate-900 placeholder:text-slate-400 tabular-nums',
            error ? 'border-red-300' : 'border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none'
          )}
        />
      ) : (
      <input
        id={id}
        type={type}
        value={value}
        min={min}
        inputMode={inputMode}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className={cn(
          'w-full h-10 px-3 rounded-lg border text-sm bg-white text-slate-900 placeholder:text-slate-400',
          error ? 'border-red-300' : 'border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none'
        )}
      />
      )}
      {hint && !error && <p id={`${id}-hint`} className="mt-1 text-xs text-slate-500">{hint}</p>}
      <FieldError id={`${id}-error`} msg={error} />
    </div>
  )
}

function FilePick({
  id, label, accept, file, onPick, onClear, error, hint, required,
}: {
  id: string
  label: string
  accept?: string
  file: File | null
  onPick: (f: File) => void
  onClear: () => void
  error?: string
  hint?: string
  required?: boolean
}) {
  const ref = useRef<HTMLInputElement>(null)
  const [rejected, setRejected] = useState('')
  const { dragging, dropProps } = useFileDrop(([f]) => { setRejected(''); onPick(f) }, {
    accept,
    multiple: false,
    onReject: (fs) => setRejected(`${fs[0].name} — bu turdagi fayl qabul qilinmaydi`),
  })
  const shownError = rejected || error
  // PDF — bosilsa sayt ichidagi ko'ruvchida ochiladi (fayl hali yuklanmagan bo'lsa ham, kompyuterdagi nusxadan)
  const isPdf = Boolean(file && (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)))
  const [viewing, setViewing] = useState(false)
  const openViewer = () => { if (file && isPdf) setViewing(true) }
  const closeViewer = useCallback(() => setViewing(false), [])
  return (
    <div {...dropProps}>
      <p className="text-sm font-medium text-slate-800 mb-1.5">
        {label} {required && <span className="text-red-600" aria-hidden="true">*</span>}
      </p>
      {file && !dragging ? (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 h-10">
          <FileText className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
          {isPdf ? (
            <button type="button" onClick={openViewer} title="PDF ni köriş"
              className="min-w-0 flex-1 text-left text-sm font-medium text-slate-900 truncate hover:underline underline-offset-2">
              {file.name}
            </button>
          ) : (
            <p className="min-w-0 flex-1 text-sm font-medium text-slate-900 truncate">{file.name}</p>
          )}
          <span className="text-xs text-slate-500 shrink-0">{(file.size / 1024 / 1024).toFixed(1)} MB</span>
          <button type="button" onClick={onClear} aria-label={`${file.name} — olib taşlaş`}
            className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => ref.current?.click()}
          aria-describedby={shownError ? `${id}-error` : undefined}
          className={cn(
            'w-full h-10 rounded-lg border border-dashed flex items-center justify-center gap-2 text-sm font-medium transition-colors',
            dragging
              ? 'border-blue-500 bg-blue-50 text-blue-700 ring-2 ring-blue-200'
              : shownError ? 'border-red-300 text-red-600' : 'border-slate-300 text-slate-600 hover:border-blue-400 hover:text-blue-700'
          )}
        >
          <Upload className="w-4 h-4" aria-hidden="true" />
          {dragging ? 'Faylni şu yerga taşlang' : <>Fayl tanlaş <span className="font-normal text-slate-400">yoki sudrab taşlang</span></>}
        </button>
      )}
      <input
        ref={ref}
        id={id}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) { setRejected(''); onPick(f) }
          e.target.value = ''
        }}
      />
      {hint && !shownError && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      <FieldError id={`${id}-error`} msg={shownError} />
      {viewing && file && <PdfViewer file={file} title={file.name} onClose={closeViewer} />}
    </div>
  )
}

/** Bir nechta fayl (logo, rasm, namuna) — ixtiyoriy */
function MultiFilePick({
  id, label, accept, files, onAdd, onRemove, hint,
}: {
  id: string
  label: string
  accept?: string
  files: File[]
  onAdd: (f: File[]) => void
  onRemove: (i: number) => void
  hint?: string
}) {
  const ref = useRef<HTMLInputElement>(null)
  const { dragging, dropProps } = useFileDrop(onAdd, { accept })
  const [viewing, setViewing] = useState<File | null>(null)
  const closeViewer = useCallback(() => setViewing(null), [])
  return (
    <div {...dropProps} className={cn('rounded-lg transition-colors', dragging && 'bg-blue-50 ring-2 ring-blue-200')}>
      {/* Ixcham: yorliq va "Fayl qo'shish" bitta qatorda — forma bir ekranga sig'sin (HOLAT.md 6.1). Sudrab tashlash ham ishlaydi */}
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-slate-800" title={hint}>{label}</p>
        <button type="button" onClick={() => ref.current?.click()} title={hint}
          className="shrink-0 h-8 px-2.5 rounded-lg border border-dashed border-slate-300 text-xs font-medium text-slate-600 hover:border-blue-400 hover:text-blue-700 inline-flex items-center gap-1.5 transition-colors">
          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
          {dragging ? 'Şu yerga taşlang' : files.length ? 'Yana fayl' : 'Fayl qöşiş'}
        </button>
      </div>
      {files.length > 0 && (
        <ul className="mt-1.5 space-y-1.5">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 h-9">
              <FileText className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
              {isPdfFile(f.name, f.type) ? (
                <button type="button" onClick={() => setViewing(f)} title="PDF ni köriş"
                  className="min-w-0 flex-1 text-left text-sm font-medium text-slate-900 truncate hover:underline underline-offset-2">
                  {f.name}
                </button>
              ) : (
                <span className="min-w-0 flex-1 text-sm font-medium text-slate-900 truncate">{f.name}</span>
              )}
              <span className="text-xs text-slate-500 shrink-0">{(f.size / 1024 / 1024).toFixed(1)} MB</span>
              <button type="button" onClick={() => onRemove(i)} aria-label={`${f.name} — olib taşlaş`}
                className="p-1 rounded-md text-slate-500 hover:text-red-600 hover:bg-white">
                <X className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input ref={ref} id={id} type="file" multiple accept={accept} className="hidden"
        onChange={(e) => {
          const list = Array.from(e.target.files || [])
          if (list.length) onAdd(list)
          e.target.value = ''
        }} />
      {viewing && <PdfViewer file={viewing} title={viewing.name} onClose={closeViewer} />}
    </div>
  )
}

const AUDIO_ACCEPT = 'audio/*,.ogg,.oga,.opus,.mp3,.m4a,.wav,.aac,.amr,.wma,.flac'
const VIDEO_ACCEPT = 'video/*,.mp4,.mov,.webm,.avi,.mkv,.3gp,.m4v'
const isAudio = (f: File) => f.type.startsWith('audio/') || /\.(ogg|oga|opus|mp3|m4a|wav|aac|amr|wma|flac)$/i.test(f.name)

/** Hali yuklanmagan (kompyuterdagi) faylni pleyerda ochish */
function LocalMediaPlayer({ file, kind }: { file: File; kind: MediaKind }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const u = URL.createObjectURL(file)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [file])
  return url ? <MediaPlayer src={url} kind={kind} title={file.name} autoPlay /> : null
}

/**
 * Dizayn texnik buyrug'i: matn + burchakdagi Audio / Video tugmalari.
 * Audio yoki video izoh biriktirilsa, matn majburiy emas. Maydonga fayl sudrab tashlasa ham bo'ladi.
 */
function BriefField({
  id, value, onChange, media, onAddMedia, onRemoveMedia, error,
}: {
  id: string
  value: string
  onChange: (v: string) => void
  media: File[]
  onAddMedia: (f: File[]) => void
  onRemoveMedia: (i: number) => void
  error?: string
}) {
  const audioRef = useRef<HTMLInputElement>(null)
  const videoRef = useRef<HTMLInputElement>(null)
  const [playing, setPlaying] = useState<File | null>(null)
  const [rejected, setRejected] = useState('')
  const { dragging, dropProps } = useFileDrop((fs) => { setRejected(''); onAddMedia(fs) }, {
    accept: `${AUDIO_ACCEPT},${VIDEO_ACCEPT}`,
    onReject: (fs) => setRejected(`${fs.map((f) => f.name).join(', ')} — bu yerga faqat audio yoki video taşlanadi`),
  })
  const shownError = rejected || error
  const pick = (ref: React.RefObject<HTMLInputElement>) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = Array.from(e.target.files || [])
    if (list.length) { setRejected(''); onAddMedia(list) }
    if (ref.current) ref.current.value = ''
  }
  return (
    <div {...dropProps}>
      <label htmlFor={id} className="block text-sm font-medium text-slate-800 mb-1.5">
        Dizayn texnik buyruği <span className="text-red-600" aria-hidden="true">*</span>
      </label>
      <div className={cn('relative rounded-lg border bg-white transition-colors',
        dragging ? 'border-blue-500 ring-2 ring-blue-200' : shownError ? 'border-red-300' : 'border-slate-200 focus-within:border-slate-400')}>
        <textarea id={id} rows={2} value={value} onChange={(ev) => onChange(ev.target.value)}
          placeholder="Masalan: oq fon, markazda kitob nomi katta harflarda, pastda muallif ismi, logo yuqori çap burçakda…"
          aria-invalid={Boolean(shownError)}
          aria-describedby={shownError ? `${id}-error` : `${id}-hint`}
          className="block w-full px-3 pt-2 pb-10 rounded-lg text-sm bg-transparent text-slate-900 placeholder:text-slate-400 resize-y outline-none [field-sizing:content] min-h-[calc(72*var(--px))] max-h-64" />
        {dragging && (
          <div className="pointer-events-none absolute inset-0 rounded-lg bg-blue-50/90 flex items-center justify-center text-sm font-semibold text-blue-700">
            Audio yoki videoni şu yerga taşlang
          </div>
        )}
        {/* Burchakdagi tugmalar */}
        <div className="absolute right-2 bottom-2 flex items-center gap-1.5">
          <button type="button" onClick={() => audioRef.current?.click()}
            className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:border-blue-400 hover:text-blue-700 text-slate-600 text-xs font-semibold inline-flex items-center gap-1.5">
            <Mic className="w-3.5 h-3.5" aria-hidden="true" /> Audio
          </button>
          <button type="button" onClick={() => videoRef.current?.click()}
            className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:border-blue-400 hover:text-blue-700 text-slate-600 text-xs font-semibold inline-flex items-center gap-1.5">
            <Video className="w-3.5 h-3.5" aria-hidden="true" /> Video
          </button>
        </div>
        <input ref={audioRef} type="file" multiple accept={AUDIO_ACCEPT} className="hidden" onChange={pick(audioRef)} aria-label="Audio izoh yuklaş" />
        <input ref={videoRef} type="file" multiple accept={VIDEO_ACCEPT} className="hidden" onChange={pick(videoRef)} aria-label="Video izoh yuklaş" />
      </div>
      {media.length > 0 && (
        <ul className="mt-1.5 space-y-1.5" aria-label="Biriktirilgan audio va video">
          {media.map((f, i) => {
            const audio = isAudio(f)
            const open = playing === f
            return (
              <li key={`${f.name}-${i}`} className="space-y-1.5">
                <div className="flex items-center gap-2 rounded-lg border border-violet-200 bg-violet-50 px-3 h-9">
                  {audio
                    ? <Mic className="w-4 h-4 text-violet-600 shrink-0" aria-hidden="true" />
                    : <Video className="w-4 h-4 text-violet-600 shrink-0" aria-hidden="true" />}
                  <span className="min-w-0 flex-1 text-sm font-medium text-slate-900 truncate">{f.name}</span>
                  <span className="text-xs text-slate-500 shrink-0">{audio ? 'audio' : 'video'} · {(f.size / 1024 / 1024).toFixed(1)} MB</span>
                  <button type="button" onClick={() => setPlaying(open ? null : f)} aria-expanded={open}
                    aria-label={`${f.name} — ${audio ? 'eşitiş' : 'köriş'}`} title={audio ? 'Eşitiş' : 'Köriş'}
                    className={cn('p-1 rounded-md', open ? 'text-blue-700 bg-white' : 'text-slate-500 hover:text-blue-700 hover:bg-white')}>
                    <Play className="w-4 h-4" />
                  </button>
                  <button type="button" onClick={() => { if (open) setPlaying(null); onRemoveMedia(i) }} aria-label={`${f.name} — olib taşlaş`}
                    className="p-1 rounded-md text-slate-500 hover:text-red-600 hover:bg-white">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {open && <LocalMediaPlayer file={f} kind={audio ? 'audio' : 'video'} />}
              </li>
            )
          })}
        </ul>
      )}
      {/* Izoh ko'rinmaydi (joy tejash), ekran o'quvchi uchun qoladi */}
      <p id={`${id}-hint`} className="sr-only">Matn yozing yoki audio (.ogg, ovozli xabar) / video izoh qöşing.</p>
      <FieldError id={`${id}-error`} msg={shownError} />
    </div>
  )
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    // min-w-0: fieldset brauzerda standart min-width: min-content — uzun fayl nomi (truncate) bölimni kengaytirib,
    // qöşni ustunga (Printer: Riso / Epson) çiqib ketardi (2026-12-05)
    <fieldset className="min-w-0 border-t border-slate-100 pt-2.5 first:border-t-0 first:pt-0 space-y-2.5">
      <legend className="text-sm font-semibold text-slate-900 float-left w-full mb-0.5">{title}</legend>
      <div className="clear-both space-y-2.5">{children}</div>
    </fieldset>
  )
}

// ─── PDF sahifalarini aniqlash ───────────────────────────────────────────────

async function guessPdfPages(file: File): Promise<number | null> {
  // 1) pdf.js (public/pdfjs, legacy build) — siqilgan (object stream) PDF'larni ham to'g'ri o'qiydi
  const viaPdfJs = await countPagesWithPdfJs(file)
  if (viaPdfJs) return viaPdfJs
  // 2) Zaxira: oddiy matnli tahlil
  return guessPagesFromText(file)
}


/** Masofadagi PDF (R2 imzolangan havola) sahifalari — pdf.js faqat kerakli bo'laklarni oladi */
async function countPagesAtUrl(url: string): Promise<number | null> {
  try {
    const pdfjs = await loadPdfJs()
    const task = pdfjs.getDocument({ url, disableAutoFetch: true, disableStream: true, isEvalSupported: false })
    const doc = await task.promise
    const n = Number(doc.numPages)
    await closePdf(doc)
    return Number.isFinite(n) && n > 0 ? n : null
  } catch {
    return null
  }
}

async function countPagesWithPdfJs(file: File): Promise<number | null> {
  try {
    // Faqat kerakli bo'laklar o'qiladi — 280 MB lik PDF to'liq xotiraga tushmaydi (oldin monoblok qotardi)
    const doc = await openLocalPdf(file)
    const n = Number(doc.numPages)
    await closePdf(doc)
    return Number.isFinite(n) && n > 0 ? n : null
  } catch {
    return null
  }
}

async function guessPagesFromText(file: File): Promise<number | null> {
  try {
    // Zaxira tahlil: faylning boshi va oxiridan 4 MB dan (sahifalar daraxti /Count odatda shu yerlarda).
    // Oldin 80 MB matnga aylantirilib qidirilardi — sahifa bir necha soniya qotardi
    const part = 4 * 1024 * 1024
    const slice = file.size > part * 2 ? new Blob([file.slice(0, part), file.slice(file.size - part)]) : file
    const text = new TextDecoder('latin1').decode(await slice.arrayBuffer())
    const counts = Array.from(text.matchAll(/\/Type\s*\/Pages\b[^>]*?\/Count\s+(\d+)/g)).map((m) => Number(m[1]))
    if (counts.length) return Math.max(...counts)
    const pages = text.match(/\/Type\s*\/Page(?![a-zA-Z])/g)
    return pages && pages.length > 0 ? pages.length : null
  } catch {
    return null
  }
}

// ─── Mijoz kitoblari arxivi ──────────────────────────────────────────────────

const archiveCache = new Map<string, ArchiveFile[]>()

/** "Fayllari tayyor" — ichki blok mijozning oldingi buyurtmalaridagi PDF'lardan tanlanadi */
function ArchiveDialog({
  clientId, clientLabel, onPick, onClose,
}: {
  clientId: string
  clientLabel: string
  onPick: (f: ArchiveFile) => void
  onClose: () => void
}) {
  const [files, setFiles] = useState<ArchiveFile[] | null>(archiveCache.get(clientId) ?? null)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let alive = true
    fetch(`/api/files/client-archive?clientId=${encodeURIComponent(clientId)}&kind=pdf`)
      .then(async (r) => {
        const j = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
        return (j.files || []) as ArchiveFile[]
      })
      .then((list) => { archiveCache.set(clientId, list); if (alive) setFiles(list) })
      .catch((e) => { if (alive) setError(e?.message || 'Arxiv yuklanmadi') })
    searchRef.current?.focus()
    const onEsc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onEsc)
    return () => { alive = false; document.removeEventListener('keydown', onEsc) }
  }, [clientId, onClose])

  const shown = (files || []).filter((f) => {
    const s = q.trim().toLowerCase()
    return !s || f.fileName.toLowerCase().includes(s) || f.orderName.toLowerCase().includes(s) || f.orderNumber.toLowerCase().includes(s)
  })

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div role="dialog" aria-modal="true" aria-labelledby="archive-h" className="w-full max-w-xl max-h-[80dvh] flex flex-col rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-slate-100">
          <div className="min-w-0">
            <h2 id="archive-h" className="text-base font-bold text-slate-900">Mijoz kitoblari arxivi</h2>
            <p className="text-xs text-slate-500 truncate">{clientLabel} · içki blok PDF fayllari</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Yopiş" className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="px-5 py-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
            <input ref={searchRef} type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Arxivdan qidiriş"
              placeholder="Kitob nomi yoki buyurtma raqami"
              className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none text-sm" />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-5 pb-5">
          {error ? (
            <p role="alert" className="text-sm text-red-600">{error}</p>
          ) : files === null ? (
            <div className="py-10 flex justify-center" role="status" aria-label="Yuklanmoqda"><Loader2 className="w-6 h-6 animate-spin text-blue-600" /></div>
          ) : shown.length === 0 ? (
            <div className="py-10 text-center">
              <FileText className="w-8 h-8 mx-auto text-slate-300" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium text-slate-700">{files.length ? 'Heç nima topilmadi' : 'Bu mijozning arxivida hali fayl yöq'}</p>
              {!files.length && <p className="text-xs text-slate-500">"Fayllari tayyor" belgisini olib, faylni kompyuterdan yuklang.</p>}
            </div>
          ) : (
            <ul className="space-y-1.5">
              {shown.map((f) => (
                <li key={f.id}>
                  <button type="button" onClick={() => onPick(f)}
                    className="w-full text-left flex items-center gap-3 rounded-xl border border-slate-200 hover:border-blue-400 hover:bg-blue-50/50 px-3 py-2.5">
                    {/* Muqova rasmi bo'lsa — shu, aks holda PDF belgisi: qaysi kitob ekanini ko'rib tanlash oson */}
                    {f.coverPreviewId ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={`/api/files/${f.coverPreviewId}?inline=1`} alt="" loading="lazy"
                        className="h-12 w-auto max-w-[calc(72*var(--px))] rounded object-contain bg-slate-100 ring-1 ring-slate-200 shrink-0" />
                    ) : (
                      <FileText className="w-5 h-5 text-red-500 shrink-0" aria-hidden="true" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-slate-900 truncate">{f.fileName}</span>
                      <span className="block text-xs text-slate-500 truncate">
                        {f.orderNumber}{f.orderName ? ` · ${f.orderName}` : ''} · {formatDmy(f.uploadedAt)}
                        {/* Muqovasi tayyor — dizaynersiz bosmaga o'tsa bo'ladi */}
                        {f.coverReady ? ' · muqova bor' : ' · muqovasiz'}
                      </span>
                      {f.coverFiles?.length ? <span className="block text-xs text-slate-600 truncate" title={f.coverFiles.join(', ')}>Muqova: {f.coverFiles[0]}{f.coverFiles.length > 1 ? ` (+${f.coverFiles.length - 1})` : ''}</span> : null}
                      {archivePrevItems(f.prev).length > 0 && (
                        <span className="block text-xs text-slate-700">
                          {archivePrevItems(f.prev).map((x) => `${x.label}: ${x.value}`).join(' · ')}
                        </span>
                      )}
                    </span>
                    <span className="text-xs text-slate-500 shrink-0">{(f.sizeBytes / 1024 / 1024).toFixed(1)} MB</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── Mijoz tanlash ────────────────────────────────────────────────────────────

/** Yangi mijozning ID si: donalik — yozilganning o'zi (#Ism_001D); asosiy — ismdan + keyingi umumiy raqam */
function newClientCode(typed: string, clients: ClientOption[]): { code: string; retail: boolean } {
  const t = typed.trim()
  const asCode = t.startsWith('#') ? t : `#${t}`
  if (isRetailCode(asCode)) return { code: asCode, retail: true }
  // Ismga raqam yozilgan bo'lsa ("Abdulhafiz0287") — olib tashlanadi, aks holda raqam ikki marta qo'shilardi
  const slug = slugifyNameForCode(baseNameForCode(t))
  return { code: `#${slug || 'Client'}${calculateNextSequence(clients).nextSeqStr}`, retail: false }
}

function ClientPicker({
  clients, selectedId, onSelect, newName, newPhone, onNewName, onNewPhone, newTelegram, onNewTelegram, newRegion, onNewRegion, error, phoneError,
}: {
  clients: ClientOption[]
  selectedId: string
  onSelect: (id: string) => void
  newName: string
  newPhone: string
  onNewName: (v: string) => void
  onNewPhone: (v: string) => void
  newTelegram: string
  onNewTelegram: (v: string) => void
  newRegion: string
  onNewRegion: (v: string) => void
  error?: string
  phoneError?: string
}) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const selected = clients.find((c) => c.id === selectedId)
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    return clients
      .filter((c) => formatClientOptionLabel(c).toLowerCase().includes(q) || (c.phone_primary || '').includes(q))
      .slice(0, 8)
  }, [clients, query])

  if (selected) {
    // Bazadagi mijozda telefon raqami yöq — buyurtmadan oldin raqam kiritiş şart (mijozga ham yoziladi)
    const noContact = clientHasNoPhone(selected)
    return (
      <div className="space-y-2">
        <p className="text-sm font-medium text-slate-800 mb-1.5">Mijoz <span className="text-red-600" aria-hidden="true">*</span></p>
        <div className={cn('flex items-center gap-2 rounded-lg border px-3 h-10', noContact ? 'border-rose-300 bg-rose-50' : 'border-slate-200 bg-slate-50')}>
          <p className="min-w-0 flex-1 text-sm font-semibold text-slate-900 truncate">
            {formatClientOptionLabel(selected)}
            <span className="font-normal text-slate-500"> · {selected.type === 'company' ? 'Kompaniya' : 'Jismoniy şaxs'}</span>
          </p>
          <button type="button" onClick={() => { onSelect(''); onNewPhone('') }} className="text-xs font-semibold text-blue-700 hover:underline px-1">
            Özgartiriş
          </button>
        </div>
        {noContact && (
          <div role="alert" className="rounded-lg border border-rose-300 bg-rose-50 p-2.5 space-y-2">
            <p className="text-xs font-semibold text-rose-700 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Bu mijozning telefon raqami kiritilmagan. Buyurtma yozişdan oldin raqamni kiriting — u mijoz kartasiga ham saqlanadi.
            </p>
            <div className="sm:max-w-xs">
              <Field id="client-phone" label="Telefon" value={newPhone} onChange={(v) => onNewPhone(formatUzPhone(v))}
                type="tel" inputMode="tel" placeholder="+998 90 123 45 67" />
            </div>
            <FieldError id="client-contact-error" msg={phoneError} />
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-2">
      <div className="relative">
        <label htmlFor="client-search" className="block text-sm font-medium text-slate-800 mb-1.5">
          Mijoz <span className="text-red-600" aria-hidden="true">*</span>
        </label>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
          <input
            id="client-search"
            type="search"
            role="combobox"
            aria-expanded={open && matches.length > 0}
            aria-controls="client-options"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'client-error' : undefined}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setOpen(true); onNewName(e.target.value) }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            placeholder="Ism, kompaniya yoki telefon"
            autoComplete="off"
            className={cn('w-full h-10 pl-9 pr-3 rounded-lg border text-sm bg-white', error ? 'border-red-300' : 'border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none')}
          />
        </div>
        {open && matches.length > 0 && (
          <ul id="client-options" role="listbox" className="absolute z-20 left-0 right-0 mt-1 max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
            {matches.map((c) => (
              <li key={c.id} role="option" aria-selected={false}>
                <button
                  type="button"
                  onMouseDown={(e) => { e.preventDefault(); onSelect(c.id); onNewName(''); onNewPhone(''); onNewTelegram(''); onNewRegion(''); setQuery(''); setOpen(false) }}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center justify-between gap-2 border-b border-slate-100 last:border-0"
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-slate-900 truncate">{formatClientOptionLabel(c)}</span>
                    {clientHasNoPhone(c)
                      ? <span className="block text-xs font-semibold text-rose-600">Raqam yöq</span>
                      : c.phone_primary && c.phone_primary !== '—' && <span className="block text-xs text-slate-500">{c.phone_primary}</span>}
                  </span>
                  <span className="text-xs text-slate-500 shrink-0">{c.type === 'company' ? 'Kompaniya' : 'Jismoniy'}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <FieldError id="client-error" msg={error} />
      </div>
      <Reveal open={Boolean(newName.trim()) && matches.length === 0}>
        {(() => {
          const { code, retail } = newClientCode(newName, clients)
          // Asosiy mijozni donalik qilish: #Ism_<keyingi raqam>D
          const toRetail = () => {
            const slug = slugifyNameForCode(newName.trim().replace(/^#/, '')) || 'Client'
            const v = `#${slug}_${calculateNextRetailSequence(clients).nextSeqStr}D`
            setQuery(v)
            onNewName(v)
          }
          return (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <p className="text-xs text-emerald-800 flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  {retail
                    ? <>Yangi <b className="font-semibold">donalik</b> mijoz: <b className="font-semibold">{code}</b></>
                    : <>Yangi mijoz: &quot;{newName.trim()}&quot; · ID <b className="font-semibold">{code}</b></>}
                </p>
                {!retail && (
                  <button type="button" onClick={toRetail} className="text-xs font-semibold text-blue-700 hover:underline underline-offset-2">
                    Donalik qilib qöşiş
                  </button>
                )}
              </div>
              <div className={cn('grid gap-2', !retail && 'sm:grid-cols-3')}>
                <Field id="client-phone" label="Telefon" value={newPhone} onChange={(v) => onNewPhone(formatUzPhone(v))}
                  type="tel" inputMode="tel" placeholder="+998 90 123 45 67" />
                {!retail && (
                  <Field id="client-telegram" label="Telegram (ixtiyoriy)" value={newTelegram}
                    onChange={(v) => onNewTelegram(v.replace(/\s/g, ''))} placeholder="@username" />
                )}
              {!retail && (
                <div>
                  <label htmlFor="client-region" className="block text-sm font-medium text-slate-800 mb-1.5">Viloyat <span className="font-normal text-slate-500">(ixtiyoriy)</span></label>
                  <select id="client-region" value={newRegion} onChange={(e) => onNewRegion(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none">
                    <option value="">Tanlanmagan</option>
                    {UZ_REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                </div>
              )}
              </div>
              <FieldError id="client-contact-error" msg={phoneError} />
            </div>
          )
        })()}
      </Reveal>
    </div>
  )
}

// ─── Sahifa ───────────────────────────────────────────────────────────────────

// useSearchParams() Next 14'da Suspense ichida bo'lishi shart
/** Server tayyorlab bergan boşlanğiç ma'lumot (page.tsx, 2026-12-14, tezlik 3-bosqiç): mijozlar, menejer, keyingi raqam, narxlar */
export type NewOrderInitial = {
  clients: unknown[]; managerId: string | null; nextNumber: number | null
  rates: { format: string; price_per_page: number | string | null; binding_fee: number | string | null }[] | null
  generatedAt: number
}
/** Server ma'lumoti — forma birinçi yuklanişda şuni oladi (bazaga 4 ta sörov örniga). 15 soniyadan eski bölsa işlatilmaydi */
let serverSeed: NewOrderInitial | null = null
let seededAt = 0
const SEED_FRESH_MS = 15_000

export default function NewBookOrderPage({ initial }: { initial?: NewOrderInitial }) {
  if (initial && initial.generatedAt !== seededAt) { seededAt = initial.generatedAt; serverSeed = initial }
  return (
    <Suspense fallback={<div className="min-h-[60vh] flex items-center justify-center" role="status" aria-label="Yuklanmoqda"><Loader2 className="w-7 h-7 animate-spin text-slate-400" /></div>}>
      <BookOrderForm />
    </Suspense>
  )
}

type ExistingFile = { id: string; file_name: string; kind: string; content_type: string | null }

const isMediaFile = (f: ExistingFile) =>
  /^(audio|video)\//.test(f.content_type || '') || /\.(ogg|oga|opus|mp3|m4a|wav|aac|amr|wma|flac|mp4|mov|webm|avi|mkv|3gp|m4v)$/i.test(f.file_name)
/** Tahrirlashda mavjud fayllar — har biri o'z bo'limida (kitob / texnik buyruq / logo / dizayner muqovasi) */
function groupExistingFiles(files: ExistingFile[]) {
  return {
    book: files.filter((f) => f.kind === 'pdf' || f.kind === 'photo' || f.kind === 'other'),
    briefMedia: files.filter((f) => f.kind === 'design' && isMediaFile(f)),
    designExtra: files.filter((f) => f.kind === 'design' && !isMediaFile(f)),
    cover: files.filter((f) => f.kind === 'cover' || f.kind === 'approval'),
  }
}

/** Mavjud (avval yuklangan) fayllar — bosilsa yuklab olinadi, audio/video pleyerda ochiladi */
function ExistingFilesBox({ title, files, note }: { title: string; files: ExistingFile[]; note?: string }) {
  if (!files.length) return null
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
      <p className="text-xs font-semibold text-slate-600 mb-2">{title} ({files.length})</p>
      <div className="flex flex-wrap gap-2">
        {files.map((f) => (
          <FileLinkChip key={f.id} name={f.file_name} contentType={f.content_type}
            url={fileDownloadUrl(f.id, Boolean(f.content_type && (f.content_type === 'application/pdf' || /^(image|audio|video)\//.test(f.content_type))))} />
        ))}
      </div>
      {note && <p className="mt-2 text-xs text-slate-500">{note}</p>}
    </div>
  )
}

/** Yaratish va tahrirlash (?edit=<orderId>) uchun bitta forma */
/**
 * Forma qayta oçilganda mijozlar ro'yxati (300+ qator) va menejer yana kutilmasin: oxirgi natija xotirada (sahifa
 * qayta yuklanmaguncha) turadi — forma DARHOL çiziladi, ma'lumot fonda yangilanadi (2026-11-26).
 */
let formCache: { clients: ClientOption[]; managerId: string | null; at: number } | null = null
const FORM_CACHE_MS = 10 * 60_000

/** Qoralama (2026-11-26): yozilgan narsalar tasodifan yopilsa yöqolmasin. Fayllar saqlanmaydi (brauzer ruxsat bermaydi) */
const DRAFT_KEY = 'pf-order-draft'
type OrderDraft = {
  at: number
  clientId: string; newClientName: string; newClientPhone: string; newClientTelegram: string; newClientRegion: string
  segment: 'b2b' | 'b2c' | ''; deadline: string; deadlineTime: string
  books: Omit<BookDraft, 'pdfFile' | 'designFiles' | 'briefMedia'>[]
}
function readDraft(): OrderDraft | null {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null') as OrderDraft | null
    // 3 kundan eski qoralama — eskirgan
    return d && Date.now() - d.at < 3 * 86_400_000 ? d : null
  } catch { return null }
}
function draftHasContent(d: OrderDraft | null) {
  // Faqat mijoz tanlangani — qoralama emas (Mijozlar jadvalidan "Buyurtma yoziş" bosilganda ham şunday)
  return !!d && (!!d.newClientName.trim() || d.books.some((b) => (b.spec?.title || '').trim() || Number(b.spec?.pages) > 0))
}

function BookOrderForm() {
  const router = useRouter()
  const supabase = createClient()
  const editId = useSearchParams().get('edit')
  // CRM: lid kartasidagi "Buyurtma yoziş" — mijoz ma'lumoti to'ldiriladi, buyurtma lidga bog'lanadi
  const leadId = useSearchParams().get('lead')
  // Dizayn so'rovidan "Buyurtmaga aylantirish" — buyurtma yaratilgach chat va tasdiqlangan muqova shu buyurtmaga ko'chadi
  const designRequestId = useSearchParams().get('designRequest')
  /** Mijozlar jadvalidan "Buyurtma yoziş": mijoz oldindan tanlangan */
  const clientParam = useSearchParams().get('client')
  // UV pechat buyurtmasi (egasi, 2026-12-07): kitob emas — mahsulot, soni, narxi, fayl yoki dizayn. ?kind=uv bilan oçiladi
  const kindParam = useSearchParams().get('kind')
  // Buyurtma turlari — kompaniya qo'shimchalariga qarab (lib/company/features.ts): kitob (mes_books), UV (mes_uv).
  // Kitob qo'shimchasi yo'q kompaniyada — oddiy buyurtma: mahsulot yoki xizmat, soni, narxi, izoh, fayllar
  const kinds = [
    ...(hasFeature('mes_books') ? [['book', 'Kitob']] : [['simple', 'Buyurtma']]),
    ...(hasFeature('mes_uv') ? [['uv', 'UV pechat']] : []),
  ] as ['book' | 'simple' | 'uv', string][]
  const [orderKind, setOrderKind] = useState<'book' | 'simple' | 'uv'>(
    kinds.some(([k]) => k === kindParam) ? (kindParam as 'book' | 'simple' | 'uv') : kinds[0][0])
  // Tahrirlanayotgan buyurtma bitta mahsulotli (oddiy yoki UV) — kitob texnik ko'rsatkichisiz; yuklangach aniqlanadi
  const [editItem, setEditItem] = useState(false)
  const isUvForm = orderKind === 'uv' && (!editId || editItem)
  /** Bitta mahsulotli buyurtma (oddiy yoki UV): kitob formasi o'rniga qisqa forma */
  const isItemForm = (orderKind === 'uv' || orderKind === 'simple') && (!editId || editItem)
  const [uvName, setUvName] = useState('')
  const [uvQty, setUvQty] = useState('')
  const [uvPrice, setUvPrice] = useState('') // jami summa, faqat raqamlar
  const [uvFileReady, setUvFileReady] = useState(true) // true — fayl tayyor (PDF buyurtma), false — dizayn kerak
  const [uvFiles, setUvFiles] = useState<File[]>([])
  const [uvNote, setUvNote] = useState('')
  const [leadInfo, setLeadInfo] = useState<{ contact: string; clientLabel: string | null } | null>(null)
  // Tahrirlash rejimi: mavjud buyurtma (har biri bitta kitob)
  const [editing, setEditing] = useState<{
    orderId: string
    orderNumber: string
    itemId: string
    originalDeadline: string
    /** Saqlangan aniq soat ("HH:MM") — bo'lmasa bo'sh */
    originalTime: string
    files: ExistingFile[]
  } | null>(null)
  const [loadError, setLoadError] = useState('')

  // Keş bor bo'lsa (va tahrirlaş emas) — forma kutmasdan oçiladi
  const cacheFresh = !!formCache && Date.now() - formCache.at < FORM_CACHE_MS
  const [loading, setLoading] = useState(() => !(cacheFresh && !editId))
  const [clients, setClients] = useState<ClientOption[]>(() => (cacheFresh ? formCache!.clients : []))
  const [managerId, setManagerId] = useState<string | null>(() => (cacheFresh ? formCache!.managerId : null))
  const [draftOffer, setDraftOffer] = useState<OrderDraft | null>(null)
  const [nextNumber, setNextNumber] = useState('')
  const [showErrors, setShowErrors] = useState(false)

  // Buyurtma (barcha kitoblar uchun umumiy)
  const [clientId, setClientId] = useState('')
  const [newClientName, setNewClientName] = useState('')
  const [newClientPhone, setNewClientPhone] = useState('')
  const [newClientTelegram, setNewClientTelegram] = useState('')
  const [newClientRegion, setNewClientRegion] = useState('')
  const [segment, setSegment] = useState<'b2b' | 'b2c' | ''>('')
  // "Fayllari tayyor": ichki blok PDF mijoz arxividan tanlanadi; belgilanmasa — kompyuterdan yuklanadi
  const [archiveFor, setArchiveFor] = useState<string | null>(null) // arxiv oynasi ochiq kitob kaliti
  const [archiveView, setArchiveView] = useState<{ id: string; name: string } | null>(null) // arxivdan tanlangan PDF ko'ruvchida
  const closeArchiveView = useCallback(() => setArchiveView(null), [])
  const [deadline, setDeadline] = useState('')
  // Shoshilinch (kalendarda qizil) kun tanlansa — aniq soat ("HH:MM") majburiy
  const [deadlineTime, setDeadlineTime] = useState('')

  // Kitoblar — har biri alohida buyurtma
  const [books, setBooks] = useState<BookDraft[]>(() => [newBook()])
  // Kalendar ranglari uchun: shu buyurtmani tayyorlashga necha ish kuni kerak (eng og'ir kitob bo'yicha).
  // Ko'rsatkichlar hali kiritilmagan bo'lsa — o'rtacha kitob (100 bet, 1 nusxa)
  // Kitob tayyorlanishiga kerakli ish kunlari — faqat kitob formasida (bitta mahsulotli buyurtmada cheklov yo'q)
  const requiredDays = useMemo(() => isItemForm ? 1 : Math.max(1, ...books.map((b) => requiredWorkDays({
    pages: bookPages(b.spec) || 100,
    quantity: Math.max(1, Number(b.copies) || 1),
    bindingType: b.spec.binding === 'prujina' ? 'prujina' : 'termokley',
    innerPrintType: b.spec.printer === 'riso_9150' ? 'riso' : 'standard',
  }))), [books, isItemForm])
  const [openKey, setOpenKey] = useState<string | null>(null)
  // Bitta kitob qolsa (o'chirishdan keyin) — u ochiq tursin; ikkinchisi qo'shilganda ham ochiq qoladi
  useEffect(() => { if (books.length === 1 && openKey !== books[0].key) setOpenKey(books[0].key) }, [openKey, books])

  // Yuborish
  const [submitting, setSubmitting] = useState(false)
  // Takroriy yuborişdan himoya (Tizim 4): javob yöqolib, xodim qayta bossa — buyurtma ikkinçi marta yozilmaydi
  const requestRef = useRef<{ key: string; id: string } | null>(null)
  const withRequestId = (payload: Record<string, unknown>) => JSON.stringify({ ...payload, requestId: requestIdFor(requestRef, payload) })
  const [submitError, setSubmitError] = useState('')

  // ── Saqlanmagan özgarişlar: formada biror narsa özgartirilgan bölsa, sahifadan çiqişdan oldin söraladi
  //    (havolalar — "Bekor qiliş", sidebar, orqaga; brauzer yopiliş/yangilaniş — beforeunload). Saqlangaçi — sörmaydi.
  const dirtyRef = useRef(false)
  const leavingRef = useRef(false)
  useEffect(() => {
    const inForm = (t: EventTarget | null) => Boolean((t as HTMLElement | null)?.closest?.('[data-order-form]'))
    const markInput = (e: Event) => { if (inForm(e.target)) dirtyRef.current = true }
    const markToggle = (e: Event) => {
      const t = e.target as HTMLElement | null
      if (inForm(t) && t?.closest?.('[role="radio"], [role="switch"], [role="checkbox"]')) dirtyRef.current = true
    }
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirtyRef.current || leavingRef.current) return
      e.preventDefault()
      e.returnValue = ''
    }
    const onClick = async (e: MouseEvent) => {
      if (!dirtyRef.current || leavingRef.current || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return
      const url = new URL(a.href, window.location.href)
      if (url.origin !== window.location.origin) return
      if (url.pathname === window.location.pathname && url.search === window.location.search) return
      e.preventDefault()
      e.stopPropagation()
      const ok = await confirmDialog({
        title: 'Özgarişlar saqlanmagan',
        message: 'Sahifadan çiqsangiz, kiritilgan maʼlumotlar yöqoladi.',
        tone: 'warning',
        confirmLabel: 'Saqlamasdan çiqiş',
        cancelLabel: 'Qoliş',
      })
      if (!ok) return
      leavingRef.current = true
      router.push(url.pathname + url.search + url.hash)
    }
    // Tezkor tugmalar (sidebar harflari) ham himoyalanadi (HOLAT.md I5): ular havola bosmaydi — oldin saqlanmagan
    // forma jimgina yo'qolardi. Tugmalar o'zi o'zgarmagan (egasi qarori). Brauzer "Orqaga"si uchun tarixga qo'riqchi
    // yozuv qo'yilmadi — Next routeri bilan to'qnashadi va saqlangandan keyin "Orqaga" bir marta ortiqcha bosiladi
    const confirmLeave = () => confirmDialog({
      title: 'Özgarişlar saqlanmagan',
      message: 'Sahifadan çiqsangiz, kiritilgan maʼlumotlar yöqoladi.',
      tone: 'warning',
      confirmLabel: 'Saqlamasdan çiqiş',
      cancelLabel: 'Qoliş',
    })
    const w = window as Window & { __pfLeaveGuard?: () => Promise<boolean> }
    w.__pfLeaveGuard = async () => {
      if (!dirtyRef.current || leavingRef.current) return true
      const ok = await confirmLeave()
      if (ok) leavingRef.current = true
      return ok
    }
    document.addEventListener('input', markInput, true)
    document.addEventListener('change', markInput, true)
    document.addEventListener('click', markToggle, true)
    document.addEventListener('click', onClick, true)
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      delete w.__pfLeaveGuard
      document.removeEventListener('input', markInput, true)
      document.removeEventListener('change', markInput, true)
      document.removeEventListener('click', markToggle, true)
      document.removeEventListener('click', onClick, true)
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [router])

  const [uploadStatus, setUploadStatus] = useState('')
  const [created, setCreated] = useState<{ orderId: string; orderNumber: string; itemId: string | null }[] | null>(null)
  const uploaded = useRef<Set<File>>(new Set())
  const copied = useRef<Set<string>>(new Set()) // `${orderId}:${archiveFileId}`
  const closeArchive = useCallback(() => setArchiveFor(null), [])

  useEffect(() => {
    async function load() {
      // Qoralama tekşiruvi tarmoqni kutmasdan (keşdan tez oçilganda saqlaş taymeri uni öçirib yubormasin)
      if (clientParam && !editId && !leadId) setClientId(clientParam)
      // Qoralama bor bo'lsa — taklif qilinadi (javob berilguncha saqlaş to'xtaydi, eski qoralama ustidan yozilmaydi)
      if (!editId && !leadId) { const d = readDraft(); if (draftHasContent(d)) setDraftOffer(d) }
      const seed = serverSeed && Date.now() - serverSeed.generatedAt < SEED_FRESH_MS ? serverSeed : null
      const [{ data: clientsData }, { data: emp }, { data: ctr }] = seed ? [
        { data: seed.clients as any[] }, { data: seed.managerId ? { id: seed.managerId } : null }, { data: seed.nextNumber ? { next_number: seed.nextNumber } : null },
      ] : await Promise.all([
        selectAll<any>((a, b) => supabase.from('clients').select('id, client_code, first_name, last_name, company_name, phone_primary, type, telegram_username, customer_segment').order('company_name', { ascending: true }).order('id').range(a, b)),
        supabase.from('employees').select('id').in('role', ['admin', 'manager', 'sales']).limit(1).maybeSingle(),
        supabase.from('order_counters').select('next_number').limit(1).maybeSingle(),
      ])
      setClients((clientsData as ClientOption[]) || [])
      if (emp?.id) setManagerId(emp.id)
      formCache = { clients: (clientsData as ClientOption[]) || [], managerId: emp?.id ?? null, at: Date.now() }
      if (ctr?.next_number) setNextNumber(`ORD-${String(ctr.next_number).padStart(3, '0')}`)

      if (leadId && !editId) {
        const lr = await fetch(`/api/leads?id=${encodeURIComponent(leadId)}`, { cache: 'no-store' }).then((r) => r.json()).catch(() => null)
        const lead = lr?.lead
        if (lead) {
          const phone = lead.phone ? String(lead.phone).replace(/^\+998(\d{2})(\d{3})(\d{2})(\d{2})$/, '+998 $1 $2 $3 $4') : ''
          setLeadInfo({ contact: phone || (lead.telegram ? `@${lead.telegram}` : lead.instagram || ''), clientLabel: lead.client_label || null })
          // Lid mijozga boğlanmagan bölsa — bazadan telefon (oxirgi 9 raqam) yoki Telegram böyiça mos mijoz qidiriladi
          const last9 = (v: unknown) => String(v || '').replace(/\D/g, '').slice(-9)
          const tg = (v: unknown) => String(v || '').trim().replace(/^@/, '').toLowerCase()
          const match = lead.client?.id ? null : ((clientsData as ClientOption[]) || []).find((c) =>
            (last9(lead.phone).length === 9 && last9(c.phone_primary) === last9(lead.phone))
            || (!!tg(lead.telegram) && tg(c.telegram_username) === tg(lead.telegram)))
          if (lead.client?.id) setClientId(lead.client.id)
          else if (match) setClientId(match.id)
          else {
            if (phone) setNewClientPhone(phone)
            if (lead.telegram) setNewClientTelegram(`@${lead.telegram}`)
          }
        }
      }

      // ── Tahrirlash: buyurtma + kitob + mavjud fayllar (parallel)
      if (editId) {
        const [{ data: o, error }, filesRes] = await Promise.all([
          supabase
            .from('orders')
            .select('id, order_number, client_id, customer_segment, deadline, deadline_time, quantity, total_amount, postpress_expected, line, order_name, intake_type, order_items(id, name, quantity, spec, unit_price, notes)')
            .eq('id', editId)
            .maybeSingle(),
          fetch(`/api/files?orderId=${editId}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { files: [] })).catch(() => ({ files: [] })),
        ])
        type ItemRow = { id: string; name: string | null; quantity: number | null; spec: unknown; unit_price: number | null; notes: string | null }
        const rows = (o?.order_items as ItemRow[] | undefined) || []
        const item = rows.find((i) => i.spec)
        if (error || !o) {
          setLoadError('Buyurtma topilmadi')
          setLoading(false)
          return
        }
        // Kitob texnik ko'rsatkichi yo'q — bitta mahsulotli buyurtma (oddiy yoki UV): qisqa forma bilan tahrirlanadi
        if (!item) {
          const row = rows[0]
          const dl = o.deadline ? String(o.deadline).slice(0, 10) : ''
          const tm = o.deadline_time ? String(o.deadline_time).slice(0, 5) : ''
          setOrderKind(o.line === 'uv' ? 'uv' : 'simple')
          setEditItem(true)
          setClientId(o.client_id || '')
          setSegment((o.customer_segment as 'b2b' | 'b2c' | null) || '')
          setDeadline(dl)
          setDeadlineTime(tm)
          setUvName(String(o.order_name || row?.name || ''))
          setUvQty(String(row?.quantity || o.quantity || 1))
          setUvPrice(Number(o.total_amount) > 0 ? String(Math.round(Number(o.total_amount))) : '')
          setUvNote(String(row?.notes || ''))
          setUvFileReady(o.intake_type !== 'design')
          setEditing({ orderId: o.id, orderNumber: o.order_number, itemId: row?.id || '', originalDeadline: dl, originalTime: tm, files: (filesRes.files || []) as ExistingFile[] })
          setLoading(false)
          return
        }
        const spec = parseSpec(item.spec)
        const dl = o.deadline ? String(o.deadline).slice(0, 10) : ''
        const tm = o.deadline_time ? String(o.deadline_time).slice(0, 5) : ''
        setClientId(o.client_id || '')
        setSegment((o.customer_segment as 'b2b' | 'b2c' | null) || '')
        setDeadline(dl)
        setDeadlineTime(tm)
        // Jarayonlar ro'yxati texnik ko'rsatkichdan chiqadigani bilan bir xil bo'lsa — "avtomatik" rejimda qoldiramiz
        // (shunda yig'ish usuli o'zgarsa ro'yxat ham o'zi yangilanadi); qo'lda o'zgartirilgan bo'lsa — saqlanadi
        const saved = Array.isArray(o.postpress_expected) ? (o.postpress_expected as PostpressOp[]) : null
        const auto = postpressFromSpec(spec)
        const sameAsAuto = saved && saved.length === auto.length && auto.every((op) => saved.includes(op))
        // Saqlangan 1 kitob narxi (bo'lmasa — jami / nusxa). Ko'rsatiladi; "Qayta hisoblash" — avto narxga qaytaradi
        const savedCopies = Number(item.quantity || o.quantity || 1)
        const savedUnit = Number(item.unit_price) > 0 ? Number(item.unit_price)
          : Number(o.total_amount) > 0 ? Math.round(Number(o.total_amount) / savedCopies) : 0
        const draft: BookDraft = {
          ...newBook(spec),
          copies: String(item.quantity || o.quantity || 1),
          unitPrice: savedUnit > 0 ? String(savedUnit) : null,
          postpress: saved && !sameAsAuto ? saved : null,
          pagesGuessed: false,
        }
        setBooks([draft])
        setOpenKey(draft.key)
        setEditing({
          orderId: o.id,
          orderNumber: o.order_number,
          itemId: item.id,
          originalDeadline: dl,
          originalTime: tm,
          files: (filesRes.files || []) as ExistingFile[],
        })
      }
      setLoading(false)
    }
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Qoralamani saqlaş: yozişdan 800 ms keyin (har harfda emas — qotmasin). Tahrirlaşda, yaratilgandan keyin
  // va tiklaş taklifi turganda yozilmaydi
  useEffect(() => {
    if (editId || created || loading || draftOffer) return
    const t = setTimeout(() => {
      const d: OrderDraft = {
        at: Date.now(), clientId, newClientName, newClientPhone, newClientTelegram, newClientRegion, segment, deadline, deadlineTime,
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        books: books.map(({ pdfFile, designFiles, briefMedia, ...rest }) => ({ ...rest, pagesStatus: 'idle' as const })),
      }
      try {
        if (draftHasContent(d)) localStorage.setItem(DRAFT_KEY, JSON.stringify(d))
        else localStorage.removeItem(DRAFT_KEY)
      } catch { /* xotira to'la */ }
    }, 800)
    return () => clearTimeout(t)
  }, [editId, created, loading, draftOffer, clientId, newClientName, newClientPhone, newClientTelegram, newClientRegion, segment, deadline, deadlineTime, books])

  function restoreDraft(d: OrderDraft) {
    setClientId(d.clientId); setNewClientName(d.newClientName); setNewClientPhone(d.newClientPhone)
    setNewClientTelegram(d.newClientTelegram); setNewClientRegion(d.newClientRegion); setSegment(d.segment)
    setDeadline(d.deadline); setDeadlineTime(d.deadlineTime)
    if (d.books.length) {
      const restored = d.books.map((b) => ({ ...b, pdfFile: null, designFiles: [], briefMedia: [] }) as BookDraft)
      setBooks(restored)
      setOpenKey(restored[0].key)
    }
    setDraftOffer(null)
  }
  function discardDraft() {
    try { localStorage.removeItem(DRAFT_KEY) } catch { /* */ }
    setDraftOffer(null)
  }

  const selectedClient = clients.find((c) => c.id === clientId)
  // Mijoz kartasida turi belgilangan bo'lsa — şu; yo'q bo'lsa — eski qoida (taşkilot → B2B, aks holda B2C)
  const autoSegment: 'b2b' | 'b2c' = (selectedClient as { customer_segment?: 'b2b' | 'b2c' | null } | undefined)?.customer_segment
    || (selectedClient?.type === 'company' ? 'b2b' : 'b2c')
  const effectiveSegment = segment || autoSegment
  const totalCopies = books.reduce((s, b) => s + (Number(b.copies) || 0), 0)
  // Avto narx uchun: Sozlamalar → Narxlar kalkulyatori (kitob, Optimal tarif), format bo'yicha
  const [bookRates, setBookRates] = useState<Record<string, BookRate>>({})
  useEffect(() => {
    let alive = true
    const put = (data: any[]) => setBookRates(Object.fromEntries(data.map((r: any) => [r.format, { price_per_page: Number(r.price_per_page) || 0, binding_fee: Number(r.binding_fee) || 0 }])))
    const seedRates = serverSeed && Date.now() - serverSeed.generatedAt < SEED_FRESH_MS ? serverSeed.rates : null
    if (seedRates) { put(seedRates); return }
    supabase.from('price_settings').select('format, price_per_page, binding_fee').eq('product', 'kitob').eq('tariff', PRICE_TARIFF)
      .then(({ data }) => { if (alive && data) put(data) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const totalPrice = books.reduce((s, b) => s + unitPriceOf(b, bookRates) * copiesOf(b), 0)

  const updateBook = (key: string, patch: Partial<BookDraft> | ((b: BookDraft) => Partial<BookDraft>)) =>
    setBooks((bs) => bs.map((b) => (b.key === key ? { ...b, ...(typeof patch === 'function' ? patch(b) : patch) } : b)))
  const setSpec = <K extends keyof BookSpec>(key: string, k: K, v: BookSpec[K]) =>
    updateBook(key, (b) => {
      const spec = { ...b.spec, [k]: v }
      // Format özgarsa (A5 ↔ boşqa) va sahifalar PDF dan olingan bölsa — peçat betlari qayta hisoblanadi (A5: ÷2)
      if (k === 'format' && b.pagesGuessed && b.pdfPages) spec.pages = printPagesFromPdf(b.pdfPages, spec, b.fileReady || Boolean(b.pdfBooklet))
      return { spec }
    })

  // ── Tekshiruv
  const clientError = !clientId && !newClientName.trim() ? 'Mijozni tanlang yoki yangi mijoz ismini kiriting' : undefined
  const newCode = !clientId && newClientName.trim() ? newClientCode(newClientName, clients) : null
  const newTg = newClientTelegram.trim().replace(/^@/, '')
  // Bazadan tanlangan mijozda telefon raqami yöq — yangi buyurtmadan oldin raqam kiritiladi (mijozga saqlanadi)
  const pickedClient = clientId ? clients.find((c) => c.id === clientId) : undefined
  const pickedNoContact = Boolean(pickedClient && clientHasNoPhone(pickedClient))
  const phoneError = pickedNoContact
    ? (!newClientPhone.replace(/\D/g, '') ? (editId ? undefined : 'Telefon raqamini kiriting') : (phoneProblem(newClientPhone.trim()) || undefined))
    : !newCode ? undefined
    : validateClientCode(newCode.code) ? `Mijoz ID notöğri: ${validateClientCode(newCode.code)}`
    // Telefon — har qanday yangi mijozda (donalik ham) majburiy; Telegram — qöşimça, ixtiyoriy
    : !newClientPhone.replace(/\D/g, '') ? 'Telefon raqamini kiriting'
    : (phoneProblem(newClientPhone.trim()) || (newCode.retail ? null : telegramProblem(newTg)) || undefined)
  const deadlineError = !deadline ? 'Kerakli sanani tanlang' : undefined
  const uvQtyNum = Math.max(0, Math.floor(Number(uvQty) || 0))
  const uvErrors: Record<string, string> = !isItemForm ? {} : Object.fromEntries(Object.entries({
    uvName: !uvName.trim() ? (isUvForm ? 'Mahsulot nomini kiriting' : 'Nimani buyurtma qilişganini yozing') : '',
    uvQty: uvQtyNum < 1 ? 'Sonini kiriting' : uvQtyNum > 20_000 ? '20 000 dan oşmasin' : '',
    uvFile: isUvForm && !editing && uvFileReady && !uvFiles.length ? 'Tayyor faylni yuklang yoki «Dizayn kerak»ni tanlang' : '',
  }).filter(([, v]) => v))
  // Har qanday kun (qizil, sariq, yashil) — soat majburiy: yangi buyurtmada ham, tahrirlashda ham
  // (o'tib ketgan eski sana bundan mustasno)
  const needsTime = Boolean(deadline) && deadline >= todayIso()
  const deadlineTimeError = !needsTime ? undefined
    : !isValidTime(deadlineTime) ? 'Soatni tanlang'
    : deadline === todayIso() && !(editing && deadline === editing.originalDeadline && deadlineTime === editing.originalTime)
      && new Date(`${deadline}T${deadlineTime}:00+05:00`).getTime() <= Date.now() ? 'Bu soat allaqaçon ötib ketgan' : undefined
  function bookErrors(b: BookDraft): BookErrors {
    const e: BookErrors = validateSpec(b.spec)
    if (!(Number(b.copies) >= 1)) e.copies = 'Kitob sonini kiriting (kamida 1)'
    if (b.fileReady && !b.archiveFile && !created) {
      e.pdf = clientId ? 'Mijoz arxividan içki blok faylini tanlang' : 'Arxivdan tanlaş uçun avval mavjud mijozni tanlang'
    }
    return e
  }

  // ── Kitoblar
  function addBook(copyFrom?: BookDraft) {
    const nb = copyFrom
      ? { ...newBook({ ...copyFrom.spec, title: '', pages: null, spineMm: null, coverBriefMedia: false, bookletFile: false }), copies: copyFrom.copies, postpress: copyFrom.postpress }
      : newBook()
    setBooks((bs) => [...bs, nb])
    setOpenKey(nb.key)
    setTimeout(() => document.getElementById(`book-${nb.key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }
  async function removeBook(b: BookDraft, i: number) {
    if (books.length <= 1) return
    if (!(await confirmDialog({ title: `${b.spec.title || `${i + 1}-kitob`} öçirilsinmi?`, message: 'Kitobning barça maʼlumotlari va fayllari formadan olib taşlanadi.', tone: 'danger', confirmLabel: 'Öçiriş', cancelLabel: 'Bekor qiliş' }))) return
    setBooks((bs) => bs.filter((x) => x.key !== b.key))
    if (openKey === b.key) setOpenKey(null)
  }

  async function onPdfPick(key: string, f: File) {
    if (f.type && f.type !== 'application/pdf') {
      setSubmitError('Içki blok uçun faqat PDF fayl qabul qilinadi')
      return
    }
    setSubmitError('')
    // Fayl nomida "booklet"/"buklet" (booklet16, booklet24, buklet...) — menejer allaqaçon booklet qilingan faylni yuklagan
    // (egasi, 2026-11-28): betlar 2 ga BÖLINMAYDI, fayldagi har bet kitobda 2 sahifa (bookletFile). Nomdan bu belgi olib tashlanadi
    const alreadyBooklet = BOOKLET_IN_NAME.test(f.name)
    // Kitob nomi har doim yuklangan fayl nomidan olinadi (kerak bo'lsa keyin qo'lda tuzatiladi)
    const nameFromFile = f.name.replace(/\.pdf$/i, '').replace(BOOKLET_TAG, ' ').replace(/[_]+/g, ' ').replace(/\s{2,}/g, ' ').trim()
    updateBook(key, (b) => ({
      pdfFile: f,
      pdfBooklet: alreadyBooklet,
      pagesStatus: 'detecting',
      titleFromFile: Boolean(nameFromFile),
      spec: { ...b.spec, title: nameFromFile || b.spec.title, bookletFile: alreadyBooklet || b.fileReady },
    }))
    const pages = await guessPdfPages(f)
    // A5 — yangi fayl dizaynda booklet qilinadi: peçat betlari = PDF betlari ÷ 2 (karişok ×2 dan hisoblanadi).
    // Nomida booklet bo'lsa — bölinmaydi
    updateBook(key, (b) => (b.pdfFile !== f ? {} : pages
      ? { pagesGuessed: true, pdfPages: pages, pagesStatus: 'idle', spec: { ...b.spec, pages: printPagesFromPdf(pages, b.spec, alreadyBooklet) } }
      : { pagesGuessed: false, pagesStatus: 'failed' }))
  }

  /** Kitobning ichki blok PDF'i bormi (arxivdan yoki kompyuterdan) — bo'lsa "PDF buyurtma", bo'lmasa "Dizayn TY" */
  const hasPdf = (b: BookDraft) => (b.fileReady ? Boolean(b.archiveFile) : Boolean(b.pdfFile))

  async function onArchivePick(key: string, f: ArchiveFile) {
    setArchiveFor(null)
    const nameFromFile = f.fileName.replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').replace(/\s{2,}/g, ' ').trim()
    // Qayta pechat (egasi, 2026-12-21): oldingi buyurtmadagi qiymatlar formaga O'ZI yoziladi — format, ichki va muqova
    // qog'ozi, laminatsiya, bet soni va o'sha buyurtmada qo'lda hisoblangan 1 dona narxi. Boshqa maydonlarga tegilmaydi
    const prev = f.prev
    const prevSpec = archivePrevSpec(prev)
    const prevPages = prev?.pages && prev.pages > 0 ? prev.pages : null
    updateBook(key, (b) => ({
      archiveFile: f,
      pagesStatus: 'detecting',
      titleFromFile: Boolean(nameFromFile),
      spec: { ...b.spec, ...prevSpec, title: nameFromFile || b.spec.title, ...(prevPages ? { pages: prevPages } : {}) },
      ...(prev?.unitPrice ? { unitPrice: String(prev.unitPrice) } : {}),
    }))
    let pages: number | null = null
    try {
      const r = await fetch(`/api/files/${f.id}?json=1`)
      const j = await r.json()
      if (r.ok && j.url) pages = await countPagesAtUrl(j.url)
    } catch { /* sahifani qo'lda kiritadi */ }
    // Arxivdagi tayyor fayl allaqaçon booklet — betlar bölinmaydi
    // Oldingi buyurtmada bet soni bor bo'lsa — o'sha qoladi (aynan shu bilan bosilgan); yo'q bo'lsa PDF dan
    updateBook(key, (b) => (b.archiveFile?.id !== f.id ? {} : prevPages
      ? { pagesGuessed: true, pdfPages: pages, pagesStatus: 'idle', spec: { ...b.spec, pages: prevPages } }
      : pages
      ? { pagesGuessed: true, pdfPages: pages, pagesStatus: 'idle', spec: { ...b.spec, pages: printPagesFromPdf(pages, b.spec, true) } }
      : { pagesGuessed: false, pagesStatus: 'failed' }))
  }

  // ── Yuborish
  async function uploadFiles(orders: { orderId: string; orderNumber: string; itemId: string | null }[]) {
    const queue: { file: File; kind: UploadKind; orderId: string; itemId: string | null }[] = []
    // UV: fayl tayyor bölsa — bosiladigan fayl (pdf), dizayn kerak bölsa — dizaynerga namuna/logo (design)
    if (isItemForm && orders[0]) for (const f of uvFiles) queue.push({ file: f, kind: isUvForm && !uvFileReady ? 'design' : 'pdf', orderId: orders[0].orderId, itemId: orders[0].itemId })
    if (!isItemForm) books.forEach((b, i) => {
      const o = orders[i]
      if (!o) return
      if (b.pdfFile && !b.fileReady) queue.push({ file: b.pdfFile, kind: 'pdf', orderId: o.orderId, itemId: o.itemId })
      if (b.spec.coverSource === 'design') {
        for (const f of b.designFiles) queue.push({ file: f, kind: 'design', orderId: o.orderId, itemId: o.itemId })
        for (const f of b.briefMedia) queue.push({ file: f, kind: 'design', orderId: o.orderId, itemId: o.itemId })
      }
    })
    const pending = queue.filter((q) => !uploaded.current.has(q.file))
    const failed: string[] = []

    // Hamma vazifalar (arxivdan nusxalash + yangi fayllar) bitta navbatda, 3 tadan PARALLEL.
    // Oldin birin-ketin edi: har fayl ~4–6 s "qog'ozbozlik" (API so'rovlari) ustiga qo'shilib borardi.
    type Task = { label: string; bytes: number; run: (onBytes: (n: number) => void) => Promise<void> }
    const tasks: Task[] = []
    books.forEach((b, i) => {
      const o = orders[i]
      if (!o || !b.fileReady || !b.archiveFile) return
      const af = b.archiveFile
      const tag = `${o.orderId}:${af.id}`
      if (copied.current.has(tag)) return
      tasks.push({
        label: af.fileName,
        bytes: 0,
        run: async () => {
          const r = await fetch('/api/files/copy', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            // Dizaynersiz bosma — fayl eski buyurtmadan KO'CHADI (ikkinchi nusxa yo'q); dizaynerga ketsa — nusxa
            body: JSON.stringify({ sourceFileId: af.id, orderId: o.orderId, orderItemId: o.itemId, withCover: goesDirectToPrint(b) && !isNoCover(b.spec), move: goesDirectToPrint(b) }),
          })
          const j = await r.json().catch(() => ({}))
          if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
          copied.current.add(tag)
        },
      })
    })
    for (const { file, kind, orderId, itemId } of pending) {
      tasks.push({
        label: file.name,
        bytes: file.size,
        run: async (onBytes) => {
          await uploadOrderFile(file, { orderId, orderItemId: itemId ?? undefined, kind, onProgress: (l) => onBytes(l) })
          uploaded.current.add(file)
        },
      })
    }

    // Umumiy foiz; ekranni soniyasiga ~5 martadan ko'p yangilamaymiz (forma og'ir — har yangilanish qayta chiziladi)
    const totalBytes = tasks.reduce((s, t) => s + t.bytes, 0)
    const loaded = new Array(tasks.length).fill(0)
    let doneCount = 0
    let lastPaint = 0
    const paint = (force = false) => {
      const now = performance.now()
      if (!force && now - lastPaint < 200) return
      lastPaint = now
      const pct = totalBytes ? Math.round((loaded.reduce((s, n) => s + n, 0) / totalBytes) * 100) : 0
      setUploadStatus(`Fayllar yuklanmoqda: ${doneCount}/${tasks.length} tayyor${totalBytes ? ` — ${pct}%` : ''}`)
    }
    paint(true)
    let next = 0
    const worker = async () => {
      while (next < tasks.length) {
        const idx = next++
        const t = tasks[idx]
        try {
          await t.run((n) => { loaded[idx] = n; paint() })
          loaded[idx] = t.bytes
        } catch (e: any) {
          failed.push(`${t.label} (${e?.message || 'xato'})`)
        }
        doneCount++
        paint(true)
      }
    }
    await Promise.all(Array.from({ length: Math.min(3, tasks.length) }, worker))
    setUploadStatus('')
    if (failed.length) {
      setSubmitError(editing
        ? `Özgarişlar saqlandi, lekin fayl yuklanmadi: ${failed.join('; ')}. "Saqlaş" tugmasini qayta bosing.`
        : `Buyurtmalar yaratildi (${orders.map((o) => o.orderNumber).join(', ')}), lekin fayl yuklanmadi: ${failed.join('; ')}. "Fayllarni qayta yuklaş" tugmasini bosing.`)
      return
    }
    leavingRef.current = true // saqlandi — çiqişda sörovsiz
    router.push(`/dashboard?highlight=${orders[0].orderId}`)
  }

  /** Xato kalitlari → odam o'qiydigan maydon nomlari */
  const FIELD_LABELS: Record<string, string> = {
    title: 'Kitob nomi', pages: 'Sahifalar', copies: 'Kitob soni', pdf: 'Içki blok fayli', format: 'Kitob formati',
    bookType: 'Kitob turi', readingSide: 'Yiğilişi (öqiş tomoni)', printer: 'Printer', paper: 'Qoğoz',
    coverSource: 'Muqova fayli', coverPaper: 'Muqova qoğozi', lamination: 'Muqova laminatsiyasi', coverBrief: 'Muqova texnik buyruği',
    binding: 'Termokley / Prujina', stitching: 'Tikilişi', signature: 'Daftar (sahifa)', stapleSide: 'Daftar (tikiş joyi)',
    hardBinding: 'Içki qism yiğilişi', cover: 'Muqova fayli',
  }
  // "Buyurtma yaratiş" bosilgandan keyin: to'ldirilmagan maydonlar ro'yxati — tugma yonida ko'rinadi va maydonlar
  // to'ldirilgani sari qisqaradi (xato yozuvi ekrandan tashqarida qolib, tugma "ishlamayotgandek" tuyulmasin)
  const missing: string[] = !showErrors ? [] : [
    ...(clientError ? ['Mijoz'] : []),
    ...(phoneError ? [pickedNoContact ? 'Mijoz telefoni' : 'Yangi mijoz telefoni'] : []),
    ...(deadlineError ? ['Kerakli sana'] : []),
    ...(deadlineTimeError ? ['Soat'] : []),
    ...(isItemForm ? Object.keys(uvErrors).map((k) => ({ uvName: isUvForm ? 'Mahsulot nomi' : 'Mahsulot yoki xizmat', uvQty: 'Soni', uvFile: 'Fayl' } as Record<string, string>)[k]) : []),
    ...(isItemForm ? [] : books).flatMap((b, i) => Object.keys(bookErrors(b)).map((k) =>
      `${books.length > 1 ? `${i + 1}-kitob: ` : ''}${FIELD_LABELS[k] || k}`)),
  ]
  async function submit() {
    setSubmitError('')
    // Hammasini tekshiramiz; xato bo'lsa birinchi xatoli joyni ochib ko'rsatamiz
    const firstBad = isItemForm ? undefined : books.find((b) => Object.keys(bookErrors(b)).length > 0)
    const uvBad = isItemForm && Object.keys(uvErrors).length > 0
    if (clientError || phoneError || deadlineError || deadlineTimeError || firstBad || uvBad) {
      setShowErrors(true)
      if (firstBad && !(clientError || phoneError || deadlineError || deadlineTimeError)) setOpenKey(firstBad.key)
      setTimeout(() => {
        const el = document.querySelector('[aria-invalid="true"]') as HTMLElement | null
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        ;((el?.querySelector('button, input') as HTMLElement | null) ?? el)?.focus?.({ preventScroll: true })
      }, 400)
      return
    }
    setSubmitting(true)
    try {
      if (created) {
        await uploadFiles(created)
        return
      }
      let cid = clientId
      if (!cid && newClientName.trim()) {
        // ID: donalik — yozilganning o'zi; asosiy — bazadagi eng so'nggi raqamdan keyingisi (boshqa menejer ham qo'shgan bo'lishi mumkin)
        // Hamma mijoz kerak (1000 tada kesilsa — takror ID çiqardi)
        const { data: codes, error: codesErr } = await selectAll<any>((a, b) => supabase.from('clients').select('client_code, notes').order('id').range(a, b))
        if (codesErr) throw new Error(`Mijoz ID si aniqlanmadi: ${codesErr.message}`)
        const all = (codes || []) as { client_code: string | null; notes: string | null }[]
        const typed = newClientName.trim()
        const retail = isRetailCode(typed.startsWith('#') ? typed : `#${typed}`)
        const code = retail
          ? (typed.startsWith('#') ? typed : `#${typed}`)
          : `#${slugifyNameForCode(baseNameForCode(typed)) || 'Client'}${calculateNextSequence(all).nextSeqStr}`
        if (all.some((c) => (c.client_code || '').toLowerCase() === code.toLowerCase())) {
          throw new Error(`"${code}" ID li mijoz allaqaçon bor — uni qidiruvdan tanlang yoki boşqa ID yozing`)
        }
        const name = retail ? (nameFromCode(code) || code) : (baseNameForCode(typed) || typed.replace(/^#/, ''))
        const phone = newClientPhone.trim()
        const tg = newClientTelegram.trim().replace(/^@/, '')
        if (!phone.replace(/\D/g, '')) throw new Error('Yangi mijozning telefon raqamini kiriting')
        const { data: nc, error } = await supabase.from('clients').insert({
          client_code: code,
          type: 'individual',
          first_name: name,
          last_name: '',
          company_name: name,
          phone_primary: phone || '—',
          telegram_username: tg || null,
          address: newClientRegion || null,
          notes: code,
          status: 'active',
          // Buyurtmada tanlangan tur — keyingi buyurtmalarda şu mijoz uçun özi qöyiladi
          customer_segment: effectiveSegment,
          total_orders: 0,
          total_spent: 0,
          assigned_manager_id: managerId,
        }).select('id').single()
        if (error) throw error
        cid = nc.id
        // qayta urinishda mijoz ikkinchi marta yaratilmasin
        setClients((p) => [...p, { id: nc.id, type: 'individual', client_code: code, first_name: name, company_name: name, phone_primary: phone || '—', telegram_username: tg || undefined }])
        setClientId(nc.id)
        setNewClientName('')
        setNewClientPhone('')
        setNewClientTelegram('')
        setNewClientRegion('')
      }
      // Bazadagi raqamsiz mijoz: kiritilgan telefon avval mijoz kartasiga yoziladi (keyin u qizil turmaydi)
      if (cid && pickedNoContact && newClientPhone.replace(/\D/g, '')) {
        const phone = newClientPhone.trim()
        const { error: phErr } = await supabase.from('clients').update({ phone_primary: phone }).eq('id', cid)
        if (phErr) throw phErr
        setClients((p) => p.map((c) => (c.id === cid ? { ...c, phone_primary: phone } : c)))
        setNewClientPhone('')
      }

      // ── Bitta mahsulotli buyurtmani tahrirlash: nomi, soni, narxi, izohi, mijoz va sana; bosqich o'zgarmaydi
      if (editing && isItemForm) {
        const res = await fetch(`/api/orders/${editing.orderId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            itemId: editing.itemId || null,
            clientId: cid || null,
            customerSegment: effectiveSegment,
            deadline: deadline || null,
            deadlineTime: needsTime && isValidTime(deadlineTime) ? deadlineTime : null,
            item: { name: uvName.trim(), quantity: uvQtyNum, total: Math.max(0, Number(uvPrice) || 0), notes: uvNote.trim() || null },
          }),
        })
        const json = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`)
        if (json.itemId && !editing.itemId) setEditing((e) => (e ? { ...e, itemId: json.itemId } : e))
        await uploadFiles([{ orderId: editing.orderId, orderNumber: editing.orderNumber, itemId: json.itemId || editing.itemId || null }])
        return
      }

      // ── Bitta mahsulotli buyurtma: UV pechat (PDF buyurtma yoki Dizayn → UV → Tayyor) yoki oddiy buyurtma
      //    (kitob qo'shimchasi yo'q kompaniya: taxtaning birinchi ustuniga tushadi; bosma qismlari yo'q)
      if (isItemForm) {
        const total = Math.max(0, Number(uvPrice) || 0)
        const name = uvName.trim()
        const note = uvNote.trim()
        const res = await fetch('/api/orders/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: withRequestId({
            ...(isUvForm ? { line: 'uv' } : { tracksExpected: [] }),
            clientId: cid || null,
            leadId: leadId || null,
            deadline: deadline || null,
            deadlineTime: needsTime && isValidTime(deadlineTime) ? deadlineTime : null,
            isUrgent: false,
            intakeType: isUvForm && !uvFileReady ? 'design' : 'pdf',
            customerSegment: effectiveSegment,
            items: [{ name, quantity: uvQtyNum, unitPrice: uvQtyNum ? Math.round(total / uvQtyNum) : total, totalPrice: total, notes: note || null }],
            totalAmount: total,
            quantity: uvQtyNum,
            description: [isUvForm ? `UV pechat: ${name}, ${uvQtyNum} dona` : `${name}, ${uvQtyNum} dona`, note ? `Izoh: ${note}` : ''].filter(Boolean).join(' | '),
            ...(isUvForm ? {} : { orderName: name }),
          }),
        })
        const json = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`)
        const orders = (json.orders || []) as { orderId: string; orderNumber: string; itemId: string | null }[]
        setCreated(orders)
        await uploadFiles(orders)
        return
      }

      // ── Tahrirlash: buyurtma va kitobni yangilaymiz, so'ng yangi qo'shilgan fayllarni yuklaymiz
      if (editing) {
        const b = books[0]
        const unit = unitPriceOf(b, bookRates)
        const res = await fetch(`/api/orders/${editing.orderId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            itemId: editing.itemId,
            clientId: cid || null,
            ...(b.spec.freeSample ? { price: 0 } : unit > 0 ? { price: unit * copiesOf(b) } : {}),
            customerSegment: effectiveSegment,
            deadline: deadline || null,
            deadlineTime: needsTime && isValidTime(deadlineTime) ? deadlineTime : null,
            book: {
              spec: normalizeSpec(b.spec),
              copies: Math.max(1, Math.floor(Number(b.copies) || 1)),
              postpress: b.postpress ?? postpressFromSpec(b.spec),
            },
          }),
        })
        const json = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`)
        await uploadFiles([{ orderId: editing.orderId, orderNumber: editing.orderNumber, itemId: editing.itemId }])
        return
      }

      const res = await fetch('/api/orders/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: withRequestId({
          clientId: cid || null,
          leadId: leadId || null,
          designRequestId: designRequestId || null,
          deadline: deadline || null,
          deadlineTime: needsTime && isValidTime(deadlineTime) ? deadlineTime : null,
          isUrgent: false,
          tracksExpected: ['muqova', 'pechat'],
          intakeType: 'design',
          customerSegment: effectiveSegment,
          books: books.map((b) => ({
            // PDF bor → "PDF buyurtma" ustuni, yo'q → "Dizayn TY"
            intakeType: hasPdf(b) ? 'pdf' : 'design',
            directPrint: goesDirectToPrint(b),
            archiveFileId: b.fileReady ? b.archiveFile?.id ?? null : null,
            spec: normalizeSpec({ ...b.spec, spineMm: spineFromSpec(normalizeSpec(b.spec)) }),
            copies: copiesOf(b),
            price: unitPriceOf(b, bookRates) * copiesOf(b),
            postpress: b.postpress ?? postpressFromSpec(b.spec),
          })),
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`)
      const orders = (json.orders || []) as { orderId: string; orderNumber: string; itemId: string | null }[]
      setCreated(orders)
      try { localStorage.removeItem(DRAFT_KEY) } catch { /* */ }
      await uploadFiles(orders)
    } catch (e: any) {
      const what = editing ? 'Özgarişlar saqlanmadi' : 'Buyurtma yaratilmadi'
      setSubmitError(e?.message ? `${what}: ${e.message}` : what)
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center" role="status" aria-label="Yuklanmoqda">
        <Loader2 className="w-7 h-7 animate-spin text-slate-400" />
      </div>
    )
  }

  const bookLabel = (b: BookDraft, i: number) => b.spec.title.trim() || `${i + 1}-kitob`

  if (loadError) {
    return (
      <div className="p-4 sm:p-5 max-w-3xl mx-auto">
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">{loadError}</div>
        <Link href="/dashboard" className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 hover:underline">
          <ArrowLeft className="w-4 h-4" /> Taxtaga qaytiş
        </Link>
      </div>
    )
  }

  return (
    <div data-order-form className="px-4 sm:px-5 py-4 max-w-6xl 2xl:max-w-[calc(1640*var(--px))] mx-auto">
      {/* Sarlavha — bitta ixcham qator (oldin ikonka + ikki qator, ~100 px; HOLAT.md 6.1, Y1) */}
      <div className="flex items-center gap-2.5 mb-3">
        <Link href={editing ? `/dashboard?highlight=${editing.orderId}` : '/dashboard'} aria-label="Orqaga — buyurtmalar taxtasi" className="-ml-1.5 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <span aria-hidden="true" className="w-8 h-8 shrink-0 rounded-lg bg-slate-900 text-white flex items-center justify-center">
          {editing ? <Pencil className="w-4 h-4" /> : <ClipboardPlus className="w-4 h-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-x-3 min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 truncate shrink-0">
            {editing ? `Buyurtmani tahrirlaş · ${editing.orderNumber}` : 'Yangi buyurtma'}
          </h1>
          <p className="text-sm text-slate-500 truncate min-w-0">
            {editing
              ? (isItemForm ? 'Bosqiç özgarmaydi. Yangi tanlangan fayllar qöşiladi.' : "Bosqiç özgarmaydi. Narx — yuqoridagi «1 kitob narxi» böyiça. Yangi tanlangan fayllar qöşiladi.")
              : <>{isUvForm ? 'UV pechat buyurtmasi — UV xodimning Kanbaniga tuşadi' : isItemForm ? 'Buyurtma taxtaning birinçi ustuniga tuşadi' : 'Har bir kitob alohida buyurtma bölib oçiladi'}{nextNumber && !created ? ` · keyingi raqam ${nextNumber}` : ''}</>}
          </p>
          </div>
          {!editing && kinds.length > 1 && (
            <div role="radiogroup" aria-label="Buyurtma turi" className="mt-2 inline-flex rounded-lg bg-slate-100 p-0.5">
              {kinds.map(([k, label]) => (
                <button key={k} type="button" role="radio" aria-checked={orderKind === k} disabled={Boolean(created)}
                  onClick={() => { setOrderKind(k); setShowErrors(false) }}
                  className={cn('h-8 px-3.5 rounded-md text-sm font-medium transition-colors disabled:opacity-60',
                    orderKind === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900')}>
                  {label}
                </button>
              ))}
            </div>
          )}
          {draftOffer && !editing && !isItemForm && (
            <div role="status" className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <span>Tugallanmagan buyurtma qoralamasi bor{draftOffer.books[0]?.spec?.title ? ` («${draftOffer.books[0].spec.title}»)` : ''}. Fayllarni qayta tanlaş kerak bo'ladi.</span>
              <span className="flex gap-1.5">
                <button type="button" onClick={() => restoreDraft(draftOffer)} className="h-8 px-3 rounded-md bg-slate-900 text-white text-xs font-semibold">Davom ettiriş</button>
                <button type="button" onClick={discardDraft} className="h-8 px-3 rounded-md border border-amber-300 text-xs font-medium">Öçiriş</button>
              </span>
            </div>
          )}
          {leadInfo && !editing && (
            <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-md bg-blue-50 px-2 py-1 text-xs font-medium text-blue-800">
              Lid: {leadInfo.contact}{leadInfo.clientLabel ? ` · ${leadInfo.clientLabel}` : ''} — buyurtma şu lidga bog'lanadi
            </p>
          )}
        </div>
      </div>

      <div className="space-y-3">
        {/* Buyurtma — barcha kitoblar uchun umumiy. Kulrang sarlavha qatori yo'q (~50 px) — sarlavha faqat ekran o'quvchi uchun */}
        <section aria-labelledby="order-h" className="rounded-xl border border-slate-200 bg-white">
          <h2 id="order-h" className="sr-only">Buyurtma</h2>
          {/* Keng ekranda hammasi bitta qatorda: mijoz | mijoz turi | buyurtma turi | sana */}
          <div className="p-3.5 sm:p-4 grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_auto_minmax(0,1fr)] lg:items-start">
          <ClientPicker
            clients={clients}
            selectedId={clientId}
            onSelect={(id) => {
              setClientId(id)
              setSegment('')
              // arxiv fayllari oldingi mijozniki edi — olib tashlanadi
              if (id !== clientId) setBooks((bs) => bs.map((b) => (b.archiveFile ? { ...b, archiveFile: null, ...clearedFromFile(b) } : b)))
            }}
            newName={newClientName}
            newPhone={newClientPhone}
            onNewName={setNewClientName}
            onNewPhone={setNewClientPhone}
            newTelegram={newClientTelegram}
            onNewTelegram={setNewClientTelegram}
            newRegion={newClientRegion}
            onNewRegion={setNewClientRegion}
            error={showErrors ? clientError : undefined}
            phoneError={showErrors ? phoneError : undefined}
          />
          <div className="lg:contents">
            <Choice name="segment" label="Mijoz turi" value={effectiveSegment} onChange={(v) => setSegment(v as 'b2b' | 'b2c')}
              options={[{ value: 'b2b', label: 'B2B' }, { value: 'b2c', label: 'B2C' }]} />
          </div>
          <DateField id="deadline" label="Kerakli sana" required value={deadline} onChange={setDeadline}
            requiredDays={requiredDays}
            time={deadlineTime} onTimeChange={setDeadlineTime} timeRequired={needsTime}
            timeError={showErrors ? deadlineTimeError : undefined}
            allowIso={editing?.originalDeadline || undefined}
            error={showErrors ? deadlineError : undefined} />
          </div>
        </section>

        {/* Bitta mahsulotli buyurtma: UV pechat (2026-12-07) yoki oddiy buyurtma (kitob qo'shimchasi yo'q kompaniya) */}
        {isItemForm && (
          <section aria-labelledby="uv-h" className={cn('rounded-xl border bg-white', isUvForm ? 'border-violet-200' : 'border-slate-200')}>
            <div className="px-4 pt-3.5 flex items-center gap-2">
              {isUvForm && <span className="inline-flex items-center rounded-md bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-800">UV</span>}
              <h2 id="uv-h" className="text-sm font-semibold text-slate-900">{isUvForm ? 'UV pechat — lazerli böyoq bilan bosiş' : 'Nima buyurtma qilindi'}</h2>
            </div>
            <div className="p-4 grid gap-3 lg:grid-cols-2 lg:gap-x-8">
              <div className="space-y-3 min-w-0">
                <Field id="uv-name" label={isUvForm ? 'Mahsulot' : 'Mahsulot yoki xizmat'} required value={uvName} onChange={setUvName}
                  placeholder={isUvForm ? 'Masalan: ruçka, bloknot, termos' : 'Masalan: oşxona mebeli, 3 ta stol'} error={showErrors ? uvErrors.uvName : undefined} />
                <div className="grid grid-cols-2 gap-3">
                  <Field id="uv-qty" label="Soni" required value={uvQty} inputMode="numeric"
                    onChange={(v) => setUvQty(v.replace(/\D/g, '').slice(0, 6))} placeholder="0"
                    error={showErrors ? uvErrors.uvQty : undefined} />
                  <div>
                    <label htmlFor="uv-price" className="block text-sm font-medium text-slate-800 mb-1.5">Jami narx</label>
                    <div className="relative">
                      <MoneyInput id="uv-price" value={uvPrice} onChange={setUvPrice} describedBy="uv-price-hint"
                        className="w-full h-10 pl-3 pr-12 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 tabular-nums focus:border-slate-400 outline-none" />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400" aria-hidden="true">söm</span>
                    </div>
                    <p id="uv-price-hint" className="mt-1 text-xs text-slate-500">
                      {uvQtyNum > 0 && Number(uvPrice) > 0 ? `1 dona ≈ ${fmtSum(Math.round(Number(uvPrice) / uvQtyNum))} söm` : 'Hamma mahsulot uçun'}
                    </p>
                  </div>
                </div>
                <div>
                  <label htmlFor="uv-note" className="block text-sm font-medium text-slate-800 mb-1.5">Izoh <span className="font-normal text-slate-500">(ixtiyoriy)</span></label>
                  <textarea id="uv-note" value={uvNote} onChange={(e) => setUvNote(e.target.value.slice(0, 1000))} rows={3}
                    placeholder={isUvForm ? 'Rangi, joylaşuvi, ölçami…' : 'Ölçami, rangi, yetkazib beriş manzili…'}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 outline-none resize-y" />
                </div>
              </div>
              <div className="space-y-3 min-w-0 lg:border-l lg:border-slate-100 lg:pl-8">
                {isUvForm && !editing && (
                <Choice name="uv-intake" label="Fayl" value={uvFileReady ? 'ready' : 'design'}
                  onChange={(v) => setUvFileReady(v === 'ready')}
                  options={[{ value: 'ready', label: 'Fayl tayyor' }, { value: 'design', label: 'Dizayn kerak' }]} />
                )}
                <MultiFilePick id="uv-files"
                  label={!isUvForm ? 'Fayllar: rasm, çizma, şartnoma (ixtiyoriy)' : uvFileReady ? 'Bosiladigan fayl (PDF, rasm, AI, CDR)' : 'Namuna, logo (ixtiyoriy)'}
                  accept="image/*,application/pdf,.pdf,.ai,.psd,.cdr,.eps,.svg,.zip"
                  files={uvFiles} onAdd={(fs) => setUvFiles((p) => [...p, ...fs])} onRemove={(i) => setUvFiles((p) => p.filter((_, j) => j !== i))} />
                {showErrors && uvErrors.uvFile && <FieldError id="uv-files-error" msg={uvErrors.uvFile} />}
                {editing && editing.files.length > 0 && <ExistingFilesBox title="Yuklangan fayllar" files={editing.files} />}
                {isUvForm && !editing && (
                <p className="text-xs text-slate-500">
                  {uvFileReady
                    ? 'Karta «PDF buyurtma» ustuniga tuşadi, dizayner tekşirib UV ga yuboradi.'
                    : 'Karta dizaynerga («Dizayn» ustuni) tuşadi, tayyor bölgaç UV ga yuboriladi.'}
                </p>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Kitoblar */}
        {!isItemForm && books.map((b, i) => {
          // Bitta kitob bo'lsa doim ochiq — yopib bo'lmaydi
          const single = books.length === 1
          const open = single || openKey === b.key
          const e: BookErrors = showErrors ? bookErrors(b) : {}
          const hasErrors = showErrors && Object.keys(bookErrors(b)).length > 0
          const chips = specChips(b.spec)
          const autoOps = postpressFromSpec(b.spec)
          const ops = b.postpress ?? autoOps
          const id = (s: string) => `${s}-${b.key}`
          return (
            <section key={b.key} id={`book-${b.key}`} aria-labelledby={id('h')}
              className={cn('rounded-xl border bg-white scroll-mt-4', hasErrors ? 'border-red-300' : 'border-slate-200')}>
              {/* Kitob sarlavhasi — bosilganda ochiladi/yopiladi; o'ngida "Nusxa olish" va "O'chirish"
                  (oldin kitob ostida alohida qator edi — forma bir ekranga sig'sin, HOLAT.md 6.1 Y2) */}
              <div className={cn('flex items-center', open ? 'bg-slate-50/80 border-b border-slate-200 rounded-t-xl' : 'rounded-xl')}>
              <button type="button" onClick={() => { if (!single) setOpenKey(open ? null : b.key) }}
                aria-expanded={open} aria-controls={id('body')} aria-disabled={single || undefined}
                className={cn('min-w-0 flex-1 flex items-center gap-3 px-4 sm:px-5 py-2.5 text-left transition-colors',
                  open ? 'rounded-tl-xl' : 'rounded-xl hover:bg-slate-50',
                  single && 'cursor-default')}>
                <BookOpen className="w-4 h-4 shrink-0 text-slate-400" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span id={id('h')} className="block text-base font-semibold text-slate-900 truncate">
                    {books.length > 1 ? `${i + 1}. ` : ''}{bookLabel(b, i)}
                  </span>
                  {!open && (
                    <span className="block text-xs text-slate-500 truncate">
                      {Number(b.copies) || 0} nusxa{b.spec.pages ? ` · ${b.spec.pages} sahifa` : ''}{unitPriceOf(b, bookRates) > 0 ? ` · ${fmtSum(unitPriceOf(b, bookRates) * copiesOf(b))} söm` : ''}{chips.length ? ` · ${chips.join(' · ')}` : ''}
                    </span>
                  )}
                </span>
                {hasErrors && <span className="text-xs font-semibold text-red-600 shrink-0">Töldiriş kerak</span>}
                {!single && <ChevronDown className={cn('w-4 h-4 text-slate-400 shrink-0 transition-transform', open && 'rotate-180')} aria-hidden="true" />}
              </button>
              {!editing && open && (
                <div className="flex items-center gap-1 pr-2 shrink-0">
                  <button type="button" onClick={() => addBook(b)}
                    title="Qoğoz, muqova va yiğiş sozlamalari nusxalanadi; nomi va fayli yangidan kiritiladi"
                    className="h-8 px-2.5 rounded-lg text-slate-700 hover:bg-slate-200/60 text-sm font-medium inline-flex items-center gap-1.5 transition-colors">
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" /> Nusxa oliş
                  </button>
                  {books.length > 1 && (
                    <button type="button" onClick={() => removeBook(b, i)}
                      className="h-8 px-2.5 rounded-lg text-rose-600 hover:bg-rose-50 text-sm font-medium inline-flex items-center gap-1.5 transition-colors">
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> Öçiriş
                    </button>
                  )}
                </div>
              )}
              </div>

              <div id={id('body')} className="smooth-slide-banner" data-state={open ? 'open' : 'closed'}>
                <div className="smooth-slide-banner-inner">
                  <div {...(!open ? { inert: true } : {})} className="p-4 space-y-3">
                    {/* Ustunlar (HOLAT.md 6.1, Y2): o'rta ekranda 2 ta — chapda ① Kitob va ② Ichki blok ustma-ust, o'ngda ③ Muqova va yig'ish;
                        juda keng ekranda (2xl) uchalasi yonma-yon — forma bir ekranga sig'adi */}
                    <div className="grid gap-y-2.5 lg:grid-cols-2 lg:gap-x-8 2xl:grid-cols-3">
                    <div className="space-y-2.5 lg:col-start-1 lg:row-start-1">
                    <Group title="Kitob">
                      {/* Tahrirlashda: faqat kitobning o'z fayllari (ichki blok PDF va h.k.); texnik buyruq
                          audio/videosi, logolar va dizayner muqovasi — o'z bo'limlarida (o'ngda) */}
                      {editing && (groupExistingFiles(editing.files).book.length > 0 ? (
                        <ExistingFilesBox title="Mavjud fayllar" files={groupExistingFiles(editing.files).book}
                          note="Quyida tanlangan fayllar qöşiladi; eskisini öçiriş — Kanbandagi «Fayllar» oynasida." />
                      ) : (
                        <p className="text-xs text-slate-500">Kitob fayli hali yuklanmagan.</p>
                      ))}
                      {/* "Fayl tayyor" — har bir kitob uchun alohida: belgilansa PDF mijoz arxividan tanlanadi */}
                      <button
                        type="button"
                        role="switch"
                        aria-checked={b.fileReady}
                        // Tayyor fayl booklet qilib terilgan — sahifalar (A5 / Nitko) ×2 hisoblanadi; yangi faylda — yo'q
                        onClick={() => updateBook(b.key, (x) => ({ fileReady: !x.fileReady, spec: { ...x.spec, bookletFile: !x.fileReady } }))}
                        className={cn(
                          'w-full flex items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors',
                          b.fileReady ? 'border-slate-900 bg-slate-50' : 'border-slate-200 bg-white hover:border-slate-300'
                        )}
                      >
                        <span aria-hidden="true" className={cn('relative w-9 h-5 rounded-full shrink-0 transition-colors',
                          b.fileReady ? 'bg-slate-900' : 'bg-slate-300')}>
                          <span className={cn('absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform',
                            b.fileReady && 'translate-x-4')} />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-slate-900">Fayl tayyor</span>
                          <span className="block text-xs text-slate-500">
                            {b.fileReady ? 'Içki blok PDF mijozning oldingi buyurtmalaridan tanlanadi' : 'Yangi fayl kompyuterdan yuklanadi'}
                          </span>
                        </span>
                      </button>
                      {/* "Fayl tayyor"dan keyin: tayyor fayl dizaynerga tushsinmi yoki to'g'ridan-to'g'ri bosmaga */}
                      <Reveal open={b.fileReady}>
                        {(() => {
                          const forced = designerRequiredReason(b)
                          const on = Boolean(forced) || b.toDesigner
                          return (
                            <button
                              type="button"
                              role="switch"
                              aria-checked={on}
                              disabled={Boolean(forced)}
                              onClick={() => updateBook(b.key, (x) => ({ toDesigner: !x.toDesigner }))}
                              className={cn(
                                'w-full flex items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors disabled:cursor-not-allowed',
                                on ? 'border-slate-900 bg-slate-50' : 'border-slate-200 bg-white hover:border-slate-300'
                              )}
                            >
                              <span aria-hidden="true" className={cn('relative w-9 h-5 rounded-full shrink-0 transition-colors',
                                on ? 'bg-slate-900' : 'bg-slate-300', forced && 'opacity-60')}>
                                <span className={cn('absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform', on && 'translate-x-4')} />
                              </span>
                              <span className="min-w-0">
                                <span className="block text-sm font-semibold text-slate-900">Dizaynerga yuboriş</span>
                                <span className="block text-xs text-slate-500">
                                  {forced
                                    ? forced
                                    : on
                                      ? 'Tayyor fayl dizaynerga tuşadi (tekşirib, özgartiriş uçun)'
                                      : b.archiveFile
                                        ? 'Dizaynersiz: tayyor fayl va muqova bilan töğridan-töğri Bosmaga ötadi'
                                        : 'Yoqilmasa — arxivdagi tayyor fayl va muqova bilan töğridan-töğri Bosmaga'}
                                </span>
                              </span>
                            </button>
                          )
                        })()}
                      </Reveal>
                      {b.fileReady ? (
                        <div>
                          <p className="text-sm font-medium text-slate-800 mb-1.5">
                            Içki blok (PDF) — mijoz arxividan <span className="text-red-600" aria-hidden="true">*</span>
                          </p>
                          {b.archiveFile ? (
                            <>
                            {/* Qaysi muqova bilan ketadi — tanlangan PDF olingan buyurtmaning muqovasi (2026-12-02).
                                Dizaynersiz bosmaga o'tsa aynan shu fayllar nusxalanadi; menejer adashib boshqa kitobni tanlamasin */}
                            {!isNoCover(b.spec) && (
                              <div className={cn('mb-2 flex items-center gap-3 rounded-lg border px-3 py-2',
                                b.archiveFile.coverFiles?.length ? 'border-slate-200 bg-white' : 'border-amber-200 bg-amber-50')}>
                                {b.archiveFile.coverPreviewId ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img src={`/api/files/${b.archiveFile.coverPreviewId}?inline=1`} alt={`${b.archiveFile.orderNumber} muqovasi`}
                                    className="h-20 w-auto max-w-[calc(160*var(--px))] rounded-md object-contain bg-slate-100 ring-1 ring-slate-200 shrink-0" />
                                ) : (
                                  <span className="h-20 w-14 rounded-md bg-slate-100 ring-1 ring-slate-200 shrink-0 flex items-center justify-center text-slate-400" aria-hidden="true">
                                    <ImageIcon className="w-5 h-5" />
                                  </span>
                                )}
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-slate-500">Muqova — {b.archiveFile.orderNumber} dan</p>
                                  {b.archiveFile.coverFiles?.length ? (
                                    b.archiveFile.coverFiles.slice(0, 3).map((n) => (
                                      <p key={n} className="text-sm font-medium text-slate-900 truncate" title={n}>{n}</p>
                                    ))
                                  ) : (
                                    <p className="text-sm text-amber-800">Bu buyurtmada muqova fayli yöq</p>
                                  )}
                                  {(b.archiveFile.coverFiles?.length || 0) > 3 && <p className="text-xs text-slate-500">yana {(b.archiveFile.coverFiles?.length || 0) - 3} ta</p>}
                                </div>
                              </div>
                            )}
                            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 h-10">
                              <FileText className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                              <button type="button" title="PDF ni köriş"
                                onClick={() => b.archiveFile && setArchiveView({ id: b.archiveFile.id, name: b.archiveFile.fileName })}
                                className="min-w-0 flex-1 text-left text-sm font-medium text-slate-900 truncate hover:underline underline-offset-2">
                                {b.archiveFile.fileName}
                                <span className="font-normal text-slate-500"> · {b.archiveFile.orderNumber}</span>
                              </button>
                              <span className="text-xs text-slate-500 shrink-0">{(b.archiveFile.sizeBytes / 1024 / 1024).toFixed(1)} MB</span>
                              <button type="button" onClick={() => setArchiveFor(b.key)} className="text-xs font-semibold text-blue-700 hover:underline px-1">
                                Almaştiriş
                              </button>
                              <button type="button" aria-label={`${b.archiveFile.fileName} — olib taşlaş`}
                                onClick={() => updateBook(b.key, (x) => ({ archiveFile: null, ...clearedFromFile(x) }))}
                                className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-white">
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                            {/* Qayta pechat: shu kitob oldin qanday bosilgani — menejer ko'rib, quyidagilarni shunga qarab to'ldiradi */}
                            {archivePrevItems(b.archiveFile.prev).length > 0 && (
                              <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                                <p className="text-xs font-semibold text-slate-500">{b.archiveFile.orderNumber} dagidek to'ldirildi — kerak bo'lsa quyida özgartiring</p>
                                <dl className="mt-1 grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1">
                                  {archivePrevItems(b.archiveFile.prev).map((x) => (
                                    <div key={x.label} className="min-w-0">
                                      <dt className="text-xs text-slate-500">{x.label}</dt>
                                      <dd className="text-sm font-medium text-slate-900 truncate" title={x.value}>{x.value}</dd>
                                    </div>
                                  ))}
                                </dl>
                              </div>
                            )}
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setArchiveFor(b.key)}
                              disabled={!clientId}
                              aria-describedby={e.pdf ? `${id('pdf')}-error` : undefined}
                              className={cn(
                                'w-full h-10 rounded-lg border border-dashed flex items-center justify-center gap-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                                e.pdf ? 'border-red-300 text-red-600' : 'border-slate-300 text-slate-700 hover:border-slate-400 hover:bg-slate-50'
                              )}
                            >
                              <BookOpen className="w-4 h-4" aria-hidden="true" /> Mijoz arxividan tanlaş
                            </button>
                          )}
                          {!e.pdf && (
                            <p className="mt-1 text-xs text-slate-500">
                              {clientId ? 'Mijozning oldingi buyurtmalaridagi fayllar. Qayta yuklanmaydi.' : 'Avval mavjud mijozni tanlang.'}
                            </p>
                          )}
                          <FieldError id={`${id('pdf')}-error`} msg={e.pdf} />
                        </div>
                      ) : (
                        <FilePick id={id('pdf')} label="Içki blok (PDF)" accept="application/pdf,.pdf" file={b.pdfFile}
                          onPick={(f) => onPdfPick(b.key, f)}
                          onClear={() => updateBook(b.key, (x) => ({ pdfFile: null, ...clearedFromFile(x) }))}
                          error={e.pdf}
                          hint={b.pdfFile ? 'Nomi va sahifalar soni fayldan avtomatik olinadi.' : 'Fayl bölmasa buyurtma "Dizayn TY" ustuniga — dizaynerga tuşadi.'} />
                      )}
                      <Field id={id('title')} label="Kitob nomi" required value={b.spec.title}
                        onChange={(v) => updateBook(b.key, (x) => ({ titleFromFile: false, spec: { ...x.spec, title: v } }))} error={e.title}
                        hint={b.titleFromFile ? 'Fayl nomidan olindi — kerak bölsa tuzating.' : undefined} />
                      <div className="grid grid-cols-[1fr_1fr_auto] gap-3">
                        <Field id={id('pages')} label={b.spec.format === 'A5' ? 'Peçat betlari' : 'Sahifalar'} required type="number" min={1} inputMode="numeric"
                          value={b.spec.pages ? String(b.spec.pages) : ''}
                          onChange={(v) => updateBook(b.key, (x) => ({ pagesGuessed: false, pagesStatus: 'idle', spec: { ...x.spec, pages: v ? Math.max(0, Math.floor(Number(v))) || null : null } }))}
                          error={e.pages}
                          hint={b.pagesStatus === 'detecting' ? 'Aniqlanmoqda…'
                            : b.pagesStatus === 'failed' ? 'Aniqlab bölmadi — qölda kiriting'
                            : b.pagesGuessed && b.pdfPages && b.pdfBooklet && !b.fileReady ? `Fayl nomida booklet — ${b.pdfPages} bet bölinmadi`
                            : b.pagesGuessed && b.pdfPages && b.spec.format === 'A5' && !b.fileReady ? `PDF: ${b.pdfPages} bet → booklet ÷2`
                            : b.pagesGuessed ? 'PDF dan aniqlandi'
                            : b.spec.format === 'A5' ? 'A5 — booklet: PDF betlarining yarmi'
                            : undefined} />
                        <Field id={id('copies')} label="Kitob soni" required type="number" min={1} inputMode="numeric"
                          value={b.copies} onChange={(v) => updateBook(b.key, { copies: v })} error={e.copies} />
                        {/* Karishok bet sonidan jadval bo'yicha avtomatik (dizayner texnik kartada tuzata oladi) */}
                        <div className="min-w-[calc(96*var(--px))]">
                          <p className="text-sm font-medium text-slate-800 mb-1.5">Karişok</p>
                          <p aria-live="polite"
                            className="h-10 px-3 rounded-lg border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900 flex items-center tabular-nums">
                            {spineFromSpec(b.spec) != null ? `${spineFromSpec(b.spec)} mm` : '—'}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            {b.spec.binding === 'prujina' ? 'prujina — kerak emas' : isBooklet(b.spec) && b.spec.pages ? `booklet: ${bookPages(b.spec)} bet` : 'avtomatik'}
                          </p>
                        </div>
                      </div>
                      {/* Narx — yangi buyurtmada ham, tahrirlashda ham (tahrirlashda saqlangan narx ko'rinadi, qayta hisoblash mumkin) */}
                      {(() => {
                        const auto = autoUnitPrice(b, bookRates)
                        const manual = b.unitPrice !== null
                        const free = Boolean(b.spec.freeSample)
                        // Bepul namunada ham maydonlarda asl narx ko'rinadi (xira) — o'chirilsa shu narx qaytadi
                        const unit = unitPriceOf(free ? { ...b, spec: { ...b.spec, freeSample: false } } : b, bookRates)
                        const rate = bookRates[b.spec.format || '']
                        return (
                          <div className="space-y-2.5">
                          <div className={cn('grid grid-cols-2 gap-3 transition-opacity', free && 'opacity-40 pointer-events-none select-none')} aria-disabled={free || undefined}>
                            <div>
                              <div className="flex items-center justify-between gap-2 mb-1.5">
                                <label htmlFor={id('unitPrice')} className="block text-sm font-medium text-slate-800">1 kitob narxi</label>
                                {manual && auto != null && Number(b.unitPrice) !== auto && (
                                  <button type="button" onClick={() => updateBook(b.key, { unitPrice: null })}
                                    title={`Avto narx: ${fmtSum(auto)} söm`}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 hover:underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-blue-300 rounded">
                                    <RotateCcw className="w-3 h-3" aria-hidden="true" /> Qayta hisoblaş
                                  </button>
                                )}
                              </div>
                              <div className="relative">
                                <MoneyInput
                                  id={id('unitPrice')}
                                  value={manual ? b.unitPrice! : auto != null ? String(auto) : ''}
                                  // Yozayotganda bo'sh ham bo'la oladi (Delete/Backspace bilan to'liq o'chiriladi)
                                  onChange={(digits) => updateBook(b.key, { unitPrice: digits })}
                                  // Maydondan chiqqanda: bo'sh qolgan yoki avto bilan bir xil bo'lsa — yana avto narx
                                  onBlur={() => updateBook(b.key, (x) => (
                                    x.unitPrice !== null && (x.unitPrice === '' || Number(x.unitPrice) === autoUnitPrice(x, bookRates))
                                      ? { unitPrice: null } : {}
                                  ))}
                                  describedBy={`${id('unitPrice')}-hint`}
                                  className="w-full h-10 pl-3 pr-12 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 tabular-nums placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none"
                                />
                                <span aria-hidden="true" className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 pointer-events-none">söm</span>
                              </div>
                              <p id={`${id('unitPrice')}-hint`} className="mt-1 text-xs text-slate-500">
                                {manual ? (
                                  auto == null ? (
                                    b.unitPrice === '' ? 'Narxni kiriting' : 'Qölda kiritildi'
                                  ) : b.unitPrice === '' ? (
                                    <>Narxni kiriting · böş qolsa avto: {fmtSum(auto)}</>
                                  ) : unit < auto ? (
                                    // Hisoblangan narxga nisbatan menejer bergan chegirma
                                    <>Avto: {fmtSum(auto)} · <b className="font-semibold text-emerald-700">skidka {fmtPct((auto - unit) / auto)}</b></>
                                  ) : unit > auto ? (
                                    <>Avto: {fmtSum(auto)} · <b className="font-semibold text-amber-700">ustama +{fmtPct((unit - auto) / auto)}</b></>
                                  ) : (
                                    <>Avto narx bilan bir xil</>
                                  )
                                ) : auto != null && rate ? (
                                  <>Avto ({PRICE_TARIFF_LABEL}): {bookPages(b.spec)} × {fmtSum(rate.price_per_page)} + {fmtSum(rate.binding_fee)}</>
                                ) : (
                                  'Sahifa va format kiritilgaç avto hisoblanadi'
                                )}
                              </p>
                            </div>
                            <div>
                              <div className="flex items-center justify-between gap-2 mb-1.5">
                                <p className="text-sm font-medium text-slate-800">Jami narx</p>
                              </div>
                              <p aria-live="polite"
                                className="h-10 px-3 rounded-lg border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900 flex items-center tabular-nums">
                                {free ? 'Bepul' : unit > 0 ? `${fmtSum(unit * copiesOf(b))} söm` : '—'}
                              </p>
                              <p className="mt-1 text-xs text-slate-500">{copiesOf(b)} nusxa × {fmtSum(unit)}</p>
                            </div>
                          </div>
                          {/* Bepul namuna — yoqilsa kitob tekin (narx 0 söm). O'chirilsa — oldingi narx qaytadi.
                              Oldin alohida 64 px blok edi — endi narx ostida bitta ixcham qator (HOLAT.md 6.1, Y3) */}
                          <label className={cn('flex items-center gap-2 w-fit rounded-md px-1 -ml-1 cursor-pointer text-sm transition-colors',
                            free ? 'text-emerald-800' : 'text-slate-600 hover:text-slate-900')}>
                            <span className="relative inline-flex shrink-0">
                              <input type="checkbox" role="switch" checked={free} aria-checked={free}
                                onChange={(e) => setSpec(b.key, 'freeSample', e.target.checked)}
                                className="peer sr-only" />
                              <span aria-hidden="true" className={cn('w-8 h-[calc(18*var(--px))] rounded-full transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-blue-300', free ? 'bg-emerald-500' : 'bg-slate-300')} />
                              <span aria-hidden="true" className={cn('absolute top-0.5 left-0.5 w-3.5 h-3.5 rounded-full bg-white shadow transition-transform', free && 'translate-x-3.5')} />
                            </span>
                            <span className="font-medium">Bepul namuna</span>
                            <span className="text-xs text-slate-500">{free ? `— kitob tekin: ${copiesOf(b)} nusxa, 0 söm` : '(narx 0 söm)'}</span>
                          </label>
                          </div>
                        )
                      })()}
                    </Group>
                    </div>

                    {/* ② Kitob shakli va ichki blok: format, yig'ilishi, kitob turi, printer, qog'oz */}
                    <div className="space-y-2.5 border-t border-slate-100 pt-2.5 lg:col-start-1 lg:row-start-2 2xl:col-start-2 2xl:row-start-1 2xl:border-t-0 2xl:pt-0 2xl:border-l 2xl:pl-8">
                    <Group title="Içki blok">
                      <Choice name={id('format')} label="Kitob formati" options={FORMATS} value={b.spec.format} onChange={(v) => setSpec(b.key, 'format', v)} error={e.format} />
                      <Choice name={id('readingSide')} label="Yiğilişi" options={READING_SIDES} value={b.spec.readingSide} onChange={(v) => setSpec(b.key, 'readingSide', v)} error={e.readingSide} />
                      <BookTypeChoice name={id('bookType')} value={b.spec.bookType} onChange={(v) => setSpec(b.key, 'bookType', v)} error={e.bookType} />
                      <Choice name={id('printer')} label="Printer" options={PRINTERS} value={b.spec.printer} onChange={(v) => setSpec(b.key, 'printer', v)} error={e.printer} />
                      <Choice name={id('paper')} label="Qoğoz formati va grami" options={PAPERS} value={b.spec.paper} onChange={(v) => setSpec(b.key, 'paper', v)} error={e.paper} />
                    </Group>
                    {/* Yig'ish — o'rta ustunda (oldin muqova ostida edi): "Dizayn kerak" tanlanganda muqova ustuni
                        texnik buyruq va logo bilan uzayadi — ustunlar teng bo'lib, forma bir ekranda qoladi (HOLAT.md 6.1 Y2) */}
                    {!isNoCover(b.spec) && <Group title="Yiğiş">
                      {/* Qattiq muqova: ichki qism tashqi sehda yig'iladi — usuli texnik kartaga yoziladi */}
                      <Reveal open={isHardCover(b.spec)}>
                        {/* Qattiq muqovada ichki qism har doim Nitko şveyka — faqat daftar tanlanadi */}
                        <Choice name={id('hardSignature')} label="Nitko şveyka — daftar (sahifa)" options={SIGNATURES} value={b.spec.signature} onChange={(v) => setSpec(b.key, 'signature', v)} error={e.signature} />
                        <p className="mt-1 text-xs text-slate-500">Qattiq muqova tashqi sehda Nitko şveyka bilan yiğiladi, qaytgaç bizda qadoqlanadi.</p>
                      </Reveal>
                      <Reveal open={!isHardCover(b.spec)}>
                      <div>
                        <Choice name={id('binding')} label="Termokley / Prujina" options={BINDINGS} value={b.spec.binding} onChange={(v) => setSpec(b.key, 'binding', v)} error={e.binding} />
                        <Reveal open={usesTermokley(b.spec)}>
                          <Choice name={id('stitching')} label="Tikilişi" options={STITCHINGS} value={b.spec.stitching} onChange={(v) => setSpec(b.key, 'stitching', v)} error={e.stitching} />
                          <Reveal open={b.spec.stitching === 'nitko'}>
                            <Choice name={id('signature')} label="Daftar (sahifa)" options={SIGNATURES} value={b.spec.signature} onChange={(v) => setSpec(b.key, 'signature', v)} error={e.signature} />
                          </Reveal>
                          <Reveal open={b.spec.stitching === 'stepler'}>
                            <Choice name={id('stapleSide')} label="Daftar (tikiş joyi)" options={STAPLE_SIDES} value={b.spec.stapleSide} onChange={(v) => setSpec(b.key, 'stapleSide', v)} error={e.stapleSide} />
                          </Reveal>
                        </Reveal>
                      </div>
                      </Reveal>
                    </Group>}
                    </div>

                    {/* ③ Muqova va yig'ish — o'rta ekranda o'ng ustun (ikki qator bo'yi), keng ekranda uchinchi ustun */}
                    <div className="space-y-2.5 border-t border-slate-100 pt-2.5 lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:border-t-0 lg:pt-0 lg:border-l lg:pl-8 2xl:col-start-3 2xl:row-span-1">
                    <Group title="Muqova">
                      {/* Muqova turi: qattiq — tashqi sehda yig'iladi (bizda bosma, laminatsiya va qadoqlash) */}
                      <Choice name={id('coverType')} label="Muqova turi" options={COVER_TYPES} value={b.spec.coverType || 'soft'}
                        onChange={(v) => updateBook(b.key, (x) => ({
                          spec: { ...x.spec, coverType: v, lamination: v !== 'hard' && x.spec.lamination === 'none' ? '' : x.spec.lamination },
                        }))} />
                      {isNoCover(b.spec) && (
                        <p className="text-xs text-slate-500">Faqat içki blok çiqadi: muqova bosmasi, laminatsiya va yiğiş yöq.</p>
                      )}
                      <Reveal open={!isNoCover(b.spec)}>
                      <div className="space-y-2.5">
                      <div>
                        <Choice name={id('coverSource')} label="Muqova fayli" options={COVER_SOURCES} value={b.spec.coverSource} onChange={(v) => setSpec(b.key, 'coverSource', v)} error={e.coverSource} />
                        <Reveal open={b.spec.coverSource === 'design'}>
                          <BriefField
                            id={id('brief')}
                            value={b.spec.coverBrief || ''}
                            onChange={(v) => setSpec(b.key, 'coverBrief', v)}
                            media={b.briefMedia}
                            // spec.coverBriefMedia — audio/video bor bo'lsa matn majburiy emas
                            onAddMedia={(fs) => updateBook(b.key, (x) => ({ briefMedia: [...x.briefMedia, ...fs], spec: { ...x.spec, coverBriefMedia: true } }))}
                            onRemoveMedia={(idx) => updateBook(b.key, (x) => {
                              const left = x.briefMedia.filter((_, j) => j !== idx)
                              return { briefMedia: left, spec: { ...x.spec, coverBriefMedia: left.length > 0 } }
                            })}
                            error={e.coverBrief}
                          />
                          {editing && <ExistingFilesBox title="Texnik buyruqqa biriktirilgan audio/video" files={groupExistingFiles(editing.files).briefMedia} />}
                          {editing && <ExistingFilesBox title="Biriktirilgan logo va qöşimça fayllar" files={groupExistingFiles(editing.files).designExtra} />}
                          <MultiFilePick id={id('designFiles')} label="Logo va qöşimça fayllar"
                            accept="image/*,application/pdf,.pdf,.ai,.psd,.cdr,.eps,.svg,.zip"
                            files={b.designFiles}
                            onAdd={(fs) => updateBook(b.key, (x) => ({ designFiles: [...x.designFiles, ...fs] }))}
                            onRemove={(idx) => updateBook(b.key, (x) => ({ designFiles: x.designFiles.filter((_, j) => j !== idx) }))}
                            hint="Logo, rasm, namuna muqova — bölsa yuklang." />
                        </Reveal>
                      </div>
                      {editing && <ExistingFilesBox title="Dizayner yuklagan muqova" files={groupExistingFiles(editing.files).cover} />}
                      <Choice name={id('coverPaper')} label="Muqova turi va formati" options={COVER_PAPERS} value={b.spec.coverPaper} onChange={(v) => setSpec(b.key, 'coverPaper', v)} error={e.coverPaper} />
                      <div>
                        <Choice name={id('lamination')} label="Muqova laminatsiyasi"
                          // "Yo'q" — faqat qattiq muqovada (yumshoq muqova doim laminatsiyadan o'tadi)
                          options={isHardCover(b.spec) ? LAMINATIONS : LAMINATIONS.filter((o) => o.value !== 'none')}
                          value={b.spec.lamination} onChange={(v) => setSpec(b.key, 'lamination', v)} error={e.lamination} />
                        {isHardCover(b.spec) && b.spec.format === 'A4' && b.spec.lamination && b.spec.lamination !== 'none' && (
                          <p className="mt-1 text-xs text-slate-500">A4 qattiq muqovaning laminatsiyasi bizda emas — tashqi sehda qilinadi.</p>
                        )}
                      </div>
                      </div>
                      </Reveal>
                    </Group>
                    {/* Bosmadan keyingi jarayonlar — muqova ostida (termokley/prujina o'rta ustunda): ustunlar teng, forma bir ekranda */}
                    <Group title="Bosmadan keyingi jarayonlar (avtomatik)">
                      <div>
                        <p className="sr-only">Bosmadan keyingi jarayonlar</p>
                        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Bosmadan keyingi jarayonlar">
                          {POSTPRESS_OPS.map((op) => {
                            const on = ops.includes(op)
                            return (
                              <button key={op} type="button" aria-pressed={on}
                                onClick={() => updateBook(b.key, { postpress: on ? ops.filter((x) => x !== op) : [...ops, op] })}
                                className={cn('min-h-[calc(32*var(--px))] px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1',
                                  on ? 'border-slate-300 bg-slate-100 text-slate-800' : 'border-slate-200 bg-white text-slate-400 line-through')}>
                                {on && <Check className="w-3 h-3" aria-hidden="true" />}{POSTPRESS_LABELS[op]}
                              </button>
                            )
                          })}
                          {b.postpress && (
                            <button type="button" onClick={() => updateBook(b.key, { postpress: null })} className="text-xs text-blue-700 hover:underline px-1">
                              Avtomatik
                            </button>
                          )}
                        </div>

                      </div>
                    </Group>

                    </div>
                    </div>

                  </div>
                </div>
              </div>
            </section>
          )
        })}

      </div>

      {submitError && (
        <div role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{submitError}</div>
      )}
      {uploadStatus && <p role="status" aria-live="polite" className="mt-2 text-sm text-slate-600 break-all">{uploadStatus}</p>}

      {/* Yuborish */}
      <div className="glass-bar sticky bottom-3 z-20 mt-3 pl-4 pr-2 py-2 rounded-2xl flex items-center justify-between gap-3">
        {missing.length > 0 ? (
          <p role="alert" className="min-w-0 text-sm font-medium text-red-700">
            Töldirilmagan: {missing.join(', ')}
          </p>
        ) : (
        <p className="text-sm text-slate-500 tabular-nums">
          {editing ? `${editing.orderNumber} · ${isItemForm ? `${uvQtyNum} dona` : `${totalCopies} nusxa`}` : isItemForm ? `${isUvForm ? 'UV pechat' : uvName.trim() || 'Buyurtma'} · ${uvQtyNum} dona${Number(uvPrice) > 0 ? ` · ${fmtSum(Number(uvPrice))} söm` : ''}` : `${books.length} ta kitob · ${totalCopies} nusxa${totalPrice > 0 ? ` · ${fmtSum(totalPrice)} söm` : ''}`}
          {created ? ` · ${created.map((o) => o.orderNumber).join(', ')} yaratildi` : ''}
        </p>
        )}
        <div className="flex items-center gap-2">
          {/* Yana kitob — oldin kitoblar ostida alohida katta tugma edi (HOLAT.md 6.1 Y2) */}
          {!editing && !isItemForm && (
            <button type="button" onClick={() => addBook()}
              className="shrink-0 h-10 px-3 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5 transition-colors">
              <Plus className="w-4 h-4" aria-hidden="true" /> Kitob qöşiş
            </button>
          )}
          {editing && (
            <Link href={`/dashboard?highlight=${editing.orderId}`}
              className="h-10 px-4 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100 transition-colors inline-flex items-center">
              Bekor qiliş
            </Link>
          )}
          <button type="button" onClick={submit} disabled={submitting}
            className="shrink-0 h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-60">
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : editing ? <Check className="w-4 h-4" aria-hidden="true" /> : created ? <Upload className="w-4 h-4" aria-hidden="true" /> : <Send className="w-4 h-4" aria-hidden="true" />}
            {submitting
              ? (editing ? 'Saqlanmoqda…' : created ? 'Fayllar yuklanmoqda…' : 'Yaratilmoqda…')
              : editing
                ? 'Saqlaş'
                : created
                  ? 'Fayllarni qayta yuklaş'
                  : !isItemForm && books.length > 1 ? `${books.length} ta buyurtma yaratiş` : 'Buyurtma yaratiş'}
          </button>
        </div>
      </div>
      {created && !submitting && (
        <p className="mt-1 text-sm text-right">
          <Link href={`/dashboard?highlight=${created[0]?.orderId}`} className="font-medium text-blue-700 hover:underline">Taxtaga ötiş</Link>
        </p>
      )}

      {archiveView && (
        <PdfViewer src={fileDownloadUrl(archiveView.id, true)} title={archiveView.name}
          downloadUrl={fileDownloadUrl(archiveView.id)} onClose={closeArchiveView} />
      )}
      {archiveFor && clientId && (
        <ArchiveDialog
          clientId={clientId}
          clientLabel={selectedClient ? formatClientOptionLabel(selectedClient) : ''}
          onPick={(f) => onArchivePick(archiveFor, f)}
          onClose={closeArchive}
        />
      )}
    </div>
  )
}
