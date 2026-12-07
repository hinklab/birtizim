import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { seesAllLeads } from '@/lib/crm/leads'

export const dynamic = 'force-dynamic'

const KINDS = ['thinking', 'lost'] as const
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** CRM sabablari ("Öylab köraman" va "Bekor" uçun) — faqat admin. GET: hammasi (öçirilganlari ham). */
export async function GET() {
  const actor = await getFileActor()
  if (!actor || !seesAllLeads(actor)) return NextResponse.json({ error: 'Faqat admin' }, { status: 403 })
  const { data, error } = await serviceClient().from('lead_reasons').select('id, kind, label, sort, active').order('kind').order('sort')
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ reasons: data || [] })
}

/**
 * POST { id?, kind, label, active? } — id bölsa özgartiradi, bölmasa yangi sabab qöşadi (röyxat oxiriga).
 * Sabab öçirilmaydi (eski lidlar unga boğlangan) — faqat `active: false` bilan tanlovdan olib taşlanadi.
 */
export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor || !seesAllLeads(actor)) return NextResponse.json({ error: 'Faqat admin' }, { status: 403 })
  const body = await req.json().catch(() => null)
  const label = String(body?.label || '').trim().slice(0, 80)
  if (!label) return NextResponse.json({ error: 'Sabab nomini yozing' }, { status: 400 })
  const db = serviceClient()

  if (body?.id) {
    if (!UUID_RE.test(String(body.id))) return NextResponse.json({ error: 'id notöğri' }, { status: 400 })
    const { data, error } = await db.from('lead_reasons')
      .update({ label, ...(typeof body.active === 'boolean' ? { active: body.active } : {}) })
      .eq('id', body.id).select('id, kind, label, sort, active').maybeSingle()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    if (!data) return NextResponse.json({ error: 'Sabab topilmadi' }, { status: 404 })
    return NextResponse.json({ reason: data })
  }

  const kind = String(body?.kind || '')
  if (!KINDS.includes(kind as (typeof KINDS)[number])) return NextResponse.json({ error: 'Turi notöğri' }, { status: 400 })
  const { data: last } = await db.from('lead_reasons').select('sort').eq('kind', kind).order('sort', { ascending: false }).limit(1).maybeSingle()
  const { data, error } = await db.from('lead_reasons')
    .insert({ kind, label, sort: (Number(last?.sort) || 0) + 1, active: true })
    .select('id, kind, label, sort, active').single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ reason: data })
}
