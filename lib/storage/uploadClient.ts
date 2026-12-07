'use client'

// Brauzerdan R2 ga to'g'ridan-to'g'ri yuklash. Fayl baytlari Next.js serverdan o'tmaydi.
// Katta fayllar bo'laklarga bo'linadi; har bir bo'lak tarmoq uzilsa qayta yuboriladi.

import { innerPreviewName, makeCoverPreviews, makePdfPagePreview, makeRemotePdfPagePreview } from './coverPreview'

export type UploadKind = 'pdf' | 'cover' | 'approval' | 'photo' | 'design' | 'other' | 'preview' | 'chat'

export type UploadOptions = {
  orderId: string
  kind: UploadKind
  /** Fayl qaysi kitobga tegishli (order_items.id) — ko'p kitobli buyurtmalar uchun */
  orderItemId?: string
  onProgress?: (loaded: number, total: number) => void
  signal?: AbortSignal
}

const PART_RETRIES = 4
const PARALLEL_PARTS = 3

/** Fayl diskdan o'qilmayapti (tanlangandan keyin o'zgargan, boshqa dasturda yozilayotgan yoki bulutdagi "joy egallovchi"):
 *  qayta urinish foyda bermaydi — foydalanuvchi faylni qayta tanlashi kerak */
export const FILE_UNREADABLE_MSG = "Faylni öqib bölmadi — u tanlangandan keyin özgargan yoki boşqa dasturda oçiq. Faylni saqlab yoping va qayta tanlang"

class UploadError extends Error {
  constructor(message: string, public retryable = true) { super(message) }
}

/** Fayl (yoki uning bo'lagi) brauzerda o'qilishini tekshiradi: boshi va oxiridan 1 bayt */
async function readable(blob: Blob): Promise<boolean> {
  if (blob.size === 0) return true
  try {
    await blob.slice(0, 1).arrayBuffer()
    await blob.slice(blob.size - 1).arrayBuffer()
    return true
  } catch {
    return false
  }
}

/** Yuklash nima uchun to'xtaganini serverga (Tarix → "Fayl yuklanmadi") yozadi. Xato bo'lsa — jim */
function reportFailure(info: Record<string, unknown>) {
  try {
    const nav = typeof navigator !== 'undefined' ? navigator : null
    void fetch('/api/files/upload-abort', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({ ...info, online: nav?.onLine ?? null, ua: nav?.userAgent?.slice(0, 160) ?? null }),
    }).catch(() => {})
  } catch { /* e'tiborsiz */ }
}

async function api<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json?.error || `${path}: HTTP ${res.status}`)
  return json as T
}

function putBlob(
  url: string,
  blob: Blob,
  contentType: string | null,
  onProgress: (loaded: number) => void,
  signal?: AbortSignal
): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    if (contentType) xhr.setRequestHeader('Content-Type', contentType)
    xhr.upload.onprogress = (e) => onProgress(e.loaded)
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve(xhr.getResponseHeader('ETag'))
        : reject(new UploadError(`R2 PUT HTTP ${xhr.status}${xhr.responseText ? `: ${xhr.responseText.replace(/\s+/g, ' ').slice(0, 160)}` : ''}`))
    // Brauzer faylni o'qiy olmasa ham "tarmoq xatosi" beradi — ikkalasini ajratamiz (fayl xatosi qayta urinilmaydi)
    xhr.onerror = () => {
      void readable(blob).then((ok) => reject(ok
        ? new UploadError("Tarmoq xatosi (R2 ga ulanib bölmadi — internetni tekşiring)")
        : new UploadError(FILE_UNREADABLE_MSG, false)))
    }
    xhr.onabort = () => reject(new DOMException('Bekor qilindi', 'AbortError'))
    signal?.addEventListener('abort', () => xhr.abort(), { once: true })
    xhr.send(blob)
  })
}

async function withRetry<T>(fn: () => Promise<T>, signal?: AbortSignal, onAttempt?: (n: number) => void): Promise<T> {
  let lastErr: unknown
  for (let attempt = 1; attempt <= PART_RETRIES; attempt++) {
    if (signal?.aborted) throw new DOMException('Bekor qilindi', 'AbortError')
    onAttempt?.(attempt)
    try {
      return await fn()
    } catch (e) {
      if ((e as any)?.name === 'AbortError') throw e
      if (e instanceof UploadError && !e.retryable) throw e
      lastErr = e
      if (attempt < PART_RETRIES) await new Promise((r) => setTimeout(r, 1000 * 2 ** (attempt - 1)))
    }
  }
  throw lastErr
}

type InitResponse =
  | { fileId: string; mode: 'single'; url: string }
  | { fileId: string; mode: 'multipart'; partSize: number; parts: { partNumber: number; url: string }[] }

/**
 * Faylni buyurtmaga yuklaydi va order_files yozuvining id sini qaytaradi.
 * Muqova (kind 'cover') yuklansa, undan Kanban kartasi uchun kichik rasm ham yasab yuklanadi
 * (.cdr ichidagi thumbnail yoki PDF 1-sahifasi). Rasm chiqmasa — jim o'tib ketadi.
 */
export async function uploadOrderFile(file: File, opts: UploadOptions): Promise<string> {
  const fileId = await uploadOne(file, opts)
  // Kartadagi rasm: muqova (istalgan format) yoki dizaynerning CorelDRAW fayli (dizayn/tasdiqlash bosqichida).
  // Boshqa dizayn fayllari (logo, audio, namuna) kartadagi rasmni almashtirmaydi. Eng yangisi ko'rsatiladi.
  const isCorel = /\.cdr$/i.test(file.name)
  if (opts.kind === 'cover' || ((opts.kind === 'design' || opts.kind === 'approval') && isCorel)) {
    // Fonda: muqova yuklanishi tugagani bilanoq javob qaytadi, rasm keyin o'zi qo'shiladi
    void (async () => {
      try {
        const { small, hd } = await makeCoverPreviews(file)
        if (!small && !hd) return
        const base = file.name.replace(/\.[^.]+$/, '')
        const put = (blob: Blob, name: string) =>
          uploadOne(new File([blob], name, { type: 'image/jpeg' }), { orderId: opts.orderId, orderItemId: opts.orderItemId, kind: 'preview' })
        // Tiniq (dizayner kartasi) va kichik (Kanban kartasi — "-hd" bo'lmagan eng yangisi) rasmlar
        await Promise.all([
          hd ? put(hd, `${base}-preview-hd.jpg`) : null,
          small ? put(small, `${base}-preview.jpg`) : null,
        ])
        // Kanban taxtasi rasmni darhol ko'rsatsin
        window.dispatchEvent(new CustomEvent('cover-preview-updated', { detail: { orderId: opts.orderId } }))
      } catch {
        /* rasm ixtiyoriy — muqova fayli baribir yuklandi */
      }
    })()
  }
  // Ichki blok PDF — 1-betining rasmi (Bosma PDF, 1-qirqiş, Tikiş kartalarida). Fonda, xato bo'lsa jim
  if (opts.kind === 'pdf' && /\.pdf$/i.test(file.name)) {
    void (async () => {
      try {
        const blob = await makePdfPagePreview(file)
        if (!blob) return
        await uploadOne(new File([blob], innerPreviewName(file.name), { type: 'image/jpeg' }), { orderId: opts.orderId, orderItemId: opts.orderItemId, kind: 'preview' })
        window.dispatchEvent(new CustomEvent('cover-preview-updated', { detail: { orderId: opts.orderId } }))
      } catch {
        /* rasm ixtiyoriy */
      }
    })()
  }
  return fileId
}

/**
 * Ichki blok rasmi hali yo'q buyurtma uchun (oldin yuklangan PDF): serverdagi PDF'ning 1-betidan yasab yuklaydi.
 * true — rasm qo'shildi.
 */
export async function backfillInnerPreview(orderId: string, pdf: { id: string; file_name: string; size_bytes: number | null }): Promise<boolean> {
  if (!pdf.size_bytes) return false
  // Boshqa kompyuter (yoki vkladka) allaqachon yasagan bo'lsa — takrorlanmasin (yasashdan oldin va yuklashdan oldin tekshiriladi)
  const exists = async () => (await listR2OrderFiles(orderId, 'preview')).some((f) => /-page1\.jpg$/i.test(f.name))
  if (await exists()) return false
  const r = await fetch(`/api/files/${pdf.id}?inline=1&json=1`, { cache: 'no-store' })
  if (!r.ok) return false
  const { url } = await r.json()
  const blob = await makeRemotePdfPagePreview(url, Number(pdf.size_bytes))
  if (!blob || await exists()) return false
  await uploadOne(new File([blob], innerPreviewName(pdf.file_name), { type: 'image/jpeg' }), { orderId, kind: 'preview' })
  return true
}

async function uploadOne(file: File, opts: UploadOptions): Promise<string> {
  const contentType = file.type || 'application/octet-stream'
  const base = { orderId: opts.orderId, kind: opts.kind, fileName: file.name, size: file.size }
  // Fayl o'qilmasa — serverga so'rov ham yubormaymiz, darhol aniq xabar (2026-11-30: ORD-104 da 4 marta "Saqlaş")
  if (!(await readable(file))) {
    reportFailure({ ...base, stage: 'read', reason: FILE_UNREADABLE_MSG })
    throw new UploadError(FILE_UNREADABLE_MSG, false)
  }
  let init: InitResponse
  try {
    init = await api<InitResponse>('/api/files/upload-init', {
      orderId: opts.orderId,
      kind: opts.kind,
      orderItemId: opts.orderItemId,
      fileName: file.name,
      contentType,
      size: file.size,
    })
  } catch (e: any) {
    reportFailure({ ...base, stage: 'init', reason: e?.message || String(e) })
    throw e
  }

  // Xato bo'lsa Tarixga: qaysi bosqich/bo'lak, nechanchi urinish, qancha yuklangan, qancha vaqt o'tgan
  const t0 = Date.now()
  let stage = 'put'
  let failedPart: number | null = null
  let attempts = 0
  let loadedNow = 0
  try {
    if (init.mode === 'single') {
      await withRetry(
        () => putBlob(init.url, file, contentType, (l) => { loadedNow = l; opts.onProgress?.(l, file.size) }, opts.signal),
        opts.signal,
        (n) => { attempts = n }
      )
      stage = 'complete'
      await api('/api/files/upload-complete', { fileId: init.fileId })
      return init.fileId
    }

    const loadedByPart = new Map<number, number>()
    const report = () => {
      let sum = 0
      loadedByPart.forEach((v) => (sum += v))
      loadedNow = sum
      opts.onProgress?.(sum, file.size)
    }
    const done: { partNumber: number; etag: string }[] = []
    const queue = [...init.parts]

    const worker = async () => {
      while (queue.length) {
        const part = queue.shift()!
        const start = (part.partNumber - 1) * init.partSize
        const blob = file.slice(start, Math.min(start + init.partSize, file.size))
        let tries = 0
        try {
          const etag = await withRetry(
            () =>
              putBlob(
                part.url,
                blob,
                null,
                (l) => {
                  loadedByPart.set(part.partNumber, l)
                  report()
                },
                opts.signal
              ),
            opts.signal,
            (n) => { tries = n }
          )
          if (!etag) throw new UploadError("R2 ETag qaytarmadi (bucket CORS'da ExposeHeaders: ETag kerak)", false)
          done.push({ partNumber: part.partNumber, etag })
        } catch (e) {
          if (failedPart == null) { failedPart = part.partNumber; attempts = tries }
          throw e
        }
      }
    }

    await Promise.all(Array.from({ length: Math.min(PARALLEL_PARTS, init.parts.length) }, worker))
    stage = 'complete'
    await api('/api/files/upload-complete', { fileId: init.fileId, parts: done })
    return init.fileId
  } catch (e: any) {
    const cancelled = e?.name === 'AbortError'
    await api('/api/files/upload-abort', {
      fileId: init.fileId,
      ...base,
      stage: cancelled ? 'cancelled' : stage,
      reason: cancelled ? 'Foydalanuvçi bekor qildi' : (e?.message || String(e)),
      mode: init.mode,
      part: failedPart,
      parts: init.mode === 'multipart' ? init.parts.length : 1,
      attempts,
      loaded: loadedNow,
      seconds: Math.round((Date.now() - t0) / 1000),
      online: typeof navigator !== 'undefined' ? navigator.onLine : null,
      ua: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 160) : null,
    }).catch(() => {})
    throw e
  }
}

export function fileDownloadUrl(fileId: string, inline = false) {
  return `/api/files/${fileId}${inline ? '?inline=1' : ''}`
}

export type R2OrderFile = {
  id: string
  name: string
  kind: UploadKind
  contentType: string | null
  /** Brauzerda ochish (PDF/rasm) yoki yuklab olish uchun ilova ichidagi havola */
  url: string
  /** Qaysi kitobga tegishli (bo'lmasa — butun buyurtmaga) */
  orderItemId?: string | null
  uploadedAt?: string | null
  sizeBytes?: number | null
}

/** Buyurtmaning R2 dagi fayllari (eng yangisi birinchi). Xato bo'lsa — bo'sh ro'yxat. */
export async function listR2OrderFiles(orderId: string, kind?: UploadKind): Promise<R2OrderFile[]> {
  try {
    const res = await fetch(`/api/files?orderId=${orderId}${kind ? `&kind=${kind}` : ''}`, { cache: 'no-store' })
    if (!res.ok) return []
    const json = await res.json()
    return (json.files || []).map((f: any) => {
      const viewable = Boolean(f.content_type && (f.content_type === 'application/pdf' || f.content_type.startsWith('image/')))
      return {
        id: f.id,
        name: f.file_name,
        kind: f.kind,
        contentType: f.content_type,
        url: f.inline_url || fileDownloadUrl(f.id, viewable),
        orderItemId: f.order_item_id ?? null,
        uploadedAt: f.uploaded_at ?? null,
        sizeBytes: f.size_bytes ?? null,
      }
    })
  } catch {
    return []
  }
}

/** Faylni yuklab olishni boshlaydi (server R2 ga 5 daqiqalik havola bilan yo'naltiradi). */
export function triggerFileDownload(fileId: string) {
  const a = document.createElement('a')
  a.href = fileDownloadUrl(fileId)
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
}
