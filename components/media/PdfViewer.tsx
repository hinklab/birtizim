'use client'

/**
 * Sayt ichidagi PDF ko'ruvchi (pdf.js). Audio/video pleyer kabi — fayl brauzerning yangi oynasida emas,
 * shu sahifaning o'zida ochiladi. Sahifalar faqat ko'rinishga kelganda chiziladi (katta PDF ham tez ochiladi).
 * Kompyuterdan tanlangan (hali yuklanmagan) fayl uchun ham ishlaydi: `src` — blob: yoki /api/files/... havola.
 */
import { closePdf } from '@/lib/pdf/closePdf'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Download, FileText, Loader2, Minus, Plus, X } from 'lucide-react'
import { loadPdfJs } from '@/lib/pdf/loadPdfJs'
import { openLocalPdf } from '@/lib/pdf/openLocalPdf'
import { openRemotePdf, siteFileId } from '@/lib/pdf/openRemotePdf'

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3]

export function PdfViewer({ src, file, title, downloadUrl, onClose }: {
  /** Saytdagi fayl havolasi (/api/files/...) yoki blob: havola */
  src?: string
  /** Kompyuterdan tanlangan, hali yuklanmagan fayl — faqat kerakli bo'laklari o'qiladi (katta kitob PDF'i ham tez ochiladi) */
  file?: File
  title: string
  /** Yuklab olish tugmasi uchun (bo'lmasa tugma chiqmaydi) */
  downloadUrl?: string
  onClose: () => void
}) {
  const [doc, setDoc] = useState<any>(null)
  const [error, setError] = useState('')
  // Uzoq ochilayotganda — xato emas, faqat yumşoq izoh (yuklanish davom etadi)
  const [slow, setSlow] = useState(false)
  // 1-bet çizilmaguncha qolgan betlar navbatda turadi — birinçi bet tezroq çiqadi
  const [firstShown, setFirstShown] = useState(false)
  const [pages, setPages] = useState(0)
  const [current, setCurrent] = useState(1)
  const [zoomIdx, setZoomIdx] = useState(2) // 100%
  const [baseSize, setBaseSize] = useState<{ w: number; h: number } | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const zoom = ZOOMS[zoomIdx]

  // Hujjatni ochish
  useEffect(() => {
    let cancelled = false
    let task: any = null
    setError('')
    setSlow(false)
    setFirstShown(false)
    setDoc(null)
    // Har ochilish — o'z yuklash vazifasi; yopilganda (yoki dev'da effekt qayta ishlaganda) aynan o'sha to'xtatiladi
    let localDoc: any = null
    const remoteId = !file && src ? siteFileId(src) : null
    const opening: Promise<any> = file
      // blob: havolada pdf.js butun faylni xotiraga o'qiydi — 200+ MB kitob PDF'ida brauzer qotib, ko'ruvchi ochilmasdi
      ? openLocalPdf(file).then((d) => { localDoc = d; if (cancelled) { void closePdf(d); return null } return d })
      // Saytdagi fayl: butun faylni kutmasdan, faqat kerakli bo'laklar (Range) — 1-bet darhol çiqadi
      : remoteId
      ? openRemotePdf(remoteId, () => cancelled).then((d) => { localDoc = d; if (cancelled && d) { void closePdf(d); return null } return d })
      : loadPdfJs().then((pdfjs) => {
        if (cancelled || !src) return null
        task = pdfjs.getDocument({ url: src, isEvalSupported: false, disableRange: true, disableStream: true })
        return task.promise
      })
    opening
      .then(async (d: any) => {
        if (!d || cancelled) return
        const first = await d.getPage(1)
        const vp = first.getViewport({ scale: 1 })
        if (cancelled) return
        setBaseSize({ w: vp.width, h: vp.height })
        setPages(d.numPages)
        setError('')
        setSlow(false)
        setDoc(d)
      })
      .catch((e: any) => {
        if (cancelled) return
        const msg = String(e?.name || '') === 'InvalidPDFException' ? 'fayl buzilgan yoki PDF emas' : (e?.message || 'nomaʼlum xato')
        setError(msg)
      })
    // Uzoq ochilsa — xato EMAS (oldin 25 soniyada "buzilgan bölişi mumkin" deb, hatto ochilib bölgan PDF'ni ham
    // yopib qöyardi). Endi faqat yumşoq izoh, yuklanish davom etadi; haqiqiy xato bölsa yuqoridagi catch körsatadi
    const slowTimer = setTimeout(() => { if (!cancelled) setSlow(true) }, 15_000)
    opening.finally(() => clearTimeout(slowTimer)).catch(() => {})
    return () => { cancelled = true; clearTimeout(slowTimer); task?.destroy?.(); if (localDoc) void closePdf(localDoc) }
  }, [src, file])

  // Esc — yopish; sahifa orqasi aylanmasin
  useEffect(() => {
    // Capture + preventDefault: ko'ruvchi oyna (Modal) ichidan ochilganda Esc faqat ko'ruvchini yopadi
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); onClose() } }
    window.addEventListener('keydown', onKey, true)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey, true); document.body.style.overflow = prev }
  }, [onClose])

  // Ctrl + g'ildirak (va sensorli panelda "chimchilash") — brauzer sahifasini emas, PDF'ni kattalashtiradi.
  // Ctrl + "+" / "-" / "0" ham shu. Listener passive emas, aks holda brauzer zoomini to'xtatib bo'lmaydi.
  useEffect(() => {
    let acc = 0
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return
      e.preventDefault()
      acc += e.deltaY
      // Sensorli panel juda ko'p mayda hodisa yuboradi — yig'ilgan miqdor yetganda bir pog'ona
      if (Math.abs(acc) < 40) return
      const dir = acc < 0 ? 1 : -1
      acc = 0
      setZoomIdx((i) => Math.max(0, Math.min(ZOOMS.length - 1, i + dir)))
    }
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey) return
      if (e.key === '+' || e.key === '=') { e.preventDefault(); setZoomIdx((i) => Math.min(ZOOMS.length - 1, i + 1)) }
      else if (e.key === '-') { e.preventDefault(); setZoomIdx((i) => Math.max(0, i - 1)) }
      else if (e.key === '0') { e.preventDefault(); setZoomIdx(2) }
    }
    window.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('wheel', onWheel)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  const onVisible = useCallback((n: number) => setCurrent(n), [])
  const markFirst = useCallback(() => setFirstShown(true), [])

  const fitWidth = () => {
    const el = scrollRef.current
    if (!el || !baseSize) return
    const target = (el.clientWidth - 48) / baseSize.w
    let best = 0
    ZOOMS.forEach((z, i) => { if (z <= target) best = i })
    setZoomIdx(best)
  }

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`${title} — PDF`} className="fixed inset-0 z-[200] flex flex-col bg-slate-800">
      {/* Yuqori panel */}
      <div className="flex items-center gap-3 px-4 h-14 bg-slate-900 text-white border-b border-white/10 shrink-0">
        <FileText className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
        <p className="min-w-0 flex-1 text-sm font-medium truncate" title={title}>{title}</p>
        {pages > 0 && <span className="text-sm text-slate-300 tabular-nums shrink-0">{current} / {pages}</span>}
        <div className="flex items-center gap-1 shrink-0">
          <button type="button" onClick={() => setZoomIdx((i) => Math.max(0, i - 1))} disabled={zoomIdx === 0}
            aria-label="Kiçraytiriş" className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-white/10 disabled:opacity-40">
            <Minus className="w-4 h-4" />
          </button>
          <button type="button" onClick={fitWidth} title="Kenglikka moslaş"
            className="h-9 px-2 rounded-lg text-sm tabular-nums hover:bg-white/10 min-w-[calc(56*var(--px))]">{Math.round(zoom * 100)}%</button>
          <button type="button" onClick={() => setZoomIdx((i) => Math.min(ZOOMS.length - 1, i + 1))} disabled={zoomIdx === ZOOMS.length - 1}
            aria-label="Kattalaştiriş" className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-white/10 disabled:opacity-40">
            <Plus className="w-4 h-4" />
          </button>
        </div>
        {downloadUrl && (
          <a href={downloadUrl} download={title} aria-label="Yuklab oliş" title="Yuklab oliş"
            className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-white/10 shrink-0">
            <Download className="w-4 h-4" />
          </a>
        )}
        <button type="button" onClick={onClose} aria-label="Yopiş"
          className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-white/10 shrink-0">
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Sahifalar */}
      <div ref={scrollRef} className="flex-1 overflow-auto py-6 px-6" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
        {error ? (
          <p role="alert" className="mt-20 text-center text-sm text-rose-300">PDF ochilmadi: {error}</p>
        ) : !doc || !baseSize ? (
          <div className="mt-20 flex flex-col items-center gap-3 text-slate-300">
            <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" />
            <p className="text-sm">PDF yuklanmoqda...</p>
            {slow && <p className="text-xs text-slate-400 max-w-xs text-center">Fayl katta yoki internet sekin — kutib turing, yuklanish davom etmoqda</p>}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4">
            {Array.from({ length: pages }, (_, i) => (
              <PdfPage key={i + 1} doc={doc} n={i + 1} zoom={zoom} base={baseSize} root={scrollRef} onVisible={onVisible}
                ready={i === 0 || firstShown} onRendered={i === 0 ? markFirst : undefined} />
            ))}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}

/** Bitta sahifa: ko'rinishga yaqinlashganda chiziladi, zoom o'zgarsa qayta chiziladi */
function PdfPage({ doc, n, zoom, base, root, onVisible, ready, onRendered }: {
  doc: any
  n: number
  zoom: number
  base: { w: number; h: number }
  root: React.RefObject<HTMLDivElement>
  onVisible: (n: number) => void
  /** false — 1-bet hali çizilmagan, bu bet navbatda kutadi */
  ready: boolean
  onRendered?: () => void
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [near, setNear] = useState(n === 1)
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) {
        if (en.isIntersecting) setNear(true)
        if (en.intersectionRatio > 0.4) onVisible(n)
      }
    }, { root: root.current, rootMargin: '600px 0px', threshold: [0, 0.4] })
    io.observe(el)
    return () => io.disconnect()
  }, [n, root, onVisible])

  useEffect(() => {
    if (!near || !ready) return
    let task: any = null
    let cancelled = false
    doc.getPage(n).then((page: any) => {
      if (cancelled) return
      const vp = page.getViewport({ scale: zoom })
      setSize({ w: vp.width, h: vp.height })
      const canvas = canvasRef.current
      if (!canvas) return
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.floor(vp.width * dpr)
      canvas.height = Math.floor(vp.height * dpr)
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      task = page.render({ canvasContext: ctx, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined })
      // Çizilmasa ham navbat oçiladi — 1-bet xatosi qolgan betlarni tösib qolmasin
      task.promise.then(() => { if (!cancelled) onRendered?.() }, (e: any) => { if (!cancelled && e?.name !== 'RenderingCancelledException') onRendered?.() })
    }).catch(() => { if (!cancelled) { setFailed(true); onRendered?.() } })
    return () => { cancelled = true; task?.cancel?.() }
  }, [near, ready, doc, n, zoom, onRendered])

  const w = size?.w ?? base.w * zoom
  const h = size?.h ?? base.h * zoom
  return (
    <div ref={boxRef} className="bg-white shadow-lg shrink-0" style={{ width: w, height: h }} aria-label={`${n}-sahifa`}>
      {failed
        ? <p className="p-6 text-center text-sm text-slate-500">Bu bet yuklanmadi — internetni tekşirib, oynani qayta oçing</p>
        : near && <canvas ref={canvasRef} style={{ width: w, height: h, display: 'block' }} />}
    </div>
  )
}
