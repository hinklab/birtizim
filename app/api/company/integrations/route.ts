import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { INTEGRATION_KINDS, newIntegrationKey, type IntegrationKeys, type IntegrationKind } from '@/lib/company/integrations'

export const dynamic = 'force-dynamic'

// Kompaniyaning tashqi ulanish kalitlari (lid ko'prigi, UV lid ko'prigi, ManyChat) — faqat admin.
// Kalit bir marta to'liq ko'rsatiladi (yaratilganda); keyin faqat oxirgi 4 belgisi.

const isAdmin = (role: unknown) => String(role || '').toLowerCase() === 'admin'
const mask = (k: IntegrationKeys) => Object.fromEntries(INTEGRATION_KINDS.map((t) => [t, k[t] ? `…${k[t]!.slice(-4)}` : null]))

async function load(): Promise<IntegrationKeys> {
  const { data } = await serviceClient().from('crm_settings').select('value').eq('key', 'integrations').maybeSingle()
  return ((data as { value?: IntegrationKeys } | null)?.value) || {}
}

/** GET → { keys: { ingest: "…ab12" | null, ... } } */
export async function GET() {
  const actor = await getFileActor()
  if (!actor || !isAdmin(actor.role)) return NextResponse.json({ error: 'Faqat admin' }, { status: 403 })
  return NextResponse.json({ keys: mask(await load()) })
}

/** POST { kind, action: 'create' | 'remove' } → create: { key } (to'liq — faqat shu safar) */
export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor || !isAdmin(actor.role)) return NextResponse.json({ error: 'Faqat admin' }, { status: 403 })
  const body = await req.json().catch(() => null)
  const kind = String(body?.kind || '') as IntegrationKind
  if (!INTEGRATION_KINDS.includes(kind)) return NextResponse.json({ error: 'Ulaniş turi notöğri' }, { status: 400 })
  const keys = await load()
  let key: string | null = null
  if (body?.action === 'remove') delete keys[kind]
  else { key = newIntegrationKey(); keys[kind] = key }
  const { error } = await serviceClient().from('crm_settings').upsert({ key: 'integrations', value: keys, updated_at: new Date().toISOString(), updated_by: actor.employeeId })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ keys: mask(keys), key })
}
