// PDF 1-betining kichik rasmi — FON OQIMIDA (2026-12-22). lib/pdf/previewWorker.ts shu faylni ishga tushiradi.
//
// Nega: skanerlangan kitob PDF'ida 1-bet — bitta ulkan rasm (masalan 4960×7016). pdf.js uni asosiy oqimda kichraytirardi
// va sahifa 0,2–0,9 s qotardi (diagnostika, 22.12: fayl yuklangan daqiqada dizayn sahifasida 857 va 944 ms).
// Bu yerda hammasi fon oqimida: pdf.js'ning o'z ishchisi ichma-ich ishga tushadi, rasm OffscreenCanvas'ga chiziladi.
// Biror narsa qo'llanmasa yoki xato bo'lsa — { ok: false } qaytadi va chaqiruvchi eski (asosiy oqimdagi) usulga o'tadi.
import * as pdfjs from './pdf.min.mjs'

let pdfWorker = null
function worker() {
  if (!pdfWorker) pdfWorker = new pdfjs.PDFWorker({ port: new Worker(new URL('./pdf.worker.min.mjs', import.meta.url), { type: 'module' }) })
  return pdfWorker
}
// pdf.js oraliq kanvaslarni `document.createElement('canvas')` bilan yaratadi — fon oqimida uning o'rniga OffscreenCanvas.
// Boshqa element so'ralsa (SVG filtr) — xato: bunday PDF eski usul bilan chiziladi.
const fakeDocument = {
  createElement(name) {
    if (name !== 'canvas') throw new Error(`fon oqimida «${name}» elementi yo'q`)
    return new OffscreenCanvas(1, 1)
  },
  fonts: self.fonts,
}

async function openRange(size, head, read) {
  const transport = new pdfjs.PDFDataRangeTransport(size, head)
  transport.requestDataRange = (begin, end) => {
    read(begin, end).then((buf) => transport.onDataRange(begin, new Uint8Array(buf))).catch(() => { /* pdf.js o'zi xato beradi */ })
  }
  return pdfjs.getDocument({
    range: transport, length: size, worker: worker(), ownerDocument: fakeDocument,
    disableAutoFetch: true, disableStream: true, isEvalSupported: false, useSystemFonts: false,
  }).promise
}

self.onmessage = async (e) => {
  const { id, file, url, size, width, quality } = e.data || {}
  if (!id) return
  let doc = null
  try {
    const headEnd = Math.min(file ? file.size : size, 256 * 1024)
    if (file) {
      const head = new Uint8Array(await file.slice(0, headEnd).arrayBuffer())
      doc = await openRange(file.size, head, (b, en) => file.slice(b, en).arrayBuffer())
    } else {
      const range = (b, en) => fetch(url, { headers: { Range: `bytes=${b}-${en - 1}` } }).then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.arrayBuffer()
      })
      doc = await openRange(size, new Uint8Array(await range(0, headEnd)), range)
    }
    const page = await doc.getPage(1)
    const base = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: width / base.width })
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(viewport.width)), Math.max(1, Math.round(viewport.height)))
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvasContext: ctx, viewport }).promise
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: quality || 0.85 })
    self.postMessage({ id, ok: true, blob })
  } catch (err) {
    self.postMessage({ id, ok: false, error: String((err && err.message) || err).slice(0, 300) })
  } finally {
    try { if (doc && doc.loadingTask) await doc.loadingTask.destroy() } catch { /* yopishdagi xato natijaga ta'sir qilmaydi */ }
  }
}
