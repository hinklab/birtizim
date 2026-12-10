import { createHmac, timingSafeEqual } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { runAsCompany, serviceClient, systemClient } from '@/lib/storage/access'
import { companyBySecret, type IntegrationConfig } from '@/lib/company/integrations'
import { ingestLead } from '@/lib/crm/ingestCore'

export const dynamic = 'force-dynamic'
export const maxDuration = 25

/**
 * Meta reklama formasi (Facebook/Instagram Lead Ads) → CRM lid (2026-12-10).
 *
 * Ulash (kompaniya admini, Sozlamalar → Tashqi ulanishlar → «Meta reklama formasi»):
 *   sahifa id'si, sahifa tokeni (leads_retrieval ruxsati bilan), ilova siri; Verify token — tizim yaratadi.
 *   Meta ilovasi → Webhooks → Page → Callback URL: <sayt>/api/leads/meta, Verify token: o'sha kalit → `leadgen` ga obuna.
 *
 * GET  — Meta webhook'ni tasdiqlaydi (hub.mode=subscribe, hub.verify_token, hub.challenge).
 * POST — { object: 'page', entry: [{ id: <sahifa>, changes: [{ field: 'leadgen', value: { leadgen_id, form_id, ... } }] }] }.
 *   Imzo (X-Hub-Signature-256) shu sahifa ulangan kompaniyaning ilova siri bilan tekshiriladi. Lid Graph API'dan
 *   olinadi va /api/leads/ingest bilan bir xil yo'ldan CRM'ga tushadi (asosiy liniya, menejerga navbat bilan).
 *   Meta bir lidni qayta yuborsa — ikkinchi marta yozilmaydi (lid tarixidagi leadgenId).
 */

const GRAPH = 'https://graph.facebook.com/v21.0'

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams
  if (p.get('hub.mode') !== 'subscribe') return new NextResponse('Bad request', { status: 400 })
  const company = await companyBySecret('meta_verify', p.get('hub.verify_token') || '')
  if (!company) return new NextResponse('Forbidden', { status: 403 })
  return new NextResponse(p.get('hub.challenge') || '', { status: 200, headers: { 'Content-Type': 'text/plain' } })
}

/** Sahifa id'si qaysi kompaniyaga ulangan */
async function companyByPage(pageId: string): Promise<{ companyId: string; cfg: IntegrationConfig } | null> {
  const { data, error } = await systemClient().from('crm_settings').select('company_id, value').eq('key', 'integrations')
  if (error) { console.error('meta: integrations', error.message); return null }
  for (const r of (data || []) as { company_id: string; value: IntegrationConfig | null }[]) {
    if (r.value?.meta_page_id && r.value.meta_page_id === pageId) return { companyId: r.company_id, cfg: r.value }
  }
  return null
}

function signatureOk(raw: string, header: string | null, secret: string | undefined) {
  if (!secret || !header?.startsWith('sha256=')) return false
  const want = Buffer.from(createHmac('sha256', secret).update(raw).digest('hex'))
  const got = Buffer.from(header.slice(7))
  return want.length === got.length && timingSafeEqual(want, got)
}

type Field = { name: string; values?: string[] }
const LABELS: Record<string, string> = {
  full_name: 'Ism', first_name: 'Ism', last_name: 'Familiya', phone_number: 'Telefon', email: 'Email', city: 'Şahar',
}

async function graph(path: string, token: string) {
  const r = await fetch(`${GRAPH}/${path}${path.includes('?') ? '&' : '?'}access_token=${encodeURIComponent(token)}`, { cache: 'no-store' })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j?.error?.message || `Graph HTTP ${r.status}`)
  return j
}

/** Bitta lid: Meta'dan olib, CRM'ga */
async function handleLead(leadgenId: string, cfg: IntegrationConfig) {
  if (!/^\d{5,30}$/.test(leadgenId)) return
  // Meta qayta yuborgan bo'lsa — allaqachon yozilgan
  const { count } = await serviceClient().from('lead_events').select('id', { count: 'exact', head: true }).eq('details->>leadgenId', leadgenId)
  if (count) return
  const token = cfg.meta_page_token
  if (!token) { console.error('meta: sahifa tokeni yöq'); return }
  const lead = await graph(`${leadgenId}?fields=created_time,field_data,form_id,ad_id,platform`, token)
  const fields = ((lead.field_data || []) as Field[]).map((f) => ({ name: String(f.name || ''), value: (f.values || []).join(', ').trim() })).filter((f) => f.value)
  const get = (n: string) => fields.find((f) => f.name === n)?.value || null
  const phone = get('phone_number')
  let formName: string | null = null
  if (lead.form_id) {
    try { formName = (await graph(`${lead.form_id}?fields=name`, token))?.name || null } catch { /* nomsiz ham bo'ladi */ }
  }
  const platform = String(lead.platform || '').toLowerCase() // 'fb' | 'ig'
  const source = platform === 'ig' ? 'Instagram reklama' : platform === 'fb' ? 'Facebook reklama' : 'Reklama formasi'
  const lines = [
    ...fields.map((f) => `${LABELS[f.name] || f.name.replace(/_/g, ' ')}: ${f.value}`),
    formName ? `Forma: ${formName}` : null,
  ].filter(Boolean)
  const res = await ingestLead({
    source, channel: 'site', phone, contact: phone ? null : get('email'), message: lines.join('\n'),
  }, 'main', { leadgenId, formId: lead.form_id || null, adId: lead.ad_id || null })
  if (res.status >= 400) console.error('meta: ingest', res.status, JSON.stringify(await res.json().catch(() => ({}))))
}

export async function POST(req: NextRequest) {
  const raw = await req.text()
  let body: any = null
  try { body = JSON.parse(raw) } catch { return NextResponse.json({ error: 'JSON kerak' }, { status: 400 }) }
  if (body?.object !== 'page' || !Array.isArray(body.entry)) return NextResponse.json({ ok: true })

  for (const entry of body.entry) {
    const pageId = String(entry?.id || '')
    const owner = await companyByPage(pageId)
    if (!owner) { console.error('meta: sahifa ulanmagan', pageId); continue }
    if (!signatureOk(raw, req.headers.get('x-hub-signature-256'), owner.cfg.meta_app_secret)) {
      return NextResponse.json({ error: 'Imzo notöğri' }, { status: 401 })
    }
    for (const ch of Array.isArray(entry.changes) ? entry.changes : []) {
      if (ch?.field !== 'leadgen') continue
      await runAsCompany(owner.companyId, () => handleLead(String(ch.value?.leadgen_id || ''), owner.cfg))
        .catch((e) => console.error('meta: lead', e?.message || e))
    }
  }
  // Meta 200 kutadi; xato bo'lsa ham qayta-qayta yubormasin (jurnalda ko'rinadi)
  return NextResponse.json({ ok: true })
}
