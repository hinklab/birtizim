import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor } from '@/lib/storage/access'
import { seesAllLeads } from '@/lib/crm/leads'
import { funnelReport } from '@/lib/crm/funnelReport'

export const dynamic = 'force-dynamic'

/** Voronka hisoboti (lib/crm/funnelReport.ts). GET ?days=7|30|90|365 — faqat admin; hech narsa yozmaydi */
export async function GET(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor || !seesAllLeads(actor)) return NextResponse.json({ error: 'Faqat admin' }, { status: 403 })
  const days = Number(req.nextUrl.searchParams.get('days') || 30)
  if (![7, 30, 90, 365].includes(days)) return NextResponse.json({ error: 'Davr notöğri' }, { status: 400 })
  try {
    return NextResponse.json(await funnelReport(days))
  } catch (e: any) {
    console.error('funnel report:', e?.message || e)
    return NextResponse.json({ error: e?.message || String(e) }, { status: 500 })
  }
}
