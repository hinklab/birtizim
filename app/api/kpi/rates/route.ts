import { NextResponse } from 'next/server'
import { serviceClient } from '@/lib/storage/access'
import { kpiAdminOnly } from '@/lib/kpi/access'

export const dynamic = 'force-dynamic'

/** GET — ball stavkalari (Kanban kartalarida "necha ball" ko'rsatish uchun). Faqat admin. */
export async function GET() {
  const { error } = await kpiAdminOnly()
  if (error) return error
  const { data, error: dbErr } = await serviceClient().from('kpi_rates').select('track, setup_points, per_copy, mode, tiers')
  if (dbErr) return NextResponse.json({ error: dbErr.message }, { status: 500 })
  return NextResponse.json({ rates: data || [] })
}
