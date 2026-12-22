import { NextResponse, type NextRequest } from 'next/server'
import { randomUUID } from 'node:crypto'
import { serviceClient } from '@/lib/storage/access'
import { bad, dbError, loadItems, wmsActor } from '@/lib/wms/server'
import { parseNum, WMS_UNITS } from '@/lib/wms/shared'

export const dynamic = 'force-dynamic'

/**
 * POST { rows: [{ name, category, unit, qty, price, min_qty, pack_size }] } — Excel'dan ko'chirilgan ro'yxat (ko'pi bilan 500 qator).
 *  • nomi yo'q material — yaratiladi; bor bo'lsa (nomi bo'yicha) — o'zi qoladi, sozlamalari o'zgarmaydi;
 *  • qoldiq FAQAT hali hech qanday harakati yo'q materialga «Kirim» bo'lib yoziladi — ro'yxat ikki marta yuklansa
 *    qoldiq ikki baravar bo'lib qolmaydi (harakati bor material o'tkazib yuboriladi va javobda ko'rsatiladi).
 */
export async function POST(req: NextRequest) {
  const r = await wmsActor()
  if ('error' in r) return r.error
  const body = await req.json().catch(() => null)
  const raw: any[] = Array.isArray(body?.rows) ? body.rows.slice(0, 500) : []
  if (!raw.length) return bad('Röyxat böş')
  const rows: { name: string; category: string; unit: string; qty: number; price: number | null; min_qty: number; pack_size: number | null }[] = []
  const seen = new Set<string>()
  for (let i = 0; i < raw.length; i++) {
    const x = raw[i]
    const name = String(x?.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 120)
    if (name.length < 2) return bad(`${i + 1}-qator: material nomi yöq`)
    if (seen.has(name.toLowerCase())) return bad(`${i + 1}-qator: «${name}» röyxatda ikki marta bor`)
    seen.add(name.toLowerCase())
    const unit = String(x?.unit ?? '').trim().toLowerCase()
    const qty = x?.qty === '' || x?.qty == null ? 0 : parseNum(x.qty)
    const price = x?.price === '' || x?.price == null ? null : parseNum(x.price)
    const min = x?.min_qty === '' || x?.min_qty == null ? 0 : parseNum(x.min_qty)
    const pack = x?.pack_size === '' || x?.pack_size == null ? null : parseNum(x.pack_size)
    if (qty == null || qty < 0) return bad(`${i + 1}-qator («${name}»): qoldiq notöğri`)
    if (x?.price !== '' && x?.price != null && (price == null || price < 0)) return bad(`${i + 1}-qator («${name}»): narx notöğri`)
    if (min == null || min < 0) return bad(`${i + 1}-qator («${name}»): eng kam qoldiq notöğri`)
    if (pack != null && !(pack > 0)) return bad(`${i + 1}-qator («${name}»): öramdagi son notöğri`)
    rows.push({ name, category: String(x?.category ?? '').trim().slice(0, 60), unit: (WMS_UNITS as readonly string[]).includes(unit) ? unit : 'dona', qty, price, min_qty: min, pack_size: pack })
  }

  const db = serviceClient()
  const before = await loadItems()
  if ('error' in before) return dbError(before.error)
  const byName = new Map(before.items.filter((i) => !i.archived).map((i) => [i.name.toLowerCase(), i]))
  const fresh = rows.filter((x) => !byName.has(x.name.toLowerCase()))
  let created = 0
  if (fresh.length) {
    const { data, error } = await db.from('wms_items').insert(fresh.map((x) => ({
      name: x.name, category: x.category, unit: x.unit, min_qty: x.min_qty,
      pack_size: x.pack_size, pack_name: x.pack_size ? 'paçka' : null, created_by: r.actor.employeeId,
    }))).select('id, name')
    if (error) return error.code === '23505' ? bad('Röyxatdagi nomlardan biri arxivdagi material bilan bir xil — nomini özgartiring', 409) : dbError(error.message)
    created = (data || []).length
    for (const it of (data || []) as { id: string; name: string }[]) byName.set(it.name.toLowerCase(), { id: it.id, last_move_at: null } as any)
  }
  // Qoldiq — faqat harakati yo'q materialga
  const doc_id = randomUUID()
  const skipped: string[] = []
  const moves = rows.filter((x) => x.qty > 0).flatMap((x) => {
    const it = byName.get(x.name.toLowerCase())!
    if (it.last_move_at) { skipped.push(x.name); return [] }
    return [{ item_id: it.id, kind: 'in', qty: x.qty, unit_price: x.price, reason: 'Boşlanğiç qoldiq (röyxatdan)', doc_id, employee_id: r.actor.employeeId, employee_name: r.actor.name }]
  })
  if (moves.length) {
    const { error } = await db.from('wms_moves').insert(moves)
    if (error) return dbError(error.message)
  }
  return NextResponse.json({ ok: true, created, stocked: moves.length, skipped })
}
