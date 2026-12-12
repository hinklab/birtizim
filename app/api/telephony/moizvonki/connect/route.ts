import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, requestCompanyId, serviceClient } from '@/lib/storage/access'
import { forgetIntegrationConfig, newIntegrationKey, type IntegrationConfig } from '@/lib/company/integrations'
import { moizvonkiCreds, mzCall, mzListCalls } from '@/lib/telephony/moizvonki'
import { ingestMzCall } from '@/lib/telephony/calls'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// Moi zvonki (faqat admin):
//  POST { action: 'connect' } — qo'ng'iroq tugaganda Moi zvonki shu saytga xabar yuborsin (webhook.subscribe, call.finish).
//      Moi zvonki'da bitta manzil turadi: avval boshqa tizimga (eski CRM) ulangan bo'lsa, o'rnini shu sayt oladi.
//  POST { action: 'import', days?: 1..30 } — oxirgi kunlardagi qo'ng'iroqlarni va yozuvlarini olib keladi.
//      Bir so'rovda ko'pi bilan 15 ta yozuv ko'chiriladi (vaqt chegarasi) — qolgani bo'lsa `more: true`, tugma qayta bosiladi.

const IMPORT_BATCH = 15

/** GET — «Kim gaplashadi» uchun: saqlangan moslik va saytdagi faol xodimlar */
export async function GET() {
  const actor = await getFileActor()
  if (!actor || String(actor.role || '').toLowerCase() !== 'admin') return NextResponse.json({ error: 'Faqat admin' }, { status: 403 })
  const db = serviceClient()
  const [cfg, staff] = await Promise.all([
    db.from('crm_settings').select('value').eq('key', 'integrations').maybeSingle(),
    db.from('employees').select('id, full_name').eq('is_active', true).order('full_name'),
  ])
  return NextResponse.json({ map: ((cfg.data as any)?.value?.moizvonki_users) || {}, staff: staff.data || [] })
}

export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor || String(actor.role || '').toLowerCase() !== 'admin') return NextResponse.json({ error: 'Faqat admin' }, { status: 403 })
  const bad = (error: string, status = 400) => NextResponse.json({ error }, { status })
  const body = await req.json().catch(() => null)
  const cr = await moizvonkiCreds()
  if (!cr) return bad('Moi zvonki manzili, email va API kaliti qöyilmagan')

  try {
    //  { action: 'map', user: <Moi zvonki email>, employeeId: <id | null> } — kim gaplashadi; eski qo'ng'iroqlar ham shu xodimga o'tadi
    if (body?.action === 'map') {
      const user = String(body.user || '').trim().toLowerCase()
      const emp = body.employeeId ? String(body.employeeId) : null
      if (!user || user.length > 200) return bad('Xodim notöğri')
      const db = serviceClient()
      if (emp) {
        const { data: e } = await db.from('employees').select('id').eq('id', emp).maybeSingle()
        if (!e) return bad('Xodim topilmadi')
      }
      const { data } = await db.from('crm_settings').select('value').eq('key', 'integrations').maybeSingle()
      const c = ((data as { value?: IntegrationConfig } | null)?.value) || {}
      const map = { ...(c.moizvonki_users || {}) }
      if (emp) map[user] = emp; else delete map[user]
      c.moizvonki_users = map
      const { error } = await db.from('crm_settings').upsert({ key: 'integrations', value: c, updated_at: new Date().toISOString(), updated_by: actor.employeeId })
      if (error) return bad(error.message, 500)
      const id = requestCompanyId()
      if (id) forgetIntegrationConfig(id)
      await db.from('calls').update({ employee_id: emp }).eq('provider_user', user)
      return NextResponse.json({ ok: true, map })
    }

    if (body?.action === 'connect') {
      const origin = req.nextUrl.origin
      if (!origin.startsWith('https://')) return bad('Ulaş faqat jonli saytda (https) işlaydi')
      const db = serviceClient()
      const { data } = await db.from('crm_settings').select('value').eq('key', 'integrations').maybeSingle()
      const c = ((data as { value?: IntegrationConfig } | null)?.value) || {}
      if (!c.moizvonki_hook) {
        c.moizvonki_hook = newIntegrationKey()
        const { error } = await db.from('crm_settings').upsert({ key: 'integrations', value: c, updated_at: new Date().toISOString(), updated_by: actor.employeeId })
        if (error) return bad(error.message, 500)
        const id = requestCompanyId()
        if (id) forgetIntegrationConfig(id)
      }
      await mzCall(cr, 'webhook.subscribe', { hooks: { 'call.finish': `${origin}/api/telephony/moizvonki/hook/${c.moizvonki_hook}` } })
      return NextResponse.json({ ok: true })
    }

    if (body?.action === 'import') {
      const days = Math.min(30, Math.max(1, Math.round(Number(body.days) || 30)))
      const calls = await mzListCalls(cr, Math.floor(Date.now() / 1000) - days * 86400, { maxPages: 20 })
      // Allaqachon saqlanganlar (yozuvi bilan) qayta ishlanmaydi
      const ids = calls.map((c) => String(c.db_call_id))
      const done = new Set<string>()
      const db = serviceClient()
      for (let i = 0; i < ids.length; i += 200) {
        const { data } = await db.from('calls').select('ext_id, recording_status').eq('provider', 'moizvonki').in('ext_id', ids.slice(i, i + 200))
        for (const r of (data || []) as { ext_id: string; recording_status: string }[]) {
          if (r.recording_status === 'saved' || r.recording_status === 'none') done.add(r.ext_id)
        }
      }
      const todo = calls.filter((c) => !done.has(String(c.db_call_id))).sort((a, b) => a.start_time - b.start_time)
      let saved = 0, failed = 0, added = 0, withRec = 0
      const started = Date.now()
      for (const c of todo) {
        if (c.recording) { if (withRec >= IMPORT_BATCH || Date.now() - started > 45_000) break; withRec++ }
        const r = await ingestMzCall(c)
        if (r.created) added++
        if (r.recording === 'saved') saved++
        if (r.recording === 'failed') failed++
      }
      const more = todo.filter((c) => c.recording).length > withRec
      return NextResponse.json({ ok: true, total: calls.length, added, saved, failed, more })
    }
    return bad('Amal notöğri')
  } catch (e: any) {
    console.error('moizvonki connect:', e?.message || e)
    return bad(e?.message || String(e), 502)
  }
}
