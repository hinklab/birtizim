import 'server-only'
import { randomUUID } from 'node:crypto'
import { presignPut } from '@/lib/storage/r2'
import { companyServices } from '@/lib/company/integrations'

// CRM suhbatidagi media (HOLAT.md L24): mijoz yuborgan ovozli xabar, rasm, video, fayl — R2 ga saqlanadi (Instagram va
// Telegram havolalari eskiradi), suhbat xabarida `media` bo'lib turadi, chatda /api/leads/media orqali ko'rsatiladi.
// R2 fayllari abadiy saqlanadi (egasi qarori). Kalit: crm/media/<kanal>/<YYYY-MM>/<uuid>.<kengaytma>

export type ChatMedia = {
  kind: 'audio' | 'image' | 'video' | 'file'
  key: string
  type: string
  name?: string | null
  size?: number
  /** Ovozli xabar davomiyligi (s), ma'lum bo'lsa */
  duration?: number | null
  /** Telegram dumaloq video-xabari */
  note?: boolean
}

const EXT: Record<string, string> = {
  'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/webm': 'webm', 'audio/x-m4a': 'm4a',
  'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm',
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
  'application/pdf': 'pdf',
}

export function mediaKindOf(type: string, voice = false): ChatMedia['kind'] {
  if (voice || type.startsWith('audio/')) return 'audio'
  if (type.startsWith('image/')) return 'image'
  if (type.startsWith('video/')) return 'video'
  return 'file'
}

/** Faylni R2 ga saqlash. `voice` — Instagram ovozli xabari video/mp4 bo'lib keladi, lekin audio sifatida ko'rsatiladi */
export async function saveChatMedia(
  channel: 'telegram' | 'instagram', blob: Blob, type: string,
  opts: { name?: string | null; voice?: boolean; duration?: number | null; note?: boolean } = {},
): Promise<ChatMedia | null> {
  try {
    const ct = (type || 'application/octet-stream').split(';')[0].trim().toLowerCase()
    const fromName = opts.name?.includes('.') ? opts.name.split('.').pop()!.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6) : ''
    const ext = EXT[ct] || fromName || 'bin'
    const key = `crm/media/${channel}/${new Date().toISOString().slice(0, 7)}/${randomUUID()}.${ext}`
    const r = await fetch(presignPut(key), { method: 'PUT', body: blob, headers: { 'content-type': ct } })
    if (!r.ok) { console.error('saveChatMedia R2:', r.status); return null }
    return { kind: mediaKindOf(ct, opts.voice), key, type: ct, name: opts.name ?? null, size: blob.size, duration: opts.duration ?? null, ...(opts.note ? { note: true } : {}) }
  } catch (e: any) {
    console.error('saveChatMedia:', e?.message || e)
    return null
  }
}

/**
 * Ovozni matnga aylantirish (ElevenLabs Speech-to-Text, scribe_v2). Kalit — kompaniyaniki (Sozlamalar → Tashqi ulanishlar).
 * Kalit yo'q yoki xato — null
 */
export async function transcribeBlob(blob: Blob, fileName: string, timeoutMs = 7_000): Promise<string | null> {
  const key = (await companyServices()).elevenlabsKey
  if (!key || blob.size === 0 || blob.size > 25 * 1024 * 1024) return null
  try {
    const form = new FormData()
    form.append('model_id', 'scribe_v2')
    // Shovqin belgilari ("[clicking]", "[background noise]") kerak emas — faqat aytilgan gap
    form.append('tag_audio_events', 'false')
    form.append('file', blob, fileName)
    const t = await fetch('https://api.elevenlabs.io/v1/speech-to-text', {
      method: 'POST', headers: { 'xi-api-key': key }, body: form, signal: AbortSignal.timeout(timeoutMs),
    })
    const j = await t.json().catch(() => null)
    if (!t.ok) { console.error('elevenlabs stt:', t.status, j?.detail?.message || j?.detail || ''); return null }
    // Belgi baribir kelsa — olib tashlanadi; faqat belgidan iborat bo'lsa — matn yo'q
    return String(j?.text || '').replace(/\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim() || null
  } catch (e: any) {
    console.error('transcribeBlob:', e?.message || e)
    return null
  }
}
