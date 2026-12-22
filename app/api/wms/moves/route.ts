import { NextResponse, type NextRequest } from 'next/server'
import { randomUUID } from 'node:crypto'
import { serviceClient } from '@/lib/storage/access'
import { bad, dbError, loadItems, UUID, wmsActor } from '@/lib/wms/server'
import { fmtQty, parseNum } from '@/lib/wms/shared'

export const dynamic = 'force-dynamic'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/**
 * POST { kind: 'in' | 'out' | 'count', lines: [{ item_id, qty, unit_price? }], reason, happened_on?, order_number? }
 *  • in    — kirim: qty > 0, narx ixtiyoriy (bir birlik uchun);
 *  • out   — chiqim: qty > 0 (bazaga minus bilan yoziladi); ombordagidan ko'p chiqarib bo'lmaydi;
 *  • count — sanash: qty = haqiqatda sanalgan son; farq «Tuzatiş» bo'lib yoziladi (farq yo'q bo'lsa — yozilmaydi).
 * Bir oynadagi qatorlar bitta hujjat (doc_id). Yozuv keyin o'zgartirilmaydi — faqat bekor qilinadi (…/reverse).
 */
export async function POST(req: NextRequest) {
  const r = await wmsActor()
  if ('error' in r) return r.error
  const body = await req.json().catch(() => null)
  const kind = body?.kind as 'in' | 'out' | 'count'
  if (!['in', 'out', 'count'].includes(kind)) return bad('Harakat turi notöğri')
  const raw: any[] = Array.isArray(body?.lines) ? body.lines.slice(0, 100) : []
  if (!raw.length) return bad('Kamida bitta material kiriting')
  const reason = String(body?.reason ?? '').trim().slice(0, 300)
  if (kind === 'count' && !reason) return bad('Tuzatiş sababini yozing')
  const happened = ISO_DATE.test(String(body?.happened_on || '')) ? String(body.happened_on) : undefined

  const lines: { item_id: string; qty: number; unit_price: number | null }[] = []
  for (const l of raw) {
    const item_id = String(l?.item_id || '')
    if (!UUID.test(item_id)) return bad('Material tanlanmagan')
    if (lines.some((x) => x.item_id === item_id)) return bad('Bitta material ikki marta kiritilgan')
    const qty = parseNum(l?.qty)
    if (qty == null || (kind === 'count' ? qty < 0 : qty <= 0)) return bad('Miqdor notöğri')
    const price = kind === 'in' && l?.unit_price !== '' && l?.unit_price != null ? parseNum(l.unit_price) : null
    if (kind === 'in' && l?.unit_price !== '' && l?.unit_price != null && (price == null || price < 0)) return bad('Narx notöğri')
    lines.push({ item_id, qty, unit_price: price })
  }

  const res = await loadItems({ ids: lines.map((l) => l.item_id) })
  if ('error' in res) return dbError(res.error)
  const byId = new Map(res.items.map((i) => [i.id, i]))
  const db = serviceClient()

  // Chiqim qaysi buyurtmaga ketgani (ixtiyoriy) — raqam bo'yicha topiladi
  let orderId: string | null = null
  const orderNumber = String(body?.order_number ?? '').trim().slice(0, 40)
  if (kind === 'out' && orderNumber) {
    const { data } = await db.from('orders').select('id').ilike('order_number', orderNumber).limit(1).maybeSingle()
    if (!data) return bad(`«${orderNumber}» raqamli buyurtma topilmadi`)
    orderId = (data as { id: string }).id
  }

  const doc_id = randomUUID()
  const rows: Record<string, unknown>[] = []
  for (const l of lines) {
    const item = byId.get(l.item_id)
    if (!item || item.archived) return bad('Material topilmadi yoki arxivda', 404)
    let qty = l.qty
    if (kind === 'out') {
      if (l.qty > item.qty + 1e-9) return bad(`«${item.name}»: omborda ${fmtQty(item.qty)} ${item.unit} bor, ${fmtQty(l.qty)} çiqarib bölmaydi`, 409)
      qty = -l.qty
    } else if (kind === 'count') {
      qty = Math.round((l.qty - item.qty) * 1000) / 1000
      if (qty === 0) continue
    }
    rows.push({
      item_id: l.item_id, kind: kind === 'count' ? 'adjust' : kind, qty, unit_price: l.unit_price, reason,
      order_id: orderId, doc_id, employee_id: r.actor.employeeId, employee_name: r.actor.name,
      ...(happened ? { happened_on: happened } : {}),
    })
  }
  if (!rows.length) return NextResponse.json({ ok: true, written: 0 })
  const { error } = await db.from('wms_moves').insert(rows)
  if (error) return dbError(error.message)
  return NextResponse.json({ ok: true, written: rows.length })
}
