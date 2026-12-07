import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { seesAllLeads } from '@/lib/crm/leads'
import { LEAD_STAGES, DEFAULT_STAGE_CONFIG, normalizeStageConfig } from '@/lib/crm/stages'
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
  const order = Array.isArray(body?.order) ? body.order.map(String) : []
  if (order.length !== LEAD_STAGES.length || !LEAD_STAGES.every((k) => order.includes(k))) {
    return NextResponse.json({ error: 'Tartib notöğri' }, { status: 400 })
  }
  const value = normalizeStageConfig({ labels: body.labels, order })
  const names = Object.values(value.labels).map((x) => x.toLowerCase())
  if (new Set(names).size !== names.length) return NextResponse.json({ error: 'Bosqiç nomlari takrorlanmasin' }, { status: 400 })

  const { error } = await db.from('crm_settings').upsert({ key: 'stages', value, updated_at: new Date().toISOString() })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ stages: value })
}
