// Darslik videosini brauzerdan to'g'ridan-to'g'ri R2 ga yuklash (server faqat imzolangan havola beradi).
// Katta fayl 25 MB lik bo'laklarda, bir vaqtda 3 tadan; bo'lak xato bersa 3 martagacha qayta urinadi.

type Init =
  | { key: string; mode: 'single'; url: string }
  | { key: string; mode: 'multipart'; uploadId: string; partSize: number; parts: { partNumber: number; url: string }[] }

async function call(lessonId: string, body: unknown) {
  const res = await fetch(`/api/hr/lessons/${lessonId}/video`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  const j = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(j?.error || `HTTP ${res.status}`)
  return j
}

function put(url: string, blob: Blob, type: string | null, onProgress: (n: number) => void, signal?: AbortSignal): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    if (type) xhr.setRequestHeader('Content-Type', type)
    xhr.upload.onprogress = (e) => onProgress(e.loaded)
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve(xhr.getResponseHeader('ETag')) : reject(new Error(`R2: HTTP ${xhr.status}`)))
    xhr.onerror = () => reject(new Error("Tarmoq xatosi — internetni tekşiring"))
    xhr.onabort = () => reject(new DOMException('Bekor qilindi', 'AbortError'))
    signal?.addEventListener('abort', () => xhr.abort(), { once: true })
    xhr.send(blob)
  })
}

async function retry<T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  let last: unknown
  for (let i = 0; i < 3; i++) {
    if (signal?.aborted) throw new DOMException('Bekor qilindi', 'AbortError')
    try { return await fn() } catch (e) {
      if ((e as any)?.name === 'AbortError') throw e
      last = e
      await new Promise((r) => setTimeout(r, 1500 * 2 ** i))
    }
  }
  throw last
}

/** Video davomiyligi (soniya) — brauzer faylning boshini o'qib aniqlaydi; aniqlay olmasa null */
export function videoDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const v = document.createElement('video')
    const url = URL.createObjectURL(file)
    const done = (d: number | null) => { URL.revokeObjectURL(url); resolve(d) }
    v.preload = 'metadata'
    v.onloadedmetadata = () => done(Number.isFinite(v.duration) && v.duration > 0 ? v.duration : null)
    v.onerror = () => done(null)
    setTimeout(() => done(null), 8000)
    v.src = url
  })
}

/** Videoni darslikka yuklaydi. onProgress — 0..1 */
export async function uploadLessonVideo(lessonId: string, file: File, onProgress: (p: number) => void, signal?: AbortSignal) {
  const type = file.type || 'video/mp4'
  const duration = await videoDuration(file)
  const init: Init = await call(lessonId, { action: 'init', fileName: file.name, size: file.size, contentType: type })

  if (init.mode === 'single') {
    await retry(() => put(init.url, file, type, (n) => onProgress(n / file.size), signal), signal)
    onProgress(1)
    await call(lessonId, { action: 'complete', key: init.key, duration_s: duration })
    return
  }

  const loaded = new Array(init.parts.length).fill(0)
  const report = () => onProgress(loaded.reduce((a, b) => a + b, 0) / file.size)
  const etags: { partNumber: number; etag: string }[] = []
  let next = 0
  try {
    const worker = async () => {
      while (next < init.parts.length) {
        const p = init.parts[next++]
        const start = (p.partNumber - 1) * init.partSize
        const blob = file.slice(start, Math.min(start + init.partSize, file.size))
        const etag = await retry(() => put(p.url, blob, null, (n) => { loaded[p.partNumber - 1] = n; report() }, signal), signal)
        if (!etag) throw new Error("R2 bo'lak belgisini (ETag) qaytarmadi")
        etags.push({ partNumber: p.partNumber, etag })
      }
    }
    await Promise.all([worker(), worker(), worker()])
  } catch (e) {
    void call(lessonId, { action: 'abort', key: init.key, uploadId: init.uploadId }).catch(() => {})
    throw e
  }
  await call(lessonId, { action: 'complete', key: init.key, uploadId: init.uploadId, parts: etags, duration_s: duration })
  onProgress(1)
}
