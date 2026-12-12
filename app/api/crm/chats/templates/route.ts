import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { canUseLeads } from '@/lib/crm/leads'
import { supervisorAccess } from '@/lib/crm/team'

export const dynamic = 'force-dynamic'

// Tayyor javoblar (chat, 3-bosqich): narx, manzil, ish vaqti kabi tez-tez yoziladigan matnlar — crm_settings 'chat_templates'.
//   GET  → { items, canEdit }                — CRM xodimlari
//   POST { items: [{ title, text }] }        — admin va call center rahbari

type Item = { id: string; title: string; text: string }
function normalize(v: any): Item[] {
  const out: Item[] = []
  for (const r of (Array.isArray(v?.items) ? v.items : Array.isArray(v) ? v : []) as any[]) {
    const title = String(r?.title || '').trim().slice(0, 60)
    const text = String(r?.text || '').trim().slice(0, 2000)
    if (!title || !text) continue
    out.push({ id: String(r?.id || '').slice(0, 40) || `t${out.length + 1}-${Date.now().toString(36)}`, title, text })
    if (out.length >= 40) break
  }
  return out
}

export async function GET() {
  const actor = await getFileActor()
  if (!actor?.employeeId || !canUseLeads(actor)) return NextResponse.json({ error: 'Ruxsat yöq' }, { status: 403 })
  const [{ data }, access] = await Promise.all([
    serviceClient().from('crm_settings').select('value').eq('key', 'chat_templates').maybeSingle(),
    supervisorAccess(actor),
  ])
  return NextResponse.json({ items: normalize((data as any)?.value), canEdit: Boolean(access) })
}

export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor?.employeeId || !(await supervisorAccess(actor))) return NextResponse.json({ error: 'Tayyor javoblarni admin yoki rahbar özgartiradi' }, { status: 403 })
  const body = await req.json().catch(() => null)
  const items = normalize(body)
  const { error } = await serviceClient().from('crm_settings')
    .upsert({ key: 'chat_templates', value: { items }, updated_at: new Date().toISOString(), updated_by: actor.employeeId })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true, items })
}
