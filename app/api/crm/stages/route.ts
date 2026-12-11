import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { seesAllLeads } from '@/lib/crm/leads'
import { LEAD_STAGES, DEFAULT_STAGE_CONFIG, CUSTOM_STAGE_KEY_RE, MAX_CUSTOM_STAGES, normalizeStageConfig } from '@/lib/crm/stages'
import { getStageConfig } from '@/lib/crm/stageConfig'

export const dynamic = 'force-dynamic'

/** CRM bosqichlari: nomlar va ustunlar tartibi — faqat admin. */
export async function GET() {
  const actor = await getFileActor()
  if (!actor || !seesAllLeads(actor)) return NextResponse.json({ error: 'Faqat admin' }, { status: 403 })
  return NextResponse.json({ stages: await getStageConfig(), defaults: DEFAULT_STAGE_CONFIG })
}

/**
 * POST { labels: { new, no_answer, thinking, in_progress, lost }, order: [...] } — saqlaydi.
 * POST { reset: true } — standartga qaytaradi.
 * Bosqiçning vazifasi (uriniş sanaş, sabab söraş ...) özgarmaydi — faqat nomi va ustun tartibi.
 */
export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor || !seesAllLeads(actor)) return NextResponse.json({ error: 'Faqat admin' }, { status: 403 })
  const body = await req.json().catch(() => null)
  const db = serviceClient()

  if (body?.reset === true) {
    const { error } = await db.from('crm_settings').delete().eq('key', 'stages')
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ stages: DEFAULT_STAGE_CONFIG })
  }

  for (const k of LEAD_STAGES) {
    if (!String(body?.labels?.[k] || '').trim()) return NextResponse.json({ error: 'Har bir bosqiçga nom yozing' }, { status: 400 })
  }
  // Qöşimça bosqiçlar: kalit (c_xxxx), nom, turi (Jarayon / Öylayapti / Yöqotildi) va eslatma muddati (normalizeStageConfig tekşiradi)
  const rawCustom = Array.isArray(body?.custom) ? (body.custom as { key?: unknown; label?: unknown }[]) : []
  if (rawCustom.length > MAX_CUSTOM_STAGES) return NextResponse.json({ error: `Köpi bilan ${MAX_CUSTOM_STAGES} ta qöşimça bosqiç` }, { status: 400 })
  for (const c of rawCustom) {
    if (!CUSTOM_STAGE_KEY_RE.test(String(c?.key || ''))) return NextResponse.json({ error: 'Bosqiç kaliti notöğri' }, { status: 400 })
    if (!String(c?.label || '').trim()) return NextResponse.json({ error: 'Har bir bosqiçga nom yozing' }, { status: 400 })
  }
  const customKeys = rawCustom.map((c) => String(c.key))
  if (new Set(customKeys).size !== customKeys.length) return NextResponse.json({ error: 'Bosqiç kalitlari takrorlanmasin' }, { status: 400 })
  // Tartib: beşta asosiy va barça qöşimça bosqiçlar — har biri bir marta
  const order = Array.isArray(body?.columns) ? body.columns.map(String) : Array.isArray(body?.order) ? body.order.map(String) : []
  const expected = [...LEAD_STAGES, ...customKeys]
  if (order.length !== expected.length || !expected.every((k) => order.includes(k))) {
    return NextResponse.json({ error: 'Tartib notöğri' }, { status: 400 })
  }
  const value = normalizeStageConfig({ labels: body.labels, columns: order, custom: rawCustom })
  const names = [...Object.values(value.labels), ...value.custom.map((c) => c.label)].map((x) => x.toLowerCase())
  if (new Set(names).size !== names.length) return NextResponse.json({ error: 'Bosqiç nomlari takrorlanmasin' }, { status: 400 })

  const { error } = await db.from('crm_settings').upsert({ key: 'stages', value, updated_at: new Date().toISOString() })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ stages: value })
}
