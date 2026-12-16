import { NextResponse } from 'next/server'
import { getFileActor } from '@/lib/storage/access'
import { supervisorAccess } from '@/lib/crm/team'
import { staleLeads } from '@/lib/crm/staleLeads'

export const dynamic = 'force-dynamic'

/** Unutilgan lidlar (lib/crm/staleLeads.ts, Sotuv 4). GET — admin va rahbar; hech narsa yozmaydi */
export async function GET() {
  if (!(await supervisorAccess(await getFileActor()))) return NextResponse.json({ error: 'Ruxsat yöq' }, { status: 403 })
  try {
    return NextResponse.json(await staleLeads())
  } catch (e: any) {
    console.error('stale leads:', e?.message || e)
    return NextResponse.json({ error: e?.message || String(e) }, { status: 500 })
  }
}
