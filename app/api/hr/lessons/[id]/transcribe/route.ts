import { NextResponse, type NextRequest } from 'next/server'
import { serviceClient, UUID_RE } from '@/lib/storage/access'
import { presignInlineStable } from '@/lib/storage/r2'
import { companyServices } from '@/lib/company/integrations'
import { forbidden, lessonActor } from '@/lib/hr/lessons'

export const dynamic = 'force-dynamic'
// Uzun video matnga aylanishi 1–3 daqiqa olishi mumkin
export const maxDuration = 300

/**
 * POST — darslik videosini ElevenLabs (Speech-to-Text) orqali matnga aylantiradi va darslikka yozadi (faqat admin).
 * Video serverdan o'tmaydi: ElevenLabs uni R2 dagi vaqtinchalik havoladan o'zi oladi.
 * Kalit — kompaniyaniki (Sozlamalar → Tashqi ulanishlar → ElevenLabs).
 */
export async function POST(_req: NextRequest, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP // Next 15: params — Promise (Tizim 9)
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'Topilmadi' }, { status: 404 })
  const r = await lessonActor()
  if ('error' in r) return r.error
  if (!r.actor.isAdmin) return forbidden()
  const db = serviceClient()
  const { data: lesson } = await db.from('hr_lessons').select('id, video_key').eq('id', params.id).maybeSingle()
  if (!lesson) return NextResponse.json({ error: 'Darslik topilmadi' }, { status: 404 })
  const key = (lesson as any).video_key as string | null
  if (!key) return NextResponse.json({ error: 'Avval video yuklang' }, { status: 400 })

  const apiKey = (await companyServices()).elevenlabsKey
  if (!apiKey) return NextResponse.json({ error: "ElevenLabs kaliti yöq — Sozlamalar → Tashqi ulanishlar'da qöying" }, { status: 400 })

  const form = new FormData()
  form.append('model_id', 'scribe_v2')
  form.append('tag_audio_events', 'false')
  form.append('cloud_storage_url', presignInlineStable(key, key.split('/').pop() || 'video.mp4', 1).url)
  try {
    const res = await fetch('https://api.elevenlabs.io/v1/speech-to-text', {
      method: 'POST', headers: { 'xi-api-key': apiKey }, body: form, signal: AbortSignal.timeout(280_000),
    })
    const j = await res.json().catch(() => null)
    if (!res.ok) {
      const msg = j?.detail?.message || (typeof j?.detail === 'string' ? j.detail : '') || `HTTP ${res.status}`
      return NextResponse.json({ error: `ElevenLabs: ${msg}` }, { status: 502 })
    }
    const text = String(j?.text || '').replace(/\[[^\]]*\]/g, ' ').replace(/[ \t]+/g, ' ').trim()
    if (!text) return NextResponse.json({ error: 'Videoda gap topilmadi' }, { status: 422 })
    await db.from('hr_lessons').update({ transcript: text, updated_at: new Date().toISOString() }).eq('id', params.id)
    return NextResponse.json({ transcript: text })
  } catch (e: any) {
    const timeout = e?.name === 'TimeoutError'
    return NextResponse.json({ error: timeout ? 'ElevenLabs javob bermadi (video juda uzun) — keyinroq qayta urinib köring' : (e?.message || 'Xato') }, { status: 504 })
  }
}
