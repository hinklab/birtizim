import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { queryActivity } from '@/lib/activity/query'

export const dynamic = 'force-dynamic'

/**
 * GET /api/activity — harakatlar tarixi (faqat admin; hisobçiga kerak emas — 2026-12-01).
 *   from, to   — sana (YYYY-MM-DD, Toshkent vaqti), ikkalasi ham kiradi
 *   actor      — kim bosgan (employees.id)
 *   kind       — track | stage | order | file | defect
 *   q          — mijoz, buyurtma raqami yoki kitob nomi bo'yicha qidiruv
 *   before     — sahifalash: shu vaqtdan oldingilar (created_at)
 *   order      — bitta buyurtmaning to'liq tarixi (boshqa filtrlar e'tiborsiz)
 * Tarix sahifasi birinchi ochilganda ma'lumot serverda tayyorlanadi — bu API filtr o'zgarganda chaqiriladi.
 */
export async function GET(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const role = (actor.role || '').toLowerCase()
  if (role !== 'admin') return NextResponse.json({ error: 'Faqat admin uçun' }, { status: 403 })
  const p = new URLSearchParams(req.nextUrl.searchParams)
  const res = await queryActivity(serviceClient(), p)
  if (!res.ok) {
    return NextResponse.json({ error: res.error, needsMigration: res.needsMigration }, { status: res.needsMigration ? 409 : 500 })
  }
  return NextResponse.json({ rows: res.rows, more: res.more, staff: res.staff })
}
