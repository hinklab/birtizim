import 'server-only'
import { serviceClient, requestCompanyId } from '@/lib/storage/access'
import { matchClient, normalizePhone } from '@/lib/crm/leads'
import { presignPut } from '@/lib/storage/r2'
import type { MzCall } from '@/lib/telephony/moizvonki'
import { integrationConfig } from '@/lib/company/integrations'
import { resolveLine } from '@/lib/telephony/lines'

// Qo'ng'iroqlar (2026-12-12): Moi zvonki qo'ng'irog'i → `calls` jadvali (supabase/birtizim/09_calls.sql).
// Yozuv Moi zvonki serverida 30 kun turadi — darhol Cloudflare R2'ga ko'chiriladi (calls/<kompaniya>/<oy>/<id>.<ext>).
// Raqam bo'yicha lid (oxirgisi) va mijozga bog'lanadi. Bir qo'ng'iroq ikki marta kelsa — bitta qator (ext_id noyob).
// Joriy kompaniya kontekstida chaqiriladi (runAsCompany yoki tizimga kirgan admin so'rovi).

const MAX_RECORDING = 60 * 1024 * 1024 // 60 MB — bundan katta yozuv ko'chirilmaydi (taxminan 1 soatdan uzun suhbat)

const iso = (sec?: number) => (sec && Number(sec) > 0 ? new Date(Number(sec) * 1000).toISOString() : null)

async function findLead(phone: string | null): Promise<string | null> {
  if (!phone) return null
  const db = serviceClient()
  // Avval ochiq (natijasiz) lid, bo'lmasa — eng oxirgisi
  const { data: open } = await db.from('leads').select('id').eq('phone', phone).is('result', null).is('archived_at', null)
    .order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (open) return (open as { id: string }).id
  const { data } = await db.from('leads').select('id').eq('phone', phone).order('created_at', { ascending: false }).limit(1).maybeSingle()
  return (data as { id: string } | null)?.id ?? null
}

/** Yozuvni Moi zvonki'dan yuklab, R2'ga qo'yadi. Qaytaradi: R2 kaliti */
async function copyRecording(url: string, companyId: string, callId: string, startedAt: string): Promise<string> {
  const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(40_000) })
  if (!res.ok) throw new Error(`Yozuv yuklanmadi: HTTP ${res.status}`)
  const len = Number(res.headers.get('content-length') || 0)
  if (len > MAX_RECORDING) throw new Error(`Yozuv juda katta (${Math.round(len / 1048576)} MB)`)
  const body = Buffer.from(await res.arrayBuffer())
  if (!body.length) throw new Error('Yozuv böş')
  if (body.length > MAX_RECORDING) throw new Error('Yozuv juda katta')
  const type = (res.headers.get('content-type') || '').split(';')[0].trim() || 'audio/mpeg'
  const ext = /ogg|opus/.test(type) ? 'ogg' : /wav/.test(type) ? 'wav' : /mp4|m4a|aac/.test(type) ? 'm4a' : /amr/.test(type) ? 'amr' : 'mp3'
  const key = `calls/${companyId}/${startedAt.slice(0, 7)}/${callId}.${ext}`
  const put = await fetch(presignPut(key), { method: 'PUT', body, headers: { 'Content-Type': type } })
  if (!put.ok) throw new Error(`R2'ga yozilmadi: HTTP ${put.status}`)
  return key
}

export type IngestResult = { id: string; created: boolean; recording: 'none' | 'saved' | 'failed' | 'already' }

/** Bitta qo'ng'iroqni saqlaydi (va yozuvini ko'chiradi). Moi zvonki'dan tasdiqlangan ma'lumot beriladi */
export async function ingestMzCall(c: MzCall): Promise<IngestResult> {
  const db = serviceClient()
  const companyId = requestCompanyId()
  if (!companyId) throw new Error('Kompaniya aniqlanmadi')
  const extId = String(c.db_call_id)
  const startedAt = iso(c.start_time) || new Date().toISOString()
  const phone = normalizePhone(c.client_number)

  const { data: existing } = await db.from('calls').select('id, recording_status, lead_id')
    .eq('provider', 'moizvonki').eq('ext_id', extId).maybeSingle()

  let id = (existing as { id: string } | null)?.id
  let created = false
  if (!id) {
    const [leadId, clientId, cfg] = await Promise.all([findLead(phone), phone ? matchClient({ phone, telegram: null }) : Promise.resolve(null), integrationConfig(companyId)])
    const user = c.user_account ? String(c.user_account).trim().toLowerCase() : ''
    // Kim gaplashdi: avval raqam bo'yicha (umumiy raqam — jamoa qatori yoki bitta xodim), bo'lmasa Moi zvonki hisobi bo'yicha
    const ln = resolveLine(cfg.moizvonki_lines, c.src_number)
    const employeeId = ln.team ? null : ln.employeeId || (user && cfg.moizvonki_users?.[user]) || null
    const { data, error } = await db.from('calls').insert({
      provider: 'moizvonki', ext_id: extId,
      direction: Number(c.direction) === 1 ? 'out' : 'in',
      phone: phone || (c.client_number ? String(c.client_number).slice(0, 40) : null),
      contact_name: c.client_name ? String(c.client_name).slice(0, 200) : null,
      provider_user: user ? user.slice(0, 200) : null,
      started_at: startedAt, answered_at: iso(c.answer_time), ended_at: iso(c.end_time),
      duration: Math.max(0, Math.round(Number(c.duration) || 0)),
      answered: Number(c.answered) === 1,
      recording_status: c.recording ? 'pending' : 'none',
      lead_id: leadId, client_id: clientId, employee_id: employeeId,
      raw: { ...c, recording: c.recording ? true : undefined, line: ln.line, team: ln.team },
    }).select('id').single()
    if (error) {
      // Parallel kelgan ikkinchi xabar — qator allaqachon bor
      if (error.code === '23505') return { id: '', created: false, recording: 'already' }
      throw new Error(error.message)
    }
    id = (data as { id: string }).id
    created = true
  } else if ((existing as any).recording_status === 'saved' || !c.recording) {
    return { id, created: false, recording: (existing as any).recording_status === 'saved' ? 'already' : 'none' }
  }

  if (!c.recording) return { id, created, recording: 'none' }
  try {
    const key = await copyRecording(c.recording, companyId, id, startedAt)
    await db.from('calls').update({ recording_status: 'saved', recording_key: key, recording_error: null }).eq('id', id)
    return { id, created, recording: 'saved' }
  } catch (e: any) {
    await db.from('calls').update({ recording_status: 'failed', recording_error: String(e?.message || e).slice(0, 500) }).eq('id', id)
    return { id, created, recording: 'failed' }
  }
}
