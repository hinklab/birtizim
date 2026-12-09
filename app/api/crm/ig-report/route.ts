import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor } from '@/lib/storage/access'
import { seesAllLeads } from '@/lib/crm/leads'
import { igReport } from '@/lib/crm/igReport'

export const dynamic = 'force-dynamic'

/** Instagram natijasi (lib/crm/igReport.ts). GET ?days=7|14|30&end=YYYY-MM-DD — faqat admin; hech narsa yozmaydi */
export async function GET(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor || !seesAllLeads(actor)) return NextResponse.json({ error: 'Faqat admin' }, { status: 403 })
  const sp = req.nextUrl.searchParams
  const days = Number(sp.get('days') || 7)
  if (![7, 14, 30].includes(days)) return NextResponse.json({ error: 'Davr notöğri' }, { status: 400 })
  const today = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10)
  const end = sp.get('end') || today
  if (!/^\d{4}-\d{2}-\d{2}$/.test(end) || end > today) return NextResponse.json({ error: 'Sana notöğri' }, { status: 400 })
  try {
    return NextResponse.json(await igReport(days, end))
  } catch (e: any) {
    console.error('ig report:', e?.message || e)
    return NextResponse.json({ error: e?.message || String(e) }, { status: 500 })
  }
}
