import { NextResponse, type NextRequest } from 'next/server'
import { randomUUID } from 'node:crypto'
import { serviceClient } from '@/lib/storage/access'
import { bad, dbError, loadItems, UUID, wmsActor } from '@/lib/wms/server'
import { fmtQty, parseNum, WRITEOFF_CAUSES, type WmsJournalRow } from '@/lib/wms/shared'
import { notifyLowStock, type StockChange } from '@/lib/wms/lowStock'
import { afterResponse } from '@/lib/server/afterResponse'

export const dynamic = 'force-dynamic'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/**
 * GET ?kind=in|out|adjust|writeoff&from=YYYY-MM-DD&to=YYYY-MM-DD — umumiy jurnal: hamma materiallar harakati
 * (yangisi tepada, ko'pi bilan 500 ta). Yozuvlar o'zgartirilmaydi — bu ombor tarixi.
 */
export async function GET(req: NextRequest) {
  const r = await wmsActor()
  if ('error' in r) return r.error
  const sp = req.nextUrl.searchParams
  const kind = sp.get('kind') || ''
  let q = serviceClient().from('wms_moves')
    .select('id, item_id, kind, qty, unit_price, reason, happened_on, employee_name, created_at, reverses, auto_key, item:wms_items(name, unit), order:orders(order_number)')
    .order('id', { ascending: false }).limit(500)
  if (kind === 'writeoff') q = q.like('auto_key', 'writeoff:%')
  else if (['in', 'out', 'adjust'].includes(kind)) q = q.eq('kind', kind)
  const from = sp.get('from') || '', to = sp.get('to') || ''
  if (ISO_DATE.test(from)) q = q.gte('happened_on', from)
  if (ISO_DATE.test(to)) q = q.lte('happened_on', to)
  const { data, error } = await q
  if (error) return dbError(error.message)
  const list = (data || []) as any[]
  // Bekor qilinganlar: bekor qilish yozuvi shu oraliqdan tashqarida bo'lishi mumkin — alohida so'raladi
  const ids = list.filter((m) => !m.reverses).map((m) => m.id)
  const { data: rev } = ids.length ? await serviceClient().from('wms_moves').select('reverses').in('reverses', ids) : { data: [] as any[] }
  const reversed = new Set(((rev || []) as any[]).map((x) => Number(x.reverses)))
  const moves: WmsJournalRow[] = list.map((m) => ({
    id: m.id, item_id: m.item_id, item: m.item?.name || '—', unit: m.item?.unit || '', kind: m.kind, qty: Number(m.qty),
    unit_price: m.unit_price == null ? null : Number(m.unit_price), reason: m.reason || '', order_number: m.order?.order_number || null,
    happened_on: m.happened_on, employee_name: m.employee_name || '', created_at: m.created_at, reverses: m.reverses,
    reversed: reversed.has(Number(m.id)), tag: m.auto_key || null,
  }))
  return NextResponse.json({ moves })
}

/**
 * POST { kind: 'in' | 'out' | 'writeoff' | 'count', lines: [{ item_id, qty, unit_price? }], reason, happened_on?, order_number?, cause? }
 *  • in    — kirim: qty > 0, narx ixtiyoriy (bir birlik uchun);
 *  • out   — chiqim: qty > 0 (bazaga minus bilan yoziladi); ombordagidan ko'p chiqarib bo'lmaydi;
 *  • writeoff — hisobdan chiqarish (buzilgan, brak, yo'qolgan): chiqim kabi, lekin sabab (cause) majburiy va jurnalda
 *            alohida belgilanadi — keyin «qancha material yo'qotildi» ko'rinadi;
 *  • count — sanash: qty = haqiqatda sanalgan son; farq «Tuzatiş» bo'lib yoziladi (farq yo'q bo'lsa — yozilmaydi).
 * Bir oynadagi qatorlar bitta hujjat (doc_id). Yozuv keyin o'zgartirilmaydi — faqat bekor qilinadi (…/reverse).
 */
export async function POST(req: NextRequest) {
  const r = await wmsActor()
  if ('error' in r) return r.error
  const body = await req.json().catch(() => null)
  const kind = body?.kind as 'in' | 'out' | 'writeoff' | 'count'
  if (!['in', 'out', 'writeoff', 'count'].includes(kind)) return bad('Harakat turi notöğri')
  const cause = WRITEOFF_CAUSES.find((c) => c.value === body?.cause)
  if (kind === 'writeoff' && !cause) return bad('Hisobdan çiqariş sababini tanlang')
  const raw: any[] = Array.isArray(body?.lines) ? body.lines.slice(0, 100) : []
  if (!raw.length) return bad('Kamida bitta material kiriting')
  const note = String(body?.reason ?? '').trim().slice(0, 300)
  if (kind === 'count' && !note) return bad('Tuzatiş sababini yozing')
  if (kind === 'writeoff' && cause!.value === 'other' && note.length < 3) return bad('«Boşqa» sabab uçun izoh yozing')
  const reason = kind === 'writeoff' ? `Hisobdan çiqariş — ${cause!.label}${note ? `: ${note}` : ''}`.slice(0, 300) : note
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
  if ((kind === 'out' || kind === 'writeoff') && orderNumber) {
    const { data } = await db.from('orders').select('id').ilike('order_number', orderNumber).limit(1).maybeSingle()
    if (!data) return bad(`«${orderNumber}» raqamli buyurtma topilmadi`)
    orderId = (data as { id: string }).id
  }

  const doc_id = randomUUID()
  const rows: Record<string, unknown>[] = []
  const changes: StockChange[] = []
  for (const l of lines) {
    const item = byId.get(l.item_id)
    if (!item || item.archived) return bad('Material topilmadi yoki arxivda', 404)
    let qty = l.qty
    if (kind === 'out' || kind === 'writeoff') {
      if (l.qty > item.qty + 1e-9) return bad(`«${item.name}»: omborda ${fmtQty(item.qty)} ${item.unit} bor, ${fmtQty(l.qty)} çiqarib bölmaydi`, 409)
      qty = -l.qty
    } else if (kind === 'count') {
      qty = Math.round((l.qty - item.qty) * 1000) / 1000
      if (qty === 0) continue
    }
    changes.push({ id: item.id, name: item.name, unit: item.unit, min_qty: item.min_qty, before: item.qty, after: Math.round((item.qty + qty) * 1000) / 1000 })
    rows.push({
      item_id: l.item_id, kind: kind === 'count' ? 'adjust' : kind === 'writeoff' ? 'out' : kind, qty, unit_price: l.unit_price, reason,
      ...(kind === 'writeoff' ? { auto_key: `writeoff:${cause!.value}` } : {}),
      order_id: orderId, doc_id, employee_id: r.actor.employeeId, employee_name: r.actor.name,
      ...(happened ? { happened_on: happened } : {}),
    })
  }
  if (!rows.length) return NextResponse.json({ ok: true, written: 0 })
  const { error } = await db.from('wms_moves').insert(rows)
  if (error) return dbError(error.message)
  // Kam qoldi / minus — admin va menejerlarga bildirishnoma (javobdan keyin, fonda)
  await afterResponse('wms-low', () => notifyLowStock(changes, r.actor.employeeId))
  return NextResponse.json({ ok: true, written: rows.length })
}
