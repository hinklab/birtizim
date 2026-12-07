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
    const results = await runFollowups({ now })
    return NextResponse.json({ ok: true, sent: results.filter((r) => r.sent).length, results })
  } catch (e: any) {
    console.error('ig followup:', e?.message || e)
    return NextResponse.json({ error: e?.message || String(e) }, { status: 500 })
  }
}
