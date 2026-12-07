import 'server-only'
import { NextResponse } from 'next/server'
import { getFileActor } from '@/lib/storage/access'

/** KPI ma'lumotlari (ballar, reyting) — hozircha faqat admin (Asoschi ham admin) */
export async function kpiAdminOnly() {
  const actor = await getFileActor()
  if (!actor) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  if ((actor.role || '').toLowerCase() !== 'admin') return { error: NextResponse.json({ error: 'Faqat admin uçun' }, { status: 403 }) }
  return { actor }
}
