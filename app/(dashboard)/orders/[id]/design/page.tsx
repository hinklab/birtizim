'use client'

// Dizayner kartasi — "Dizayn TY" ustunidagi kartaga kirilganda ochiladi.
// Dizaynerga muqova uchun kerak bo'ladigan hamma narsa bir joyda: o'lchamlar (yoyilma sxemasi bilan),
// texnik buyruq (matn + audio/video), mijoz fayllari. Dizayner FAQAT muqova faylini yuklay oladi —
// kitob ma'lumotlari bu yerda o'zgarmaydi.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { matchesAccept } from '@/lib/hooks/useFileDrop'
import Link from 'next/link'
import { useRouter, useParams } from 'next/navigation'
import { alertDialog } from '@/components/ui/app-dialog'
import { forgetStageMove, rememberStageMove } from '@/components/orders/initial-board-context'
import { useDashboardUser } from '@/components/layout/dashboard-shell'
import { claimForDesign } from '@/lib/orders/designerClaim'
import { EditAlertBanner } from '@/components/orders/EditAlertBanner'
import {
  AlertTriangle, ArrowLeft, Book, BookOpen, CalendarClock, CheckCircle2, Download, Eye, FileText,
  Loader2, Lock, MessageSquareText, Palette, Printer, Trash2, UploadCloud,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'
import { formatClientLabel } from '@/lib/orders/displayNumber'
import { STAGE_LABELS } from '@/lib/orders/workflow'
import { issueNoteText } from '@/lib/orders/boardQuery'
import { bookPages, isBooklet, isHardCover, isNoCover, optionLabel, parseSpec, spineFromSpec, usesTermokley, type BookSpec } from '@/lib/orders/bookSpec'
import { COVER_IMAGE_RE, EXTERNAL_COVER_NOTE } from '@/lib/orders/externalCover'
import { fileDownloadUrl, listR2OrderFiles, uploadOrderFile, type R2OrderFile, type UploadKind } from '@/lib/storage/uploadClient'
import { FileDropArea } from '@/components/ui/file-drop-area'
import { DesignChat } from '@/components/design/DesignChat'
import { ChatDock } from '@/components/design/ChatDock'
import { usePersistentState } from '@/lib/hooks/usePersistentState'
import { FileLinkChip } from '@/components/media/FileLinkChip'
import { isPdfFile, usePdfViewer } from '@/components/media/usePdfViewer'

type ItemRow = { id: string; name: string; quantity: number | null; spec: unknown }
type OrderRow = {
  id: string
  order_number: string
  stage: string | null
  created_at: string
  deadline: string | null
  hashtags: string[] | null
  client: any
  order_items: ItemRow[] | null
  has_issue?: boolean | null
  issue_topic?: string | null
  issue_log?: { comment: string | null; created_at: string }[] | null
}

/** Kitob o'lchami (mm, tik holatda: eni × bo'yi) */
const FORMAT_MM: Record<string, [number, number]> = { A4: [210, 297], B5: [176, 250], A5: [148, 210] }
const COVER_ACCEPT = '.cdr,.pdf,.ai,.psd,.eps,.tif,.tiff,.png,.jpg,.jpeg'
const isCorel = (name: string) => /\.cdr$/i.test(name)
// Muqova sifatida rasm — muqova boshqa joyda chiqadi, .cdr shart emas (lib/orders/externalCover.ts)
const isCoverImage = (f: { kind: string; name: string }) => f.kind === 'cover' && COVER_IMAGE_RE.test(f.name)

/** Kitob bosmaga tayyormi: muqova Corel'da yuklanganmi, ichki PDF dizayner tomonidan almashtirilganmi */
function bookReadiness(files: R2OrderFile[], itemId: string, total: number, orderCreatedAt: string | null) {
  const mine = files.filter((f) => !f.orderItemId || f.orderItemId === itemId || total === 1)
  const hasCorel = mine.some((f) => (['cover', 'approval', 'design'].includes(f.kind) && isCorel(f.name)) || isCoverImage(f))
  const pdfs = mine.filter((f) => f.kind === 'pdf')
  // Mijoz PDF'i buyurtma yaratilganda yuklanadi; dizaynerniki — keyinroq (yoki eski fayl yonida ikkinchisi)
  // created_at bazada vaqt zonasisiz (UTC) saqlanadi — zonasiz bo'lsa UTC deb o'qiladi (aks holda +5 soat siljiydi)
  const created = orderCreatedAt ? new Date(/([zZ]|[+-]\d\d:?\d\d)$/.test(orderCreatedAt) ? orderCreatedAt : orderCreatedAt + 'Z').getTime() : 0
  const pdfReplaced = pdfs.length > 1 || pdfs.some((f) => f.uploadedAt && new Date(f.uploadedAt).getTime() > created + 10 * 60_000)
  return { hasCorel, hasPdf: pdfs.length > 0, pdfReplaced }
}

function fmtDate(iso: string | null | undefined) {
  if (!iso) return '—'
  const d = new Date(iso)
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`
}
function fmtSize(b: number | null | undefined) {
  if (!b) return ''
  return b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`
}

/* ── Muqova yoyilmasi: orqa | karishok | old (arabcha kitobda teskari) ─────────────────────── */
function CoverSpread({ spec, spine, previewUrl, previewAlt }: { spec: BookSpec; spine: number | null; previewUrl?: string; previewAlt?: string }) {
  // Yuklangan muqova rasmining haqiqiy nisbati — yoyilma o'lchamiga mosligini tekshirish uchun
  const [imgRatio, setImgRatio] = useState<number | null>(null)
  useEffect(() => setImgRatio(null), [previewUrl])
  const base = FORMAT_MM[spec.format]
  if (!base) return <p className="text-sm text-slate-500">Kitob formati tanlanmagan — ölçam hisoblanmadi.</p>
  const [w, h] = spec.bookType === 'albomniy' ? [base[1], base[0]] : base
  const prujina = spec.binding === 'prujina'
  const s = prujina ? 0 : spine || 0
  const total = Math.round((w * 2 + s) * 10) / 10
  const boxW = prujina ? w * 2 + 8 : total
  const rtl = spec.readingSide === 'chap'
  const panels = [
    { key: 'back', label: 'Orqa muqova', mm: w },
    { key: 'spine', label: 'Karişok', mm: s },
    { key: 'front', label: 'Old muqova', mm: w },
  ]
  const ordered = rtl ? [...panels].reverse() : panels
  const img = Boolean(previewUrl)
  // 5% dan ko'p farq — dizayner artboard o'lchamini tekshirsin (vylet va kichik rasm aniqligi uchun zaxira bor)
  const mismatch = img && imgRatio !== null && Math.abs(imgRatio / (boxW / h) - 1) > 0.05

  return (
    <figure className="space-y-3">
      <div
        className="relative flex rounded-lg overflow-hidden border-2 border-slate-800 bg-white"
        // Balandligi ~340 px dan oshmasin (sahifa uzunlashib ketmasin); eni nisbat bo'yicha
        style={{ aspectRatio: `${boxW} / ${h}`, width: `min(100%, ${Math.round((340 * boxW) / h)}px)` }}
        role="img"
        aria-label={`${img ? 'Yuklangan muqova, ölçamlar bilan. ' : ''}${prujina
          ? `Prujina: old va orqa muqova alohida, har biri ${w}×${h} mm`
          : `Muqova yoyilmasi ${total}×${h} mm: ${ordered.map((p) => `${p.label} ${p.mm} mm`).join(', ')}`}`}
      >
        {img && (
          // Rasm yoyilmaga to'liq cho'ziladi: o'lchami to'g'ri bo'lsa chiziqlar dizayndagi karishokka tushadi
          // eslint-disable-next-line @next/next/no-img-element
          <img src={previewUrl} alt={previewAlt || ''} className="absolute inset-0 w-full h-full object-fill"
            onLoad={(e) => { const t = e.currentTarget; if (t.naturalHeight) setImgRatio(t.naturalWidth / t.naturalHeight) }} />
        )}
        {ordered.map((p) => {
          if (p.key === 'spine') {
            if (prujina) return <div key="gap" className={cn('relative border-x-2 border-dashed', img ? 'border-white/80 bg-black/20' : 'bg-slate-100 border-slate-300')} style={{ flexGrow: 8, flexBasis: 0 }} />
            if (!s) return <div key="spine" className="relative w-0.5 bg-rose-400" />
            return (
              <div key="spine" className={cn('relative border-x-2 flex items-center justify-center',
                img ? 'border-amber-400 border-dashed bg-amber-300/15' : 'bg-amber-100 border-amber-500')}
                style={{ flexGrow: s, flexBasis: 0, minWidth: 18 }}>
                <span className={cn('text-2xs font-bold whitespace-nowrap [writing-mode:vertical-rl] rotate-180',
                  img ? 'px-0.5 py-1 rounded bg-black/60 text-amber-200' : 'text-amber-800')}>{s} mm</span>
              </div>
            )
          }
          const front = p.key === 'front'
          if (img) {
            return (
              <div key={p.key} className="relative flex items-start justify-center pt-2 px-2" style={{ flexGrow: p.mm, flexBasis: 0 }}>
                <span className="inline-flex items-center gap-1.5 rounded-md bg-black/60 backdrop-blur-sm px-2 py-1 text-2xs font-semibold text-white whitespace-nowrap">
                  {p.label} <span className="hidden xl:inline font-normal text-white/75 tabular-nums">{w}×{h}</span>
                </span>
              </div>
            )
          }
          return (
            <div key={p.key} className={cn('relative flex flex-col items-center justify-center gap-1 text-center px-2', front ? 'bg-violet-50' : 'bg-slate-50')} style={{ flexGrow: p.mm, flexBasis: 0 }}>
              <span className={cn('text-xs sm:text-sm font-semibold', front ? 'text-violet-800' : 'text-slate-600')}>{p.label}</span>
              <span className="text-2xs sm:text-xs text-slate-500 tabular-nums">{w} × {h} mm</span>
            </div>
          )
        })}
      </div>
      {mismatch && (
        <p className="flex items-center gap-1.5 text-sm text-amber-800">
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          Yuklangan muqova nisbati yoyilmaga mos emas — artboard ölçamini tekşiring ({boxW} × {h} mm).
        </p>
      )}
      <figcaption className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
        {prujina ? (
          <span className="font-semibold text-slate-900">Prujina — old va orqa muqova alohida varaq, karişoksiz</span>
        ) : (
          <>
            <span className="font-semibold text-slate-900 tabular-nums">Yoyilma: {total} × {h} mm</span>
            <span className="text-slate-500 tabular-nums">= {w} + {s || '?'} + {w}</span>
          </>
        )}
        {rtl && <span className="text-amber-700 font-medium">Arabça: old muqova çap tomonda</span>}
      </figcaption>
      {!prujina && !spine && (
        <p className="flex items-center gap-1.5 text-sm text-rose-700">
          <AlertTriangle className="w-4 h-4" aria-hidden="true" /> Karişok nomaʼlum — sahifalar soni kiritilmagan.
        </p>
      )}
      <p className="text-xs text-slate-500">Ölçamlar — tayyor kitob (obrez) böyiça, vyletsiz.</p>
    </figure>
  )
}

function Fact({ label, value, strong }: { label: string; value: React.ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2 border-b border-slate-100 last:border-b-0">
      <dt className="text-sm text-slate-500">{label}</dt>
      <dd className={cn('text-sm text-right', strong ? 'font-bold text-slate-900' : 'font-medium text-slate-800')}>{value}</dd>
    </div>
  )
}

/* ── Yuklash holati (muqova va PDF uchun umumiy) ─────────────────────────────────────────── */
type UploadRow = { name: string; pct: number; error?: string }
function useUploader(orderId: string, orderItemId: string, kind: UploadKind, onDone: () => void) {
  const [uploads, setUploads] = useState<UploadRow[]>([])
  const busy = uploads.some((u) => u.pct < 100 && !u.error)
  /** Yuklangan fayllar id lari (xato bo'lganlari — null) */
  async function upload(list: File[]): Promise<(string | null)[]> {
    if (!list.length) return []
    setUploads(list.map((f) => ({ name: f.name, pct: 0 })))
    const ids = await Promise.all(list.map(async (file, i) => {
      try {
        const id = await uploadOrderFile(file, {
          orderId, orderItemId, kind,
          onProgress: (l, t) => setUploads((u) => u.map((x, j) => (j === i ? { ...x, pct: Math.min(99, Math.round((l / t) * 100)) } : x))),
        })
        setUploads((u) => u.map((x, j) => (j === i ? { ...x, pct: 100 } : x)))
        return id
      } catch (e: any) {
        setUploads((u) => u.map((x, j) => (j === i ? { ...x, error: e?.message || 'Yuklanmadi' } : x)))
        return null
      }
    }))
    onDone()
    setTimeout(() => setUploads((u) => u.filter((x) => x.error)), 2500)
    return ids
  }
  return { uploads, busy, upload }
}

function UploadProgress({ rows }: { rows: UploadRow[] }) {
  if (!rows.length) return null
  return (
    <ul className="space-y-2" aria-live="polite">
      {rows.map((u) => (
        <li key={u.name} className="text-xs">
          <div className="flex justify-between gap-2">
            <span className="truncate text-slate-700">{u.name}</span>
            <span className={u.error ? 'text-rose-600' : 'text-slate-500 tabular-nums'}>{u.error || (u.pct === 100 ? 'Tayyor' : `${u.pct}%`)}</span>
          </div>
          {!u.error && <div className="h-1.5 mt-1 rounded-full bg-slate-200 overflow-hidden"><div className="h-full bg-violet-600 transition-[width]" style={{ width: `${u.pct}%` }} /></div>}
        </li>
      ))}
    </ul>
  )
}

function FileRow({ f, tag, tagTone, note, onMenu, onDelete, onView }: {
  f: R2OrderFile; tag: string; tagTone: 'green' | 'slate' | 'blue'; note?: string
  /** PDF — sayt ichidagi ko'ruvchida ochish (qatorning o'zi bosilsa — yuklab olinadi) */
  onView?: (f: R2OrderFile) => void
  /** O'ng tugma (yoki klaviaturada Shift+F10 / Menu) — amallar menyusi */
  onMenu?: (f: R2OrderFile, x: number, y: number) => void
  /** Ko'rinadigan o'chirish tugmasi (dizayner, admin, menejer) — bosilganda tasdiq so'raladi */
  onDelete?: (f: R2OrderFile, x: number, y: number) => void
}) {
  return (
    <div className="flex items-stretch gap-1.5">
    {/* Yuklab olish (brauzerda ochilmaydi): server faylni "attachment" sifatida beradi */}
    <a href={fileDownloadUrl(f.id)} download={f.name}
      onContextMenu={onMenu ? (e) => { e.preventDefault(); onMenu(f, e.clientX, e.clientY) } : undefined}
      onKeyDown={onMenu ? (e) => {
        if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
          e.preventDefault()
          const r = e.currentTarget.getBoundingClientRect()
          onMenu(f, r.right - 16, r.top + r.height / 2)
        }
      } : undefined}
      className="min-w-0 flex-1 flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2 hover:border-slate-300"
      aria-label={`${f.name} — yuklab oliş${onMenu ? ' (öng tugma — amallar)' : ''}`}>
      <span className={cn('shrink-0 rounded px-1.5 py-0.5 text-2xs font-bold uppercase',
        tagTone === 'green' ? 'bg-emerald-100 text-emerald-800' : tagTone === 'blue' ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-600')}>
        {tag}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-slate-800 truncate">{f.name}</span>
        <span className="block text-2xs text-slate-500">{fmtDate(f.uploadedAt)}{f.sizeBytes ? ` · ${fmtSize(f.sizeBytes)}` : ''}{note ? ` · ${note}` : ''}</span>
      </span>
      <Download className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
    </a>
    {onView && isPdfFile(f.name, f.contentType) && (
      <button
        type="button"
        onClick={() => onView(f)}
        aria-label={`${f.name} — köriş`}
        title="Köriş"
        className="shrink-0 w-10 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-slate-900 hover:border-slate-300 focus-visible:text-slate-900 focus-visible:ring-2 focus-visible:ring-slate-200 outline-none grid place-items-center transition-colors"
      >
        <Eye className="w-4 h-4" aria-hidden="true" />
      </button>
    )}
    {onDelete && (
      <button
        type="button"
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onDelete(f, r.right - 240, r.bottom + 6) }}
        aria-label={`${f.name} — öçiriş`}
        title="Öçiriş"
        className="shrink-0 w-10 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 focus-visible:text-rose-600 focus-visible:ring-2 focus-visible:ring-rose-200 outline-none grid place-items-center transition-colors"
      >
        <Trash2 className="w-4 h-4" aria-hidden="true" />
      </button>
    )}
    </div>
  )
}

/**
 * Fayl yuklash maydoni — muqova va PDF uchun bir xil dizayn. Orqa fonda 35° qiyshaytirilgan katta ikonka
 * (muqova — kitob, PDF — fayl) va har biri o'z rangida: ko'z qaysi maydon nima uchunligini tez o'rganadi.
 */
const ZONE_TONES = {
  violet: {
    idle: 'border-violet-300 bg-violet-50/40 hover:border-violet-500 hover:bg-violet-50',
    active: 'border-violet-500 bg-violet-100/70 ring-2 ring-violet-200',
    icon: 'text-violet-600', badge: 'bg-violet-100', mark: 'text-violet-300',
  },
  blue: {
    idle: 'border-sky-300 bg-sky-50/40 hover:border-sky-500 hover:bg-sky-50',
    active: 'border-sky-500 bg-sky-100/70 ring-2 ring-sky-200',
    icon: 'text-sky-600', badge: 'bg-sky-100', mark: 'text-sky-300',
  },
} as const

function UploadZone({ tone, watermark: Mark, title, hint, accept, dialogFilter = true, multiple, busy, onFiles }: {
  tone: keyof typeof ZONE_TONES
  watermark: typeof Book
  title: string
  hint: string
  accept: string
  /**
   * false — Windows fayl oynasida filtr qo'yilmaydi ("Barcha fayllar"). Ko'p kengaytmali filtr bilan oyna
   * .cdr ko'p papkalarda "Working on it..." da qotib qoladi; tur sayt ichida (accept bo'yicha) tekshiriladi.
   */
  dialogFilter?: boolean
  multiple?: boolean
  busy: boolean
  onFiles: (files: File[]) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [rejected, setRejected] = useState('')
  const t = ZONE_TONES[tone]
  // Oynadan tanlangan fayllar ham sudrab tashlangandagidek tekshiriladi
  const pick = (files: File[]) => {
    const ok = files.filter((f) => matchesAccept(f, accept))
    const bad = files.filter((f) => !matchesAccept(f, accept))
    setRejected(bad.length ? `Bu turdagi fayl qabul qilinmaydi: ${bad.map((f) => f.name).join(', ')}` : '')
    if (ok.length) onFiles(ok)
  }
  return (
    <FileDropArea
      onFiles={onFiles}
      accept={accept}
      multiple={Boolean(multiple)}
      disabled={busy}
      onClick={() => !busy && inputRef.current?.click()}
      className={cn('relative isolate overflow-hidden rounded-xl border-2 border-dashed px-4 py-3 text-left flex items-center gap-3 cursor-pointer transition-colors',
        busy ? 'border-slate-200 bg-white cursor-wait' : t.idle)}
      activeClassName={t.active}
    >
      {/* Orqa fon belgisi: 35° qiyshiq, 60% shaffoflik, matn ostida */}
      <Mark aria-hidden="true" strokeWidth={1.5}
        className={cn('pointer-events-none absolute -right-2 -bottom-6 -z-10 w-20 h-20 rotate-[20deg] opacity-[0.25]', t.mark)} />
      <span className={cn('flex w-10 h-10 shrink-0 items-center justify-center rounded-full', t.badge)} aria-hidden="true">
        {busy ? <Loader2 className={cn('w-5 h-5 animate-spin', t.icon)} /> : <UploadCloud className={cn('w-5 h-5', t.icon)} />}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-slate-800">{busy ? 'Yuklanmoqda…' : title}</span>
        <span className="block text-xs text-slate-500 mt-0.5">{hint}</span>
        {rejected && <span role="alert" className="block mt-1 text-xs font-medium text-rose-600">{rejected}</span>}
      </span>
      <input ref={inputRef} type="file" multiple={Boolean(multiple)} accept={dialogFilter ? accept : undefined} className="sr-only" tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => { const fs = Array.from(e.target.files || []); e.target.value = ''; pick(fs) }} />
    </FileDropArea>
  )
}

/** Fayl amallari menyusi — kursor turgan joyda ochiladi; "Öçiriş" avval tasdiq so'raydi */
function FileMenu({ file, x, y, onClose, onDelete, startConfirm = false }: {
  file: R2OrderFile; x: number; y: number; onClose: () => void; onDelete: (f: R2OrderFile) => void
  /** O'chirish tugmasidan ochilganda — to'g'ridan-to'g'ri tasdiq so'rovi */
  startConfirm?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [confirm, setConfirm] = useState(startConfirm)
  // null — hali joylashtirilmagan: menyu ko'rinmas turadi (ekrandan tashqarida bir lahza ham chizilmaydi)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)

  // Ekran chetidan chiqib ketmasin — chizilishidan OLDIN o'lchab joylashtiriladi.
  // Oldin avval ekrandan pastda chizilib, keyin fokus berilardi: brauzer sahifani surardi ("ekran o'ynardi"),
  // surilish esa menyuni darhol yopardi — o'chirish tasdig'i ko'rinmasdi
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    setPos({ left: Math.max(8, Math.min(x, window.innerWidth - r.width - 8)), top: Math.max(8, Math.min(y, window.innerHeight - r.height - 8)) })
  }, [x, y, confirm])

  useEffect(() => {
    if (!pos) return
    // Fokus sahifani surmasin
    const target = confirm ? '[data-confirm-no]' : 'button, a'
    ref.current?.querySelector<HTMLElement>(target)?.focus({ preventScroll: true })
  }, [pos === null, confirm]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const openedAt = performance.now()
    const away = (e: Event) => { if (!ref.current?.contains(e.target as Node)) onClose() }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    // Foydalanuvchi sahifani sursa yopiladi; ochilish lahzasidagi (fokus, joylashuv) surilish hisobga olinmaydi
    const onScroll = (e: Event) => {
      if (performance.now() - openedAt < 400) return
      if (ref.current?.contains(e.target as Node)) return
      onClose()
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onClose)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', esc)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onClose)
    }
  }, [onClose])

  const item = 'w-full flex items-center gap-2.5 px-3 h-9 rounded-lg text-sm text-left'
  return (
    <div ref={ref} role="menu" aria-label={`${file.name} — amallar`}
      style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: 'hidden' }}
      className="!fixed z-50 w-60 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
      <p className="px-3 pt-1 pb-1.5 text-xs font-medium text-slate-500 truncate" title={file.name}>{file.name}</p>
      {!confirm ? (
        <>
          <a role="menuitem" href={fileDownloadUrl(file.id)} download={file.name} onClick={onClose}
            className={cn(item, 'text-slate-700 hover:bg-slate-100 focus:bg-slate-100 outline-none')}>
            <Download className="w-4 h-4" aria-hidden="true" /> Yuklab oliş
          </a>
          <button type="button" role="menuitem" onClick={() => setConfirm(true)}
            className={cn(item, 'text-rose-600 hover:bg-rose-50 focus:bg-rose-50 outline-none')}>
            <Trash2 className="w-4 h-4" aria-hidden="true" /> Öçiriş
          </button>
        </>
      ) : (
        <div className="px-2 pb-1 space-y-2.5" role="alertdialog" aria-label="Öçirişni tasdiqlang">
          <p className="text-sm text-slate-800">Fayl buyurtmadan öçiriladi. <b>Qaytarib bölmaydi.</b></p>
          <div className="flex gap-2">
            {/* Butun ilovada bir xil: xavfsiz tugma chapda, xavfli — öngda (confirmDialog kabi) */}
            <button type="button" data-confirm-no onClick={onClose}
              className="flex-1 h-9 rounded-lg bg-white ring-1 ring-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-semibold">Yöq</button>
            <button type="button" onClick={() => { onDelete(file); onClose() }}
              className="flex-1 h-9 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold">Ha, öçir</button>
          </div>
        </div>
      )}
    </div>
  )
}

function ReplaceDialog({ id, busy, error, onYes, onNo, extra, children }: {
  id: string; busy: boolean; error: string; onYes: () => void; onNo: () => void
  /** Matn ostida — masalan, "Dizayn fayllari"dagi bir xil nusxani ham o'chirish belgisi */
  extra?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div role="alertdialog" aria-labelledby={id} className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-3">
      <p id={id} className="text-sm text-slate-800">{children}</p>
      {extra}
      {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {/* Fokus xavfsiz tugmada: Enter tasodifan faylni öçirib yubormasin */}
        <button type="button" onClick={onNo} disabled={busy} autoFocus
          className="h-9 px-4 rounded-lg bg-white ring-1 ring-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-semibold">
          Yöq, ikkalasi qolsin
        </button>
        <button type="button" onClick={onYes} disabled={busy}
          className="h-9 px-4 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold disabled:opacity-50">
          {busy ? 'Öçirilmoqda…' : 'Ha, öçir'}
        </button>
      </div>
    </div>
  )
}

/* ── Bitta kitob ─────────────────────────────────────────────────────────────────────────── */
function BookDesignCard({
  order, item, index, total, files, previews, onUploaded, onHide, onUnhide,
}: {
  order: OrderRow
  item: ItemRow
  index: number
  total: number
  files: R2OrderFile[]
  previews: R2OrderFile[]
  onUploaded: () => void
  /** Fayllarni (va muqova bo'lsa — ularning kichik rasmlarini nomi bo'yicha) ekrandan darhol yashirish */
  onHide: (ids: string[], previewBases: string[]) => void
  onUnhide: (ids: string[], previewBases: string[]) => void
}) {
  const spec = useMemo(() => parseSpec(item.spec), [item.spec])
  const spine = spec.spineMm ?? spineFromSpec(spec)
  const realPages = bookPages(spec)
  const mine = (f: R2OrderFile) => !f.orderItemId || f.orderItemId === item.id || total === 1

  const coverFiles = files.filter((f) => mine(f) && (f.kind === 'cover' || f.kind === 'approval' || (f.kind === 'design' && isCorel(f.name))))
  const briefFiles = files.filter((f) => mine(f) && f.kind === 'design' && !isCorel(f.name))
  // Ichki blok PDF'lari: eng eskisi — mijoz bergani, keyingilari — dizayner tayyorlagani
  const pdfFiles = files.filter((f) => mine(f) && f.kind === 'pdf')
  const pdfOldestId = pdfFiles.length > 1 ? pdfFiles[pdfFiles.length - 1].id : null
  const otherFiles = files.filter((f) => mine(f) && (f.kind === 'photo' || f.kind === 'other'))
  const externalCover = coverFiles.some(isCoverImage)
  const hasCorel = coverFiles.some((f) => isCorel(f.name))
  // Muqovasiz kitob — faqat ichki blok: muqova fayli, o'lchami va Corel talabi yo'q
  const noCover = isNoCover(spec)
  // Rasm: shu kitobning eng yangi muqova rasmi. Shu yuklashda (±3 daqiqa) tiniq (-hd) rasm ham yasalgan
  // bo'lsa (JPG/PNG/PDF eksportdan) — o'sha ko'rsatiladi; Corel'ning o'zidan faqat ~360 px rasm chiqadi.
  const itemPreviews = previews.filter((p) => (p.orderItemId === item.id || total === 1 || !p.orderItemId) && !/-page1\.jpg$/i.test(p.name))
  const isHd = (p: R2OrderFile) => /-preview-hd\.jpg$/i.test(p.name)
  const smallest = itemPreviews.find((p) => !isHd(p))
  const hdPrev = itemPreviews.find((p) => isHd(p) && (!smallest || !p.uploadedAt || !smallest.uploadedAt ||
    new Date(p.uploadedAt).getTime() >= new Date(smallest.uploadedAt).getTime() - 3 * 60_000))
  const preview = hdPrev || smallest

  const cover = useUploader(order.id, item.id, 'cover', onUploaded)
  const pdf = useUploader(order.id, item.id, 'pdf', onUploaded)

  // Yangi versiya yuklangach: eskisini (mijoz PDF'i / oldingi muqova) o'chirishni so'raymiz
  // extra — menejer xuddi shu faylni "Dizayn fayllari"ga ham biriktirgan bo'lsa (bir xil nom): uni ham o'chirishni so'raymiz
  const [replaceAsk, setReplaceAsk] = useState<{ group: 'pdf' | 'cover'; newFileId: string; old: R2OrderFile[]; extra: R2OrderFile[] } | null>(null)
  const [dropExtra, setDropExtra] = useState(true)
  const [replaceErr, setReplaceErr] = useState('')
  const sameNameCopies = (old: R2OrderFile[]) => {
    const names = new Set(old.map((f) => f.name.toLowerCase()))
    return briefFiles.filter((b) => names.has(b.name.toLowerCase()))
  }
  const replacing = false
  async function uploadPdf(list: File[]) {
    const pdfs = list.filter((f) => /\.pdf$/i.test(f.name)).slice(0, 1)
    if (!pdfs.length) return
    const before = pdfFiles
    const [newId] = await pdf.upload(pdfs)
    if (newId && before.length) { setReplaceErr(''); setDropExtra(true); setReplaceAsk({ group: 'pdf', newFileId: newId, old: before, extra: sameNameCopies(before) }) }
  }
  async function uploadCover(list: File[]) {
    if (!list.length) return
    const before = coverFiles
    const ids = await cover.upload(list)
    const newId = ids.find(Boolean)
    if (newId && before.length) { setReplaceErr(''); setDropExtra(true); setReplaceAsk({ group: 'cover', newFileId: newId, old: before, extra: sameNameCopies(before) }) }
  }
  // Tasdiqdan keyin: eski fayllar ekrandan DARHOL yo'qoladi, o'chirish fonda davom etadi (UI kutmaydi).
  // Server xato qaytarsa — fayllar qaytib chiqadi va xabar ko'rsatiladi.
  async function confirmReplace() {
    if (!replaceAsk) return
    const ask = replaceAsk
    const ids = [...ask.old, ...(dropExtra ? ask.extra : [])].map((f) => f.id)
    const bases = ask.old.map((f) => f.name.replace(/\.[^.]+$/, ''))
    setReplaceAsk(null)
    setReplaceErr('')
    onHide(ids, ask.group === 'cover' ? bases : [])
    try {
      const res = await fetch('/api/files/replace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newFileId: ask.newFileId, oldFileIds: ids }),
        keepalive: true, // sahifadan chiqib ketilsa ham o'chirish tugaydi
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`)
    } catch (e: any) {
      onUnhide(ids, ask.group === 'cover' ? bases : [])
      setReplaceErr(`Eski fayl öçirilmadi: ${e?.message || 'xatolik'}`)
    }
  }

  // O'ng tugma menyusi va o'chirish: tasdiqdan keyin fayl ekrandan DARHOL yo'qoladi, server fonda o'chiradi
  const [menu, setMenu] = useState<{ file: R2OrderFile; x: number; y: number; confirm?: boolean } | null>(null)
  const openMenu = useCallback((file: R2OrderFile, x: number, y: number) => setMenu({ file, x, y }), [])
  const { openPdf, viewer: pdfViewer } = usePdfViewer()
  const viewFile = useCallback((f: R2OrderFile) => openPdf(f.url, f.name, fileDownloadUrl(f.id)), [openPdf])
  // Ko'rinadigan o'chirish tugmasi — dizayner, admin va menejer (o'ng tugma menyusini hamma ham topmasdi)
  const role = (useDashboardUser()?.role || '').toLowerCase()
  const canDeleteFiles = ['designer', 'admin', 'manager'].includes(role)
  const askDelete = useCallback((file: R2OrderFile, x: number, y: number) => setMenu({ file, x, y, confirm: true }), [])
  const closeMenu = useCallback(() => setMenu(null), [])
  async function deleteFile(f: R2OrderFile) {
    const bases = f.kind === 'pdf' ? [] : [f.name.replace(/\.[^.]+$/, '')]
    setReplaceErr('')
    onHide([f.id], bases)
    try {
      const res = await fetch(`/api/files/${f.id}`, { method: 'DELETE', keepalive: true })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`)
    } catch (e: any) {
      onUnhide([f.id], bases)
      setReplaceErr(`${f.name} öçirilmadi: ${e?.message || 'xatolik'}`)
    }
  }

  const title = spec.title || item.name || 'Kitob'
  return (
    <section aria-labelledby={`book-${item.id}`} className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-4 border-b border-slate-100">
        <span className="w-9 h-9 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center shrink-0" aria-hidden="true">
          <BookOpen className="w-5 h-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={`book-${item.id}`} className="text-lg font-bold text-slate-900 truncate">{title}</h2>
          <p className="text-sm text-slate-500">
            {total > 1 && <>Kitob {index + 1}/{total} · </>}
            {item.quantity ?? '—'} nusxa · {realPages ?? '—'} bet
          </p>
        </div>
        {noCover ? (
          <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 ring-1 ring-slate-200">
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> Muqovasiz — faqat içki blok
          </span>
        ) : (
        <span className={cn('inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-xs font-semibold',
          externalCover ? 'bg-sky-50 text-sky-800 ring-1 ring-sky-200'
            : hasCorel ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200')}>
          {externalCover || hasCorel ? <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> : <AlertTriangle className="w-4 h-4" aria-hidden="true" />}
          {externalCover ? EXTERNAL_COVER_NOTE : hasCorel ? 'Corel fayl yuklangan' : 'Corel (.cdr) fayl kerak'}
        </span>
        )}
      </header>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(340px,460px)]">
        {/* Chap: kitob ma'lumotlari (faqat o'qish) */}
        <div className="p-5 space-y-6 lg:border-r border-slate-100">
          <div className="grid xl:grid-cols-2 gap-x-8">
            <dl>
              <Fact label="Format" value={`${spec.format || '—'} · ${spec.bookType === 'albomniy' ? 'Albomniy (yotiq)' : spec.bookType === 'knijniy' ? 'Knijniy (tik)' : '—'}`} strong />
              <Fact label="Karişok" value={spec.binding === 'prujina' ? 'Yöq (prujina)' : spine ? `${spine} mm` : '—'} strong />
              <Fact label="Sahifalar" value={isBooklet(spec) && spec.pages ? `${realPages} (booklet: ${spec.pages} × 2)` : (realPages ?? '—')} />
              <Fact label="Yiğilişi" value={optionLabel('readingSide', spec.readingSide)} />
            </dl>
            {isNoCover(spec) ? (
            <dl>
              <Fact label="Muqova turi" value="Muqovasiz — faqat içki blok" strong />
            </dl>
            ) : (
            <dl>
              <Fact label="Muqova qoğozi" value={optionLabel('coverPaper', spec.coverPaper)} strong />
              <Fact label="Laminatsiya" value={optionLabel('lamination', spec.lamination)} />
              <Fact label="Muqova turi" value={optionLabel('coverType', spec.coverType || 'soft')} strong={isHardCover(spec)} />
              <Fact label="Muqovalaş" value={isHardCover(spec)
                ? `Tashqi seh · Nitko şveyka${spec.signature ? ` (${spec.signature})` : ''}`
                : optionLabel('binding', spec.binding)} />
              {usesTermokley(spec) && <Fact label="Tikiliş" value={optionLabel('stitching', spec.stitching)} />}
            </dl>
            )}
          </div>

          {!noCover && <div>
            <h3 className="flex items-center gap-2 text-sm font-medium text-slate-500 mb-2">
              <MessageSquareText className="w-4 h-4" aria-hidden="true" /> Texnik buyruq
            </h3>
            {spec.coverSource === 'in_pdf' && (
              <p className="text-sm text-slate-700 rounded-xl bg-slate-50 border border-slate-200 px-4 py-3">
                Muqova mijozning PDF faylida bor — uni ajratib, <b>CorelDRAW (.cdr)</b> qilib yuklang.
              </p>
            )}
            {spec.coverBrief && (
              <p className="text-sm leading-relaxed text-slate-800 whitespace-pre-wrap rounded-xl bg-violet-50/60 border border-violet-100 px-4 py-3">{spec.coverBrief}</p>
            )}
            {briefFiles.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-2">
                {briefFiles.map((f) => <FileLinkChip key={f.id} name={f.name} url={f.url} contentType={f.contentType} />)}
              </div>
            )}
            {spec.coverSource !== 'in_pdf' && !spec.coverBrief && briefFiles.length === 0 && (
              <p className="text-sm text-slate-500">Texnik buyruq yozilmagan.</p>
            )}
          </div>}

          {otherFiles.length > 0 && (
            <div>
              <h3 className="flex items-center gap-2 text-sm font-medium text-slate-500 mb-2">
                <FileText className="w-4 h-4" aria-hidden="true" /> Boşqa mijoz fayllari
              </h3>
              <div className="flex flex-wrap gap-2">
                {otherFiles.map((f) => <FileLinkChip key={f.id} name={f.name} url={f.url} contentType={f.contentType} />)}
              </div>
            </div>
          )}

          <p className="flex items-center gap-1.5 text-xs text-slate-400">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" /> Kitob maʼlumotlarini faqat menejer özgartiradi.
          </p>
        </div>

        {/* O'ng: muqova rasmi o'lchamlari bilan */}
        {!noCover && <div className="p-5 bg-slate-50/60">
          <h3 className="text-sm font-medium text-slate-500 mb-3">
            {preview ? 'Muqova — ölçamlar bilan' : 'Muqova ölçami'}
          </h3>
          <CoverSpread spec={spec} spine={spine} previewUrl={preview?.url} previewAlt={`${spec.title || item.name} — muqova körinişi`} />
        </div>}
      </div>

      {/* Pastki qator: ikkita yuklash bo'limi — bir xil kenglikda, yonma-yon va bir tekislikda.
          Dizayner o'zgartira oladigan yagona qism shu yerda. */}
      {replaceErr && (
        <p role="alert" className="mx-5 mt-4 flex items-start gap-1.5 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" /> {replaceErr}
        </p>
      )}
      <div className="grid md:grid-cols-2 gap-5 p-5 border-t border-slate-100 bg-slate-50/40">
        {/* Ichki blok PDF: yuklab olib tahrirlash va bosmaga tayyor holda qayta yuklash */}
        <div id={`pdf-zone-${item.id}`} className="space-y-3 min-w-0 scroll-mt-24">
          <h3 className="flex items-center gap-2 text-sm font-medium text-slate-500">
            <FileText className="w-4 h-4" aria-hidden="true" /> Içki blok (PDF)
          </h3>
          {replaceAsk?.group === 'pdf' ? (
            <ReplaceDialog id={`rep-pdf-${item.id}`} busy={replacing} error={replaceErr} onYes={confirmReplace} onNo={() => setReplaceAsk(null)}
              extra={replaceAsk.extra.length > 0 ? (
                <label className="flex items-start gap-2 text-sm text-slate-800 cursor-pointer">
                  <input type="checkbox" checked={dropExtra} onChange={(e) => setDropExtra(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-rose-600 shrink-0" />
                  <span>
                    «Dizayn fayllari»dagi xuddi şu nusxasini ham öçirish
                    {replaceAsk.extra.length === 1 ? <> — <b>{replaceAsk.extra[0].name}</b></> : <> ({replaceAsk.extra.length} ta)</>}
                  </span>
                </label>
              ) : undefined}>
              Yangi PDF yuklandi.{' '}
              {replaceAsk.old.length > 1
                ? <>Oldingi <b>{replaceAsk.old.length} ta PDF</b> faylni (mijoz bergan asl fayl bilan birga)</>
                : <>Mijoz bergan eski <b>{replaceAsk.old[0].name}</b> faylini</>}{' '}
              serverdan va bazadan öçiraylikmi?
            </ReplaceDialog>
          ) : (
            <UploadZone
              tone="blue"
              watermark={FileText}
              title="Bosmaga tayyor PDF'ni yuklaş"
              hint="Mijoz faylini yuklab olib tahrirlang, söng şu yerga taşlang · faqat PDF"
              accept=".pdf,application/pdf"
              busy={pdf.busy}
              onFiles={uploadPdf}
            />
          )}
          <UploadProgress rows={pdf.uploads} />
          {pdfFiles.length > 0 ? (
            <ul className="space-y-1.5">
              {pdfFiles.map((f) => (
                <li key={f.id}>
                  <FileRow f={f} onMenu={openMenu} onView={viewFile} onDelete={canDeleteFiles ? askDelete : undefined}
                    tag={f.id === pdfOldestId ? 'Mijoz' : pdfFiles.length > 1 ? 'Tayyor' : 'PDF'}
                    tagTone={f.id === pdfOldestId ? 'slate' : pdfFiles.length > 1 ? 'blue' : 'slate'}
                    note={pdfFiles.length > 1 ? (f.id === pdfOldestId ? 'mijoz bergan asl fayl' : 'bosmaga tayyorlangan') : undefined} />
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-slate-500">PDF yöq.</p>}
        </div>

        {/* Muqova fayli (muqovasiz kitobda — yo'q) */}
        {!noCover && <div className="space-y-3 min-w-0">
          <h3 className="flex items-center gap-2 text-sm font-medium text-slate-500">
            <Book className="w-4 h-4" aria-hidden="true" /> Muqova fayli
          </h3>
          {replaceAsk?.group === 'cover' ? (
            <ReplaceDialog id={`rep-cover-${item.id}`} busy={replacing} error={replaceErr} onYes={confirmReplace} onNo={() => setReplaceAsk(null)}
              extra={replaceAsk.extra.length > 0 ? (
                <label className="flex items-start gap-2 text-sm text-slate-800 cursor-pointer">
                  <input type="checkbox" checked={dropExtra} onChange={(e) => setDropExtra(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-rose-600 shrink-0" />
                  <span>
                    «Dizayn fayllari»dagi xuddi şu nusxasini ham öçirish
                    {replaceAsk.extra.length === 1 ? <> — <b>{replaceAsk.extra[0].name}</b></> : <> ({replaceAsk.extra.length} ta)</>}
                  </span>
                </label>
              ) : undefined}>
              Yangi muqova yuklandi.{' '}
              {replaceAsk.old.length > 1
                ? <>Oldingi <b>{replaceAsk.old.length} ta versiyani</b></>
                : <>Oldingi versiya — <b>{replaceAsk.old[0].name}</b> faylini</>}{' '}
              serverdan va bazadan öçiraylikmi?
            </ReplaceDialog>
          ) : (
            <UploadZone
              tone="violet"
              watermark={Book}
              title={coverFiles.length ? 'Muqovaning yangi versiyasini yuklaş' : 'Muqova faylini yuklaş'}
              hint="Sudrab taşlang yoki bosing · CDR (majburiy), PDF, AI, PSD, PNG"
              accept={COVER_ACCEPT}
              dialogFilter={false}
              multiple
              busy={cover.busy}
              onFiles={uploadCover}
            />
          )}
          <UploadProgress rows={cover.uploads} />
          {coverFiles.length > 0 ? (
            <ul className="space-y-1.5">
              {coverFiles.map((f, i) => (
                <li key={f.id}>
                  <FileRow f={f} onMenu={openMenu} onView={viewFile} onDelete={canDeleteFiles ? askDelete : undefined} tag={f.name.split('.').pop() || 'fayl'} tagTone={isCorel(f.name) ? 'green' : 'slate'} note={i === 0 ? 'eng yangisi' : undefined} />
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-slate-500">Muqova yuklanmagan.</p>}
          {externalCover ? (
            <p className="text-xs text-sky-900 bg-sky-50 border border-sky-200 rounded-lg px-3 py-2">
              Muqova sifatida rasm yuklangan — muqova boşqa joyda bosiladi. Corel (.cdr) şart emas, Bosma Muqova uçun ball yozilmaydi.
              Laminatsiya, begovka va termokley odatdagidek.
            </p>
          ) : !hasCorel && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Corel (.cdr) fayl yuklanmaguncha buyurtma bosmaga ötmaydi. Muqova boşqa joyda bosilsa — muqova rasmini (JPG/PNG) yuklang.
            </p>
          )}
        </div>}
      </div>
      {/* Portal: bo'limning shisha effekti (backdrop-filter) ichida "fixed" ekranga emas, bo'limga nisbatan
          joylashardi va overflow ostida yashirinib qolardi — menyu va o'chirish tasdig'i ko'rinmasdi */}
      {pdfViewer}
      {menu && createPortal(
        <FileMenu key={`${menu.file.id}-${menu.confirm ? 'c' : 'm'}`} file={menu.file} x={menu.x} y={menu.y} onClose={closeMenu} onDelete={deleteFile} startConfirm={menu.confirm} />,
        document.body
      )}
    </section>
  )
}

/* ── Sahifa ──────────────────────────────────────────────────────────────────────────────── */
export default function DesignCardPage() {
  // Next 15: sahifa params — Promise; brauzer komponentida useParams() (React 19 shart emas, Tizim 9)
  const params = useParams<{ id: string }>()
  // Dizayn chati paneli (keng ekranda o'ng chetda): ochiq yoki yig'ilgan — tanlov shu kompyuterda saqlanadi
  const [chatOpen, setChatOpen] = usePersistentState<boolean>('design.chatOpen', true, (v): v is boolean => typeof v === 'boolean')
  const supabase = createClient()
  const router = useRouter()
  const role = (useDashboardUser()?.role || '').toLowerCase()
  // "Tayyor" — bosmaga yuborish: PDF almashtirilmagan bo'lsa avval ogohlantirish, keyin yuborish
  const [sendState, setSendState] = useState<'idle' | 'confirm' | 'sending'>('idle')
  const [sendError, setSendError] = useState('')
  const [order, setOrder] = useState<OrderRow | null>(null)
  const [loading, setLoading] = useState(true)
  const [files, setFiles] = useState<R2OrderFile[]>([])
  const [previews, setPreviews] = useState<R2OrderFile[]>([])
  // Tasdiqlab o'chirilayotgan fayllar — server javobini kutmasdan ekrandan yashiriladi
  const [hidden, setHidden] = useState<{ ids: Set<string>; bases: Set<string> }>({ ids: new Set(), bases: new Set() })
  const hide = useCallback((ids: string[], bases: string[]) => setHidden((h) => ({
    ids: new Set([...Array.from(h.ids), ...ids]), bases: new Set([...Array.from(h.bases), ...bases]),
  })), [])
  const unhide = useCallback((ids: string[], bases: string[]) => setHidden((h) => ({
    ids: new Set(Array.from(h.ids).filter((x) => !ids.includes(x))), bases: new Set(Array.from(h.bases).filter((x) => !bases.includes(x))),
  })), [])
  const previewBase = (name: string) => name.replace(/-preview(-hd)?\.jpg$/i, '')
  const visibleFiles = files.filter((f) => !hidden.ids.has(f.id))
  // Eski muqova o'chirilsa — undan yasalgan rasmlar ham, lekin shu nomdagi yangi versiya yuklangan bo'lsa emas
  const visiblePreviews = previews.filter((p) => !hidden.bases.has(previewBase(p.name)) ||
    visibleFiles.some((f) => f.name.replace(/\.[^.]+$/, '') === previewBase(p.name)))

  const loadFiles = useCallback(async () => {
    const [all, prev] = await Promise.all([listR2OrderFiles(params.id), listR2OrderFiles(params.id, 'preview')])
    setFiles(all)
    setPreviews(prev)
  }, [params.id])

  useEffect(() => {
    // Buyurtma va fayllar bir vaqtda so'raladi, sahifa IKKALASI kelgach birdan chiziladi —
    // aks holda fayl ro'yxati va pastdagi "Tayyor" tugmasi kechikib "sakrab" chiqardi
    const orderQ = supabase
      .from('orders')
      .select('id, order_number, stage, created_at, deadline, hashtags, has_issue, issue_topic, client:clients(*), order_items(id, name, quantity, spec), issue_log:order_history(comment, created_at)')
      .eq('id', params.id)
      // Bosmadan qaytgan bo'lsa — oxirgi "muammo bor" izohi
      .eq('issue_log.to_status', 'issue')
      .order('created_at', { referencedTable: 'issue_log', ascending: false })
      .limit(1, { referencedTable: 'issue_log' })
      .maybeSingle()
    Promise.all([orderQ, loadFiles()]).then(([{ data }]) => {
      if (data) setOrder(data as unknown as OrderRow)
      setLoading(false)
      // Dizayner "PDF buyurtma"dagi buyurtmani ochdi — ish uniki: avtomatik "Dizayn TY" ga
      if (data && role === 'designer' && (data as { stage?: string }).stage === 'reception') {
        void claimForDesign(params.id).then((ok) => { if (ok) setOrder((o) => (o ? { ...o, stage: 'design_ready' } : o)) })
      }
    })
    // Muqova kichik rasmi fonda tayyor bo'lgach — qayta olamiz
    const onPreview = () => loadFiles()
    window.addEventListener('cover-preview-updated', onPreview)
    return () => window.removeEventListener('cover-preview-updated', onPreview)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.id])

  const shellClass = `px-4 sm:px-8 py-5 space-y-4 max-w-[calc(1760*var(--px))] mx-auto 2xl:max-w-none 2xl:mx-0 2xl:transition-[margin] 2xl:duration-300 2xl:ease-out ${chatOpen ? '2xl:mr-[calc(460*var(--px))]' : '2xl:mr-12'}`
  // Dizayn chati buyurtma/fayllarni KUTMAYDI: id URL'da bor — chat sahifa bilan bir vaqtda yuklanadi (2026-12-02).
  // key — yuklanish tugagach ham panel qayta yaratilmaydi (xabarlar qayta so'ralmaydi)
  const chatDock = (
    <ChatDock key="design-chat-dock" open={chatOpen} onOpen={() => setChatOpen(true)}>
      <DesignChat orderId={params.id} orderItemId={(order?.order_items || []).find((i) => i.spec)?.id ?? null} onCollapse={() => setChatOpen(false)}
        className="h-[calc(600*var(--px))] 2xl:h-full 2xl:rounded-none 2xl:border-y-0 2xl:border-r-0" />
    </ChatDock>
  )

  if (loading) {
    return (
      <div className={shellClass}>
        <div key="design-loading" className="min-h-[60vh] flex items-center justify-center" role="status" aria-label="Yuklanmoqda">
          <Loader2 className="w-7 h-7 animate-spin text-violet-600" />
        </div>
        {chatDock}
      </div>
    )
  }
  if (!order) return <p className="p-6 text-slate-600">Buyurtma topilmadi.</p>

  const items = (order.order_items || []).filter((i) => i.spec)
  const client = formatClientLabel(order.client, order.hashtags?.[0] || '—')

  // Pastki "Tayyor" tugmasi dizayn bosqichida doim turadi; har bir kitobning muqovasi Corel'da yuklanmaguncha bosilmaydi
  const readiness = items.map((it) => {
    const r = bookReadiness(visibleFiles, it.id, items.length, order.created_at)
    // Muqovasiz kitob — Corel kerak emas
    return { item: it, ...r, hasCorel: r.hasCorel || isNoCover(parseSpec(it.spec)) }
  })
  const inDesign = ['reception', 'design', 'design_ready'].includes(order.stage || 'design')
  const showReady = inDesign && items.length > 0
  const corelMissing = readiness.filter((r) => !r.hasCorel)
  const canSend = showReady && corelMissing.length === 0
  const pdfMissing = readiness.filter((r) => !r.pdfReplaced)
  const bookName = (it: ItemRow) => parseSpec(it.spec).title || it.name

  async function sendToPrint() {
    if (!order) return
    setSendState('sending')
    setSendError('')
    const id = order.id
    const hadIssue = Boolean(order.has_issue)
    // Kechikishsiz: karta darhol Bosmada ko'rinadi — doska (keshdagi eski ro'yxat bo'lsa ham) shu ko'chishni qo'llaydi.
    // Server javob bergach doska o'zi tasdiqlaydi; rad etsa — karta joyiga qaytadi va sababi oynada chiqadi.
    rememberStageMove(id, 'print')
    router.push(`/dashboard?highlight=${id}`)
    try {
      // Bitta so'rov: qaysi dizayn bosqichida bo'lmasin — to'g'ridan-to'g'ri Bosmaga (server Corel shartini tekshiradi).
      // designDone — dizayner bosmaga faqat shu "Tayyor" orqali o'tkaza oladi
      const res = await fetch('/api/orders/advance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: id, toStage: 'print', designDone: true }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok || j.success === false) throw new Error(String(j.error || 'Bosmaga yuborib bölmadi').replace(/^BookFactory Error:\s*/, ''))
      // Server tasdiqladi — eslatma endi kerak emas. Aks holda u 60 s davomida kartani "Bosma"da ushlab turardi:
      // shu payt dizayner "Muammo bor" bossa, server kartani Dizayn TY ga qaytarsa ham, uning o'z taxtasida karta
      // Bosmada qolib ketardi (boshqalarda va yangilangandan keyin — to'g'ri). 2026-11-27 xatosi
      forgetStageMove(id)
      // Bosmadan "muammo bor" bilan qaytgan bo'lsa — tuzatildi, belgi olinadi
      if (hadIssue) {
        await fetch(`/api/orders/${id}/issue`, { method: 'DELETE' }).catch(() => null)
      }
    } catch (e) {
      forgetStageMove(id)
      // Doska kartani allaqachon Bosmada ko'rsatgan — haqiqiy holatni qayta yuklaydi
      window.dispatchEvent(new Event('pf-board-refresh'))
      const msg = e instanceof Error ? e.message : 'Bosmaga yuborib bölmadi'
      setSendError(msg)
      setSendState('idle')
      // Doskada (yoki shu sahifada) — sababi aniq oynada
      void alertDialog({ title: "Bosmaga ötmadi", message: msg, tone: 'error' })
    }
  }
  function onReadyClick() {
    if (pdfMissing.length) { setSendError(''); setSendState('confirm') }
    else void sendToPrint()
  }
  function goToPdf() {
    setSendState('idle')
    const first = pdfMissing[0]
    if (first) document.getElementById(`pdf-zone-${first.item.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const overdue = order.deadline ? new Date(order.deadline).setHours(23, 59, 59) < Date.now() : false

  return (
    <div className={shellClass}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href={`/dashboard?highlight=${order.id}`} className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-slate-900 transition-colors">
          <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Taxtaga qaytiş
        </Link>
        <Link href={`/orders/${order.id}/tech-card`} className="text-sm font-medium text-blue-700 hover:underline">
          Texnik körsatkiç
        </Link>
      </div>

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <span className="w-11 h-11 shrink-0 rounded-xl bg-slate-900 text-white flex items-center justify-center" aria-hidden="true">
            <Palette className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 truncate">{order.order_number} <span className="text-slate-300 font-normal">·</span> {client}</h1>
            <p className="mt-0.5 text-sm text-slate-500">{STAGE_LABELS[(order.stage || 'design') as keyof typeof STAGE_LABELS] || order.stage} · dizayn kartasi</p>
          </div>
        </div>
        <div className={cn('inline-flex items-center gap-2 rounded-lg px-4 h-10 text-sm font-medium',
          overdue ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-200' : 'bg-white text-slate-800 ring-1 ring-slate-200')}>
          <CalendarClock className="w-4 h-4" aria-hidden="true" />
          Kerakli sana: {fmtDate(order.deadline)}{overdue && ' · kech qoldi'}
        </div>
      </header>

      {/* Menejer dizayn bosqichida tahrirlagan — nima o'zgargani; dizayner "Kördim" bosguncha turadi */}
      <EditAlertBanner orderId={order.id} canAck={role === 'designer' || role === 'admin'} />

      {/* Bosmadan "muammo bor" bilan qaytgan — dizayner nima tuzatish kerakligini darhol ko'radi */}
      {order.has_issue && (
        <div role="alert" className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 px-5 py-4">
          <AlertTriangle className="w-5 h-5 shrink-0 text-red-600 mt-0.5" aria-hidden="true" />
          <div className="min-w-0">
            <p className="font-semibold text-red-900">
              Bosmadan qaytdi — {order.issue_topic === 'muqova' ? 'Bosma Muqova' : order.issue_topic === 'pechat' ? 'Bosma PDF' : 'Bosma'}: muammo bor
            </p>
            {issueNoteText(order.issue_log?.[0]?.comment) && (
              <p className="mt-1 text-sm leading-relaxed text-red-800 whitespace-pre-wrap">{issueNoteText(order.issue_log?.[0]?.comment)}</p>
            )}
            {order.issue_log?.[0]?.created_at && <p className="mt-1 text-xs text-red-700/70">{fmtDate(order.issue_log[0].created_at)}</p>}
          </div>
        </div>
      )}

      {/* Kitob kartalari va "Tayyor"; dizayn chati (TZ, savollar, variantlar — Telegram guruhlari o'rni) keng ekranda
          o'ng chetga yopishgan to'liq balandlikdagi panel (1536 px+), noutbukda pastda (2026-12-02) */}
      <div className="space-y-4 min-w-0">
      {items.length === 0 ? (
        <p className="text-slate-700">Bu buyurtmada kitob maʼlumotlari yöq.</p>
      ) : (
        items.map((item, i) => (
          <BookDesignCard key={item.id} order={order} item={item} index={i} total={items.length}
            files={visibleFiles} previews={visiblePreviews} onUploaded={loadFiles} onHide={hide} onUnhide={unhide} />
        ))
      )}

      {/* Dizayn tugadi: katta "Tayyor" — buyurtma bosmaga o'tadi. Muqova (.cdr) yuklanmaguncha bosilmaydi. */}
      {showReady && (
        <section aria-label="Bosmaga yuboriş" className="sticky bottom-4 z-20">
          {sendState === 'confirm' ? (
            <div role="alertdialog" aria-labelledby="pdf-warn-title" aria-describedby="pdf-warn-text"
              className="rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4 shadow-lg">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-6 h-6 shrink-0 text-amber-600" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p id="pdf-warn-title" className="font-semibold text-amber-950">Içki blok PDF hali almaştirilmagan</p>
                  <p id="pdf-warn-text" className="mt-1 text-sm text-amber-900">
                    {pdfMissing.some((r) => !r.hasPdf)
                      ? 'Bosmaga ketadigan içki blok PDF yuklanmagan'
                      : 'Bosmaga mijoz bergan asl PDF ketadi'}
                    {items.length > 1 && <>: {pdfMissing.map((r) => bookName(r.item)).join(', ')}</>}.
                    {' '}Tahrirlangan PDF&apos;ni yuklang yoki şu holicha yuboring.
                  </p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <button type="button" onClick={goToPdf} autoFocus
                  className="h-11 px-5 rounded-xl bg-white border border-amber-300 text-amber-950 text-sm font-semibold hover:bg-amber-100 transition-colors">
                  PDF&apos;ni yuklaş
                </button>
                <button type="button" onClick={() => void sendToPrint()}
                  className="h-11 px-5 rounded-xl bg-amber-600 text-white text-sm font-semibold hover:bg-amber-700 transition-colors">
                  Baribir bosmaga yuboriş
                </button>
              </div>
            </div>
          ) : (
            <div className={cn('flex flex-wrap items-center gap-4 rounded-2xl border bg-white/95 backdrop-blur px-5 py-4 shadow-lg',
              canSend ? 'border-emerald-200' : 'border-slate-200')}>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-slate-900">Dizayn tayyormi?</p>
                <p id="ready-hint" className="text-sm text-slate-500">
                  {!canSend
                    ? `Muqovaning Corel (.cdr) faylini yuklang — şundan keyin bosmaga yuboriş mumkin${items.length > 1 ? `: ${corelMissing.map((r) => bookName(r.item)).join(', ')}` : ''}`
                    : pdfMissing.length ? 'Muqova yuklangan · içki blok PDF hali almaştirilmagan' : 'Muqova va içki blok PDF yuklangan'}
                </p>
                {sendError && <p role="alert" className="mt-1 text-sm font-medium text-rose-700">{sendError}</p>}
              </div>
              <button type="button" onClick={onReadyClick} disabled={!canSend || sendState === 'sending'} aria-describedby="ready-hint"
                className="h-14 min-w-[calc(220*var(--px))] px-8 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-base font-semibold inline-flex items-center justify-center gap-2.5 shadow-sm transition-colors disabled:opacity-70 disabled:bg-slate-300 disabled:hover:bg-slate-300 disabled:text-slate-600 disabled:shadow-none disabled:cursor-not-allowed">
                {sendState === 'sending'
                  ? <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                  : <CheckCircle2 className="w-5 h-5" aria-hidden="true" />}
                {sendState === 'sending' ? 'Yuborilmoqda…' : 'Tayyor — bosmaga'}
                {sendState !== 'sending' && <Printer className="w-5 h-5 opacity-80" aria-hidden="true" />}
              </button>
            </div>
          )}
        </section>
      )}
      </div>
      {/* Dizayn chati: keng ekranda o'ng chetga yopishgan panel, ochilib-yopilishi silliq (components/design/ChatDock.tsx) */}
      {chatDock}
    </div>
  )
}
