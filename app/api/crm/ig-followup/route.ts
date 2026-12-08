import { runAsCompany, systemClient } from '@/lib/storage/access'
import { normalizeCompanyConfig } from '@/lib/company/config'
import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor } from '@/lib/storage/access'
import { seesAllLeads } from '@/lib/crm/leads'
import { cronAuthorized } from '@/lib/crm/tickAuth'
import { followupHours, runFollowups } from '@/lib/crm/igFollowup'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * Instagram: jim qolgan mijozga bitta eslatma (lib/crm/igFollowup.ts).
 *   POST — pg_cron `ig-followup` (har 10 daqiqada, 09:00–20:59 Toshkent): `Authorization: Bearer <crm_tick_secret>`.
 *   GET  — admin uçun SINOV: kimga va qanday matn ketardi (yozmaydi, yubormaydi).
 */
export async function GET() {
  const actor = await getFileActor()
  if (!actor || !seesAllLeads(actor)) return NextResponse.json({ error: 'Faqat admin' }, { status: 403 })
  const now = Date.now()
  return NextResponse.json({ dry: true, hours: followupHours(now), results: await runFollowups({ dry: true, now }) })
}

export async function POST(req: NextRequest) {
  if (!(await cronAuthorized(req.headers.get('authorization')))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const now = Date.now()
  if (!followupHours(now)) return NextResponse.json({ ok: true, skipped: 'tun' })
  try {
    // Har kompaniya alohida — faqat Instagram (ManyChat) qo'shimchasi yoqilganlari
    const { data: companies } = await systemClient().from('companies').select('id, slug').eq('status', 'active')
    const results: Awaited<ReturnType<typeof runFollowups>> = []
    for (const c of (companies || []) as { id: string; slug: string }[]) {
      const { data: cfg } = await systemClient().from('crm_settings').select('value').eq('company_id', c.id).eq('key', 'company').maybeSingle()
      if (!normalizeCompanyConfig((cfg as { value?: unknown } | null)?.value).features.includes('crm_manychat')) continue
      results.push(...await runAsCompany(c.id, () => runFollowups({ now })))
    }
    return NextResponse.json({ ok: true, sent: results.filter((r) => r.sent).length, results })
  } catch (e: any) {
    console.error('ig followup:', e?.message || e)
    return NextResponse.json({ error: e?.message || String(e) }, { status: 500 })
  }
}
