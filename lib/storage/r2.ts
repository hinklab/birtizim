import { createHash, createHmac } from 'node:crypto'

// Cloudflare R2 (S3-compatible) — tashqi kutubxonasiz, AWS Signature V4 bilan.
// Fayl baytlari hech qachon Next.js server orqali o'tmaydi: brauzer imzolangan URL orqali
// to'g'ridan-to'g'ri R2 ga yuklaydi / yuklab oladi (Vercel so'rov tanasi ~4.5 MB bilan cheklangan).
// Faqat serverda import qiling (maxfiy kalitlar process.env dan o'qiladi).

/** Shu hajmdan katta fayllar bo'laklab (multipart) yuklanadi. */
export const MULTIPART_THRESHOLD = 50 * 1024 * 1024 // 50 MB
/** Har bir bo'lak hajmi (oxirgisidan tashqari hammasi bir xil, min 5 MB). */
export const PART_SIZE = 25 * 1024 * 1024 // 25 MB
/** Bitta fayl uchun yuqori chegara. */
export const MAX_FILE_SIZE = 10 * 1024 * 1024 * 1024 // 10 GB

const UPLOAD_URL_TTL = 60 * 60 // 1 soat — katta fayllar sekin internetda ham ulguradi
const DOWNLOAD_URL_TTL = 5 * 60 // 5 daqiqa
const REGION = 'auto'
const SERVICE = 's3'

type Config = { accountId: string; accessKeyId: string; secretAccessKey: string; bucket: string; host: string }

function config(): Config {
  const accountId = process.env.R2_ACCOUNT_ID
  const accessKeyId = process.env.R2_ACCESS_KEY_ID
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY
  const bucket = process.env.R2_BUCKET
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) {
    throw new Error('R2 sozlanmagan: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET kerak')
  }
  return { accountId, accessKeyId, secretAccessKey, bucket, host: `${accountId}.r2.cloudflarestorage.com` }
}

// ---------- SigV4 ----------

/** RFC 3986 kodlash (S3 talabi). */
function enc(s: string) {
  return encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())
}

function sha256Hex(data: string | Buffer) {
  return createHash('sha256').update(data).digest('hex')
}

function hmac(key: string | Buffer, data: string) {
  return createHmac('sha256', key).update(data).digest()
}

function amzDates(now = new Date()) {
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '') // 20261119T120000Z
  return { amzDate, date: amzDate.slice(0, 8) }
}

function signingKey(secret: string, date: string) {
  return hmac(hmac(hmac(hmac('AWS4' + secret, date), REGION), SERVICE), 'aws4_request')
}

function canonicalPath(bucket: string, key?: string) {
  return '/' + enc(bucket) + (key ? '/' + key.split('/').map(enc).join('/') : '')
}

function canonicalQuery(params: Record<string, string>) {
  return Object.keys(params)
    .sort()
    .map((k) => `${enc(k)}=${enc(params[k])}`)
    .join('&')
}

/** Imzolangan (presigned) URL — brauzer to'g'ridan-to'g'ri ishlatadi. */
function presign(method: string, key: string, expiresIn: number, extra: Record<string, string> = {}, signedAt?: Date) {
  const c = config()
  const { amzDate, date } = amzDates(signedAt)
  const scope = `${date}/${REGION}/${SERVICE}/aws4_request`
  const params: Record<string, string> = {
    ...extra,
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${c.accessKeyId}/${scope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expiresIn),
    'X-Amz-SignedHeaders': 'host',
  }
  const path = canonicalPath(c.bucket, key)
  const query = canonicalQuery(params)
  const canonical = [method, path, query, `host:${c.host}`, '', 'host', 'UNSIGNED-PAYLOAD'].join('\n')
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonical)].join('\n')
  const signature = createHmac('sha256', signingKey(c.secretAccessKey, date)).update(toSign).digest('hex')
  return `https://${c.host}${path}?${query}&X-Amz-Signature=${signature}`
}

/** Server tomonidan bajariladigan imzolangan so'rov (multipart boshqaruvi, HEAD, DELETE). */
async function signedFetch(
  method: string,
  key: string,
  query: Record<string, string> = {},
  body: string = '',
  extraHeaders: Record<string, string> = {}
) {
  const c = config()
  const { amzDate, date } = amzDates()
  const scope = `${date}/${REGION}/${SERVICE}/aws4_request`
  const payloadHash = sha256Hex(body)
  const headers: Record<string, string> = {
    host: c.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
    ...Object.fromEntries(Object.entries(extraHeaders).map(([k, v]) => [k.toLowerCase(), v])),
  }
  const signedNames = Object.keys(headers).sort()
  const path = canonicalPath(c.bucket, key)
  const qs = canonicalQuery(query)
  const canonical = [
    method,
    path,
    qs,
    ...signedNames.map((h) => `${h}:${String(headers[h]).trim()}`),
    '',
    signedNames.join(';'),
    payloadHash,
  ].join('\n')
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonical)].join('\n')
  const signature = createHmac('sha256', signingKey(c.secretAccessKey, date)).update(toSign).digest('hex')

  const { host: _host, ...sendHeaders } = headers
  sendHeaders.authorization =
    `AWS4-HMAC-SHA256 Credential=${c.accessKeyId}/${scope}, ` +
    `SignedHeaders=${signedNames.join(';')}, Signature=${signature}`

  return fetch(`https://${c.host}${path}${qs ? '?' + qs : ''}`, {
    method,
    headers: sendHeaders,
    body: method === 'GET' || method === 'HEAD' ? undefined : body,
    cache: 'no-store',
  })
}

async function ensureOk(res: Response, what: string) {
  if (res.ok) return
  const text = await res.text().catch(() => '')
  const code = text.match(/<Code>([^<]+)<\/Code>/)?.[1]
  throw new Error(`${what}: HTTP ${res.status}${code ? ` ${code}` : ''}`)
}

function xmlEscape(s: string) {
  return s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!)
}

// ---------- Ommaviy API ----------

/** Fayl nomini R2 kaliti uchun xavfsiz ko'rinishga keltiradi (kengaytma saqlanadi). */
export function safeFileName(name: string) {
  const trimmed = name.trim().replace(/[\\/]+/g, '_')
  const dot = trimmed.lastIndexOf('.')
  const base =
    (dot > 0 ? trimmed.slice(0, dot) : trimmed)
      .normalize('NFKD')
      .replace(/[^\w.\- ]+/g, '')
      .replace(/\s+/g, '_')
      .slice(0, 80) || 'file'
  const ext = dot > 0 ? trimmed.slice(dot + 1).replace(/[^\w]+/g, '').slice(0, 10).toLowerCase() : ''
  return ext ? `${base}.${ext}` : base
}

export function buildOrderFileKey(orderId: string, kind: string, fileId: string, fileName: string) {
  return `orders/${orderId}/${kind}/${fileId}-${safeFileName(fileName)}`
}

/** Bitta PUT bilan yuklash uchun imzolangan URL. */
export function presignPut(key: string) {
  return presign('PUT', key, UPLOAD_URL_TTL)
}

export async function createMultipart(key: string, contentType: string) {
  const res = await signedFetch('POST', key, { uploads: '' }, '', { 'content-type': contentType })
  await ensureOk(res, 'R2 CreateMultipartUpload')
  const uploadId = (await res.text()).match(/<UploadId>([^<]+)<\/UploadId>/)?.[1]
  if (!uploadId) throw new Error('R2 multipart UploadId qaytarmadi')
  return uploadId
}

export function presignParts(key: string, uploadId: string, partCount: number) {
  return Array.from({ length: partCount }, (_, i) => ({
    partNumber: i + 1,
    url: presign('PUT', key, UPLOAD_URL_TTL, { partNumber: String(i + 1), uploadId }),
  }))
}

export async function completeMultipart(
  key: string,
  uploadId: string,
  parts: { partNumber: number; etag: string }[]
) {
  const xml =
    '<CompleteMultipartUpload>' +
    [...parts]
      .sort((a, b) => a.partNumber - b.partNumber)
      .map((p) => `<Part><PartNumber>${p.partNumber}</PartNumber><ETag>${xmlEscape(p.etag)}</ETag></Part>`)
      .join('') +
    '</CompleteMultipartUpload>'
  const res = await signedFetch('POST', key, { uploadId }, xml, { 'content-type': 'application/xml' })
  await ensureOk(res, 'R2 CompleteMultipartUpload')
  // S3 xatoni 200 ichida ham qaytarishi mumkin
  const text = await res.text()
  if (text.includes('<Error>')) throw new Error(`R2 CompleteMultipartUpload: ${text.match(/<Code>([^<]+)/)?.[1]}`)
}

export async function abortMultipart(key: string, uploadId: string) {
  const res = await signedFetch('DELETE', key, { uploadId })
  if (res.status !== 404) await ensureOk(res, 'R2 AbortMultipartUpload')
}

/** Obyekt R2 da bormi va hajmi qancha. Yo'q bo'lsa null. */
export async function headObject(key: string) {
  const res = await signedFetch('HEAD', key)
  if (res.status === 404) return null
  await ensureOk(res, 'R2 HeadObject')
  return {
    size: Number(res.headers.get('content-length') ?? 0),
    contentType: res.headers.get('content-type'),
  }
}

/** Yuklab olish (yoki inline=true bo'lsa brauzerda ochish) uchun qisqa muddatli URL. */
export function presignGet(key: string, downloadName: string, inline = false) {
  const disposition = `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${enc(downloadName)}`
  return presign('GET', key, DOWNLOAD_URL_TTL, { 'response-content-disposition': disposition })
}

/**
 * Brauzerda körsatiş uçun (Kanban muqova rasmlari va h.k.) BARQAROR havola: imzo vaqti joriy soat boşiga yaxlitlanadi,
 * şuning uçun bir soat davomida bir fayl uçun havola bir xil — brauzer rasmni öz keşidan oladi, qayta yuklamaydi.
 * Havola soat boşidan 2 soat amal qiladi (har doim kamida 1 soat qoladi). `freshFor` — havola necha soniya bir xil qoladi.
 */
export function presignInlineStable(key: string, fileName: string, windowHours = 1): { url: string; freshFor: number } {
  // windowHours: havola shuncha soat bir xil qoladi (Kanban kichik rasmlari — 6 soat, HOLAT.md T10).
  // Imzo oyna boshiga yaxlitlanadi va 2 oyna muddat amal qiladi — har doim kamida bir oyna qoladi
  const WINDOW = Math.max(1, windowHours) * 3600_000
  const now = Date.now()
  const windowStart = new Date(Math.floor(now / WINDOW) * WINDOW)
  const disposition = `inline; filename*=UTF-8''${enc(fileName)}`
  const url = presign('GET', key, Math.round((2 * WINDOW) / 1000), {
    'response-content-disposition': disposition,
    // R2 javobiga kesh sarlavhasi: rasm oyna davomida brauzerda saqlanadi (fayl id'si har yuklaşda yangi — eskirmaydi)
    'response-cache-control': `private, max-age=${Math.round(WINDOW / 1000)}`,
  }, windowStart)
  return { url, freshFor: Math.max(0, Math.floor((windowStart.getTime() + WINDOW - now) / 1000)) }
}

/** R2 ichida nusxalash (fayl baytlari serverdan o'tmaydi). Maksimum 5 GB. */
export async function copyObject(sourceKey: string, destKey: string) {
  const c = config()
  const res = await signedFetch('PUT', destKey, {}, '', { 'x-amz-copy-source': canonicalPath(c.bucket, sourceKey) })
  await ensureOk(res, 'R2 CopyObject')
  const text = await res.text()
  if (text.includes('<Error>')) throw new Error(`R2 CopyObject: ${text.match(/<Code>([^<]+)/)?.[1]}`)
}

export async function deleteObject(key: string) {
  const res = await signedFetch('DELETE', key)
  if (res.status !== 404) await ensureOk(res, 'R2 DeleteObject')
}
