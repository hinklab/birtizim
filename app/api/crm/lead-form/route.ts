import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { seesAllLeads } from '@/lib/crm/leads'
import { DEFAULT_LEAD_FORM, MAX_LEAD_FIELDS, MAX_LEAD_SOURCES, normalizeLeadForm } from '@/lib/crm/fields'
import { getLeadForm } from '@/lib/crm/leadFormConfig'

export const dynamic = 'force-dynamic'

/** Lid maydonlari va manbalar — faqat admin. */
export async function GET() {
  const actor = await getFileActor()
  if (!actor || !seesAllLeads(actor)) return NextResponse.json({ error: 'Faqat admin' }, { status: 403 })
  return NextResponse.json({ form: await getLeadForm(), defaults: DEFAULT_LEAD_FORM })
}

/**
 * POST { fields: [{ key, label, type, options?, off? }], sources: [...] } — saqlaydi.
 * POST { reset: true } — standartga qaytaradi (qiymatlar lidlarda qoladi).
 */
export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor || !seesAllLeads(actor)) return NextResponse.json({ error: 'Faqat admin' }, { status: 403 })
  const body = await req.json().catch(() => null)
  const db = serviceClient()

  if (body?.reset === true) {
    const { error } = await db.from('crm_settings').delete().eq('key', 'lead_form')
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ form: DEFAULT_LEAD_FORM })
  }

  if (!Array.isArray(body?.fields) || !Array.isArray(body?.sources)) return NextResponse.json({ error: "Ma'lumot notöğri" }, { status: 400 })
  if (body.fields.length > MAX_LEAD_FIELDS) return NextResponse.json({ error: `Köpi bilan ${MAX_LEAD_FIELDS} ta maydon` }, { status: 400 })
  if (body.sources.length > MAX_LEAD_SOURCES) return NextResponse.json({ error: `Köpi bilan ${MAX_LEAD_SOURCES} ta manba` }, { status: 400 })
  for (const f of body.fields as Record<string, unknown>[]) {
    if (!String(f?.label || '').trim()) return NextResponse.json({ error: 'Har bir maydonga nom yozing' }, { status: 400 })
    if (f?.type === 'select' && !(Array.isArray(f.options) && f.options.some((o) => String(o || '').trim()))) {
      return NextResponse.json({ error: `“${String(f.label).trim()}” — kamida bitta variant yozing` }, { status: 400 })
    }
  }
  const value = normalizeLeadForm(body)
  if (value.fields.length !== body.fields.length) return NextResponse.json({ error: 'Maydon kaliti notöğri yoki takrorlangan' }, { status: 400 })
  const names = value.fields.filter((f) => !f.off).map((f) => f.label.toLowerCase())
  if (new Set(names).size !== names.length) return NextResponse.json({ error: 'Maydon nomlari takrorlanmasin' }, { status: 400 })
  if (!value.sources.length || !(body.sources as unknown[]).some((s) => String(s || '').trim())) {
    return NextResponse.json({ error: 'Kamida bitta manba qolsin' }, { status: 400 })
  }

  const { error } = await db.from('crm_settings').upsert({ key: 'lead_form', value, updated_at: new Date().toISOString(), updated_by: actor.employeeId })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ form: value })
}
