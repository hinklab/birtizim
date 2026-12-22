'use client'

import { renderFirstPageInWorker } from '@/lib/pdf/previewWorker'
import { openLocalPdf } from '@/lib/pdf/openLocalPdf'
import { closePdf } from '@/lib/pdf/closePdf'

// Muqova faylidan Kanban kartasi uchun kichik rasm (preview) yasaydi — faqat brauzerda.
//  • .cdr (CorelDRAW X4+): fayl aslida ZIP; ichidagi previews/*.png (Corel saqlaganda yozadigan thumbnail)
//  • .cdr (eski, RIFF): ichidagi DISP bo'lagi — BMP (DIB) thumbnail
//  • .pdf: pdf.js bilan 1-sahifa chiziladi
//  • rasm (png/jpg/webp): o'zi kichraytiriladi
// Natija — kengligi PREVIEW_WIDTH dan oshmaydigan JPEG. Ajratib bo'lmasa null (xato tashlamaydi).

const PREVIEW_WIDTH = 360
/** Dizayner kartasi uchun tiniq rasm kengligi (Kanban kartasi kichik rasmni ishlatadi) */
export const HD_PREVIEW_WIDTH = 1600
const TAIL_BYTES = 256 * 1024 // ZIP markaziy katalogi fayl oxirida

export type CoverPreviews = { small: Blob | null; hd: Blob | null }

/**
 * Kichik (Kanban, ≤360 px) va tiniq (dizayner kartasi, ≤1600 px) rasm.
 * Tiniq rasm faqat manbaning o'zi katta bo'lsa yasaladi: CorelDRAW fayl ichida atigi ~360×256 px rasm
 * saqlaydi — undan kattasini faqat PDF/JPG/PNG eksportdan olish mumkin.
 */
export async function makeCoverPreviews(file: File): Promise<CoverPreviews> {
  try {
    const name = file.name.toLowerCase()
    const head = new Uint8Array(await file.slice(0, 12).arrayBuffer())
    const ascii = String.fromCharCode(...Array.from(head))

    if (name.endsWith('.pdf') || ascii.startsWith('%PDF')) {
      const hd = await renderPdfFirstPage(file, HD_PREVIEW_WIDTH)
      return { hd, small: hd ? await downscale(hd, PREVIEW_WIDTH) : null }
    }
    let source: Blob | null = null
    if (ascii.startsWith('PK')) source = await zipThumbnail(file)
    else if (ascii.startsWith('RIFF') && ascii.slice(8, 11).toUpperCase() === 'CDR') source = await riffThumbnail(file)
    else if (file.type.startsWith('image/')) source = file
    if (!source) return { small: null, hd: null }
    const small = await downscale(source, PREVIEW_WIDTH)
    const bmp = await createImageBitmap(source)
    const big = bmp.width > PREVIEW_WIDTH * 1.5
    bmp.close()
    return { small, hd: big ? await downscale(source, HD_PREVIEW_WIDTH) : null }
  } catch {
    return { small: null, hd: null }
  }
}

/** Faqat kichik rasm (eski chaqiruvlar uchun) */
export async function makeCoverPreview(file: File): Promise<Blob | null> {
  return (await makeCoverPreviews(file)).small
}

// ─── ZIP (CorelDRAW X4+) ─────────────────────────────────────────────────────

async function zipThumbnail(file: File): Promise<Blob | null> {
  const tailStart = Math.max(0, file.size - TAIL_BYTES)
  const tail = new DataView(await file.slice(tailStart).arrayBuffer())

  // End of central directory (EOCD) yozuvini oxirdan qidiramiz
  let eocd = -1
  for (let i = tail.byteLength - 22; i >= 0; i--) {
    if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) return null
  const cdSize = tail.getUint32(eocd + 12, true)
  const cdOffset = tail.getUint32(eocd + 16, true)
  const cd = new DataView(await file.slice(cdOffset, cdOffset + cdSize).arrayBuffer())

  type Entry = { name: string; method: number; compSize: number; localOffset: number }
  const entries: Entry[] = []
  for (let p = 0; p + 46 <= cd.byteLength && cd.getUint32(p, true) === 0x02014b50;) {
    const method = cd.getUint16(p + 10, true)
    const compSize = cd.getUint32(p + 20, true)
    const nameLen = cd.getUint16(p + 28, true)
    const extraLen = cd.getUint16(p + 30, true)
    const commentLen = cd.getUint16(p + 32, true)
    const localOffset = cd.getUint32(p + 42, true)
    const name = new TextDecoder().decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLen))
    entries.push({ name, method, compSize, localOffset })
    p += 46 + nameLen + extraLen + commentLen
  }

  // Corel X5+: "previews/thumbnail.png"; X4: "metadata/thumbnails/thumbnail.bmp";
  // bo'lmasa nomida preview/thumbnail bor eng katta rasm
  const images = entries.filter((e) => /\.(png|jpe?g|bmp)$/i.test(e.name))
  const pick =
    images.find((e) => /previews?\/thumbnail\.(png|jpe?g|bmp)$/i.test(e.name)) ||
    images.find((e) => /thumbnails?\/thumbnail\.(png|jpe?g|bmp)$/i.test(e.name)) ||
    images.filter((e) => /preview|thumbnail/i.test(e.name)).sort((a, b) => b.compSize - a.compSize)[0] ||
    null
  if (!pick || pick.compSize > 20 * 1024 * 1024) return null

  const lh = new DataView(await file.slice(pick.localOffset, pick.localOffset + 30).arrayBuffer())
  if (lh.getUint32(0, true) !== 0x04034b50) return null
  const dataStart = pick.localOffset + 30 + lh.getUint16(26, true) + lh.getUint16(28, true)
  const raw = file.slice(dataStart, dataStart + pick.compSize)
  const type = /\.png$/i.test(pick.name) ? 'image/png' : /\.bmp$/i.test(pick.name) ? 'image/bmp' : 'image/jpeg'

  if (pick.method === 0) return new Blob([raw], { type })
  if (pick.method === 8) {
    const stream = raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))
    return new Blob([await new Response(stream).arrayBuffer()], { type })
  }
  return null
}

// ─── RIFF (eski CorelDRAW) ───────────────────────────────────────────────────

async function riffThumbnail(file: File): Promise<Blob | null> {
  // DISP bo'lagi fayl boshida bo'ladi — birinchi 4 MB yetarli
  const buf = new Uint8Array(await file.slice(0, Math.min(file.size, 4 * 1024 * 1024)).arrayBuffer())
  const dv = new DataView(buf.buffer)
  for (let i = 12; i + 8 < buf.length; i++) {
    if (buf[i] !== 0x44 || buf[i + 1] !== 0x49 || buf[i + 2] !== 0x53 || buf[i + 3] !== 0x50) continue // "DISP"
    const size = dv.getUint32(i + 4, true)
    const data = buf.subarray(i + 8, Math.min(buf.length, i + 8 + size))
    // DIB sarlavhasi (BITMAPINFOHEADER = 40) bo'lagi boshida yoki 4 baytdan keyin
    for (const off of [0, 4]) {
      if (data.length > off + 40 && new DataView(data.buffer, data.byteOffset + off).getUint32(0, true) === 40) {
        return dibToBmp(data.subarray(off))
      }
    }
    return null
  }
  return null
}

/** DIB (BITMAPINFOHEADER + piksellar) oldiga 14 baytlik BMP fayl sarlavhasini qo'shadi */
function dibToBmp(dib: Uint8Array): Blob {
  const h = new DataView(dib.buffer, dib.byteOffset)
  const bitCount = h.getUint16(14, true)
  const clrUsed = h.getUint32(32, true)
  const palette = bitCount <= 8 ? (clrUsed || 1 << bitCount) * 4 : 0
  const header = new ArrayBuffer(14)
  const fh = new DataView(header)
  fh.setUint8(0, 0x42); fh.setUint8(1, 0x4d) // "BM"
  fh.setUint32(2, 14 + dib.length, true)
  fh.setUint32(10, 14 + 40 + palette, true)
  return new Blob([header, dib.slice()], { type: 'image/bmp' })
}

// ─── PDF ─────────────────────────────────────────────────────────────────────

let pdfjsPromise: Promise<any> | null = null
function loadPdfJs() {
  if (!pdfjsPromise) {
    const url = '/pdfjs/pdf.min.mjs'
    pdfjsPromise = import(/* webpackIgnore: true */ url).then((m: any) => {
      m.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs'
      return m
    })
    pdfjsPromise.catch(() => { pdfjsPromise = null })
  }
  return pdfjsPromise
}

async function renderPdfFirstPage(file: File, width: number): Promise<Blob | null> {
  // Avval fon oqimida (sahifa qotmaydi); chiqmasa — pastdagi eski usul (lib/pdf/previewWorker.ts)
  const off = await renderFirstPageInWorker({ file }, width)
  if (off) return off
  try {
    // Faqat kerakli bo'laklar o'qiladi (butun fayl emas) — katta PDF'da kompyuter qotmaydi
    const doc = await openLocalPdf(file)
    try {
      const page = await doc.getPage(1)
      const base = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: width / base.width })
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(viewport.width)
      canvas.height = Math.round(viewport.height)
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      await page.render({ canvasContext: ctx, viewport }).promise
      return await canvasToJpeg(canvas)
    } finally {
      await closePdf(doc)
    }
  } catch {
    return null
  }
}

// ─── Ichki blok (PDF) 1-beti ─────────────────────────────────────────────────

/** Ichki blok rasmi nomi: "<pdf nomi>-page1.jpg" (muqova rasmlaridan ajralib turadi) */
export const innerPreviewName = (pdfName: string) => `${pdfName.replace(/\.[^.]+$/, '')}-page1.jpg`
export const isInnerPreviewName = (name: string) => /-page1\.jpg$/i.test(name)

/** Yuklanayotgan PDF faylning 1-beti — Kanban kartasi uchun kichik rasm */
export async function makePdfPagePreview(file: File): Promise<Blob | null> {
  return renderPdfFirstPage(file, PREVIEW_WIDTH)
}

/**
 * Serverdagi (R2) PDF ning 1-beti. Butun fayl yuklanmaydi: pdf.js so'ragan bo'laklargina olinadi (Range so'rovlari).
 * size — fayl hajmi (bazadan). R2 Content-Range sarlavhasini ko'rsatmagani uchun o'z uzatgichimiz ishlatiladi.
 */
export async function makeRemotePdfPagePreview(url: string, size: number): Promise<Blob | null> {
  const off = await renderFirstPageInWorker({ url, size }, PREVIEW_WIDTH)
  if (off) return off
  try {
    const pdfjs = await loadPdfJs()
    const firstEnd = Math.min(size, 256 * 1024)
    const head = new Uint8Array(await (await fetch(url, { headers: { Range: `bytes=0-${firstEnd - 1}` } })).arrayBuffer())
    const transport = new pdfjs.PDFDataRangeTransport(size, head)
    transport.requestDataRange = (begin: number, end: number) => {
      fetch(url, { headers: { Range: `bytes=${begin}-${end - 1}` } })
        .then((r) => r.arrayBuffer())
        .then((buf) => transport.onDataRange(begin, new Uint8Array(buf)))
        .catch(() => { /* pdf.js o'zi xato beradi */ })
    }
    const doc = await pdfjs.getDocument({ range: transport, length: size, disableAutoFetch: true, disableStream: true, isEvalSupported: false }).promise
    try {
      const page = await doc.getPage(1)
      const base = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: PREVIEW_WIDTH / base.width })
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(viewport.width)
      canvas.height = Math.round(viewport.height)
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      await page.render({ canvasContext: ctx, viewport }).promise
      return await canvasToJpeg(canvas)
    } finally {
      await closePdf(doc)
    }
  } catch {
    return null
  }
}

// ─── Umumiy ──────────────────────────────────────────────────────────────────

async function downscale(blob: Blob, width: number): Promise<Blob | null> {
  const bmp = await createImageBitmap(blob)
  const scale = Math.min(1, width / bmp.width)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bmp.width * scale))
  canvas.height = Math.max(1, Math.round(bmp.height * scale))
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  bmp.close()
  return canvasToJpeg(canvas)
}

function canvasToJpeg(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.85))
}
