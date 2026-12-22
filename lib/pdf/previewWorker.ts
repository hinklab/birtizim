// PDF 1-betining rasmi — fon oqimida (public/pdfjs/page-preview.worker.mjs). Asosiy oqim band bo'lmaydi: skanerlangan
// katta betli kitob PDF'i yuklanganda sahifa 0,2–0,9 s qotardi (2026-12-22 diagnostika).
//
// Natija bo'lmasa (brauzer qo'llamaydi, ichma-ich ishchi ochilmadi, PDF'da fon oqimida chizib bo'lmaydigan narsa bor,
// vaqt tugadi) — null qaytadi; chaqiruvchi (lib/storage/coverPreview.ts) eski, asosiy oqimdagi usul bilan chizadi.

type Source = { file: File } | { url: string; size: number }
type Reply = { id: number; ok: boolean; blob?: Blob; error?: string }

const TIMEOUT_MS = 60_000
/** Shuncha vaqt ish bo'lmasa fon oqimi yopiladi (pdf.js va uning ishchisi xotirani bo'shatadi) */
const IDLE_CLOSE_MS = 30_000

let worker: Worker | null = null
let broken = false
let seq = 0
let idleTimer: ReturnType<typeof setTimeout> | null = null
const waiting = new Map<number, (r: Reply | null) => void>()

function closeWorker() {
  worker?.terminate()
  worker = null
  waiting.forEach((done) => done(null))
  waiting.clear()
}

function getWorker(): Worker | null {
  if (broken || typeof window === 'undefined' || typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return null
  if (worker) return worker
  try {
    const w = new Worker('/pdfjs/page-preview.worker.mjs', { type: 'module' })
    w.onmessage = (e: MessageEvent<Reply>) => {
      const done = waiting.get(e.data?.id)
      if (!done) return
      waiting.delete(e.data.id)
      done(e.data)
    }
    // Fayl yuklanmadi yoki modul ishchisi qo'llanmaydi — shu sahifada qayta urinilmaydi
    w.onerror = () => { broken = true; closeWorker() }
    worker = w
    return w
  } catch {
    broken = true
    return null
  }
}

export function renderFirstPageInWorker(src: Source, width: number, quality = 0.85): Promise<Blob | null> {
  const w = getWorker()
  if (!w) return Promise.resolve(null)
  if (idleTimer) { clearTimeout(idleTimer); idleTimer = null }
  const id = ++seq
  return new Promise<Blob | null>((resolve) => {
    const timer = setTimeout(() => { waiting.delete(id); resolve(null) }, TIMEOUT_MS)
    waiting.set(id, (r) => {
      clearTimeout(timer)
      if (r && !r.ok && r.error) console.warn('PDF rasmi fon oqimida chiqmadi — eski usul:', r.error)
      resolve(r?.ok && r.blob && r.blob.size > 0 ? r.blob : null)
    })
    try {
      w.postMessage({ id, width, quality, ...src })
    } catch {
      waiting.delete(id); clearTimeout(timer); resolve(null)
    }
  }).finally(() => {
    if (!waiting.size && !idleTimer) idleTimer = setTimeout(() => { idleTimer = null; if (!waiting.size) closeWorker() }, IDLE_CLOSE_MS)
  })
}
