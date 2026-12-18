import { NextResponse, type NextRequest } from 'next/server'
import { UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'
import { logActivity } from '@/lib/activity/log'
import { describeChanges } from '@/lib/orders/editDiff'
import { notifyOrderEdited } from '@/lib/notify/notify'
import { POSTPRESS_OPS } from '@/lib/orders/workflow'
import { bookPages, isNoCover, parseSpec, spineFromSpec, tracksFromSpec, validateSpec } from '@/lib/orders/bookSpec'
import { syncWorkLogsWithOrder } from '@/lib/kpi/syncLogs'

export const dynamic = 'force-dynamic'

/**
 * PATCH /api/orders/:id — kitob buyurtmasini tahrirlash (yaratish formasidagi maydonlar bilan bir xil).
 * { itemId, clientId, customerSegment, deadline, deadlineTime ("HH:MM"|null), book: { spec, copies, postpress } }
 *
 * - Bosqich (stage), narx va to'lovlar o'zgarmaydi (narx — alohida "Narx" oynasida).
 * - Karishok: sahifalar soni o'zgarmasa dizayner kiritgani saqlanadi, o'zgarsa jadvaldan qayta hisoblanadi.
 * - Bosmadan keyingi jarayonlar o'zgarsa, bajarilganlari ro'yxatidan endi kerak bo'lmaganlari olib tashlanadi.
 * - Sana: avvalgisi saqlansa (hatto o'tib ketgan bo'lsa ham) qabul qilinadi; yangisi bugundan oldin bo'lmasin.
 *
 * Bitta mahsulotli buyurtma (oddiy yoki UV — kitob texnik ko'rsatkichisiz):
 * { itemId?, clientId, customerSegment, deadline, deadlineTime, item: { name, quantity, total, notes } } — narx ham o'zgaradi.
 */
export async function PATCH(req: NextRequest, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP // Next 15: params — Promise (Tizim 9)
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!['admin', 'manager'].includes(actor.role ?? '')) {
    return NextResponse.json({ error: 'Buyurtmani faqat menejer yoki admin tahrirlay oladi' }, { status: 403 })
  }
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'id notöğri' }, { status: 400 })

  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'Notöğri JSON' }, { status: 400 })

  const isItem = Boolean(body.item && typeof body.item === 'object')
  const itemId = String(body.itemId ?? '')
  if (!isItem && !UUID_RE.test(itemId)) return NextResponse.json({ error: 'itemId notöğri' }, { status: 400 })
  if (isItem && itemId && !UUID_RE.test(itemId)) return NextResponse.json({ error: 'itemId notöğri' }, { status: 400 })
  const clientId = body.clientId ? String(body.clientId) : null
  if (clientId && !UUID_RE.test(clientId)) return NextResponse.json({ error: 'clientId notöğri' }, { status: 400 })
  const customerSegment = body.customerSegment === 'b2b' || body.customerSegment === 'b2c' ? body.customerSegment : null
  const deadline =
    typeof body.deadline === 'string' && /^\d{4}-\d{2}-\d{2}/.test(body.deadline) ? body.deadline.slice(0, 10) : null
  if (!deadline) return NextResponse.json({ error: 'Kerakli sana majburiy' }, { status: 400 })
  // Aniq soat: maydon yuborilgan bo'lsa yangilanadi (null — olib tashlanadi); yuborilmasa — tegilmaydi
  const hasTime = Object.prototype.hasOwnProperty.call(body, 'deadlineTime')
  const deadlineTime = typeof body.deadlineTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(body.deadlineTime) ? body.deadlineTime : null

  if (isItem) return patchItemOrder(params.id, itemId || null, body, { clientId, customerSegment, deadline, hasTime, deadlineTime }, actor)

  const b = (body.book || {}) as Record<string, unknown>
  const spec = parseSpec(b.spec)
  const missing = Object.keys(validateSpec(spec))
  if (missing.length) {
    return NextResponse.json({ error: `Texnik körsatkiç töliq emas: ${missing.join(', ')}` }, { status: 400 })
  }
  const copies = Math.max(1, Math.floor(Number(b.copies) || 1))
  // Jami narx (1 kitob narxi × nusxa) — menejer tahrirlashda qayta hisoblagan bo'lsa. Yuborilmasa — narx o'zgarmaydi
  const price = body.price === undefined || body.price === null || body.price === '' ? null : Math.round(Number(body.price))
  if (price !== null && !(price >= 0 && price < 1e12)) return NextResponse.json({ error: "Narx notöğri" }, { status: 400 })
  const postpress = Array.isArray(b.postpress)
    ? POSTPRESS_OPS.filter((op) => (b.postpress as unknown[]).includes(op))
    : null

  const db = serviceClient()
  // Joriy holat (parallel): buyurtma + kitob
  const [{ data: order }, { data: item }] = await Promise.all([
    db.from('orders').select('id, stage, client_id, deadline, quantity, total_amount, postpress_done, postpress_expected, tracks_expected, tracks_done').eq('id', params.id).maybeSingle(),
    db.from('order_items').select('id, spec, quantity, unit_price').eq('id', itemId).eq('order_id', params.id).maybeSingle(),
  ])
  if (!order) return NextResponse.json({ error: 'Buyurtma topilmadi' }, { status: 404 })
  if (!item) return NextResponse.json({ error: 'Kitob bu buyurtmaga tegişli emas' }, { status: 400 })

  const oldDeadline = order.deadline ? String(order.deadline).slice(0, 10) : null
  const todayTashkent = new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10)
  if (deadline !== oldDeadline && deadline < todayTashkent) {
    return NextResponse.json({ error: 'Kerakli sana bugundan oldin bölişi mumkin emas' }, { status: 400 })
  }

  const oldSpec = parseSpec(item.spec)
  // Sahifalar, format yoki tikiş o'zgarmagan bo'lsa — dizayner tuzatgan karishok saqlanadi;
  // aks holda qayta hisoblanadi (A5 / Nitko şveyka — booklet, sahifalar ×2)
  const sameBook = spec.pages === oldSpec.pages && spec.format === oldSpec.format && (spec.stitching || '') === (oldSpec.stitching || '')
    && Boolean(spec.bookletFile) === Boolean(oldSpec.bookletFile) && (spec.coverType || 'soft') === (oldSpec.coverType || 'soft') && (spec.binding || '') === (oldSpec.binding || '')
  spec.spineMm = sameBook && oldSpec.spineMm ? oldSpec.spineMm : spineFromSpec(spec)

  const nowIso = new Date().toISOString()
  const orderPatch: Record<string, unknown> = {
    client_id: clientId,
    customer_segment: customerSegment,
    deadline,
    order_name: spec.title,
    quantity: copies,
    description: `${spec.format}, ${spec.pages} sahifa, ${copies} nusxa`,
    updated_at: nowIso,
  }
  if (hasTime) orderPatch.deadline_time = deadlineTime
  if (price !== null) orderPatch.total_amount = price
  // Muqovasiz <-> muqovali almashsa — bosma treklari ham (muqovasizda faqat Bosma PDF)
  if (isNoCover(spec) !== isNoCover(oldSpec)) {
    const tracks = tracksFromSpec(spec)
    orderPatch.tracks_expected = tracks
    orderPatch.tracks_done = ((order.tracks_done as string[] | null) || []).filter((t) => (tracks as string[]).includes(t))
  }
  if (postpress) {
    orderPatch.postpress_expected = postpress
    orderPatch.postpress_done = ((order.postpress_done as string[] | null) || []).filter((op) => postpress.includes(op as never))
  }

  const [oRes, iRes] = await Promise.all([
    db.from('orders').update(orderPatch).eq('id', params.id),
    db.from('order_items').update({
      name: spec.title.slice(0, 200),
      quantity: copies,
      notes: `${spec.format}, ${spec.pages} sahifa`,
      spec,
      ...(price !== null ? { unit_price: Math.round(price / copies), total_price: price } : {}),
    }).eq('id', itemId),
  ])
  const err = oRes.error || iRes.error
  if (err) {
    return NextResponse.json({ error: err.code === '23503' ? 'Mijoz topilmadi' : err.message }, { status: err.code === '23503' ? 404 : 500 })
  }

  // Bet soni yoki nusxa o'zgargan bo'lsa — bajarilgan ishlar ballari ham to'g'rilanadi (lib/kpi/syncLogs.ts)
  await syncWorkLogsWithOrder(params.id, bookPages(spec) || spec.pages || null, copies || null)

  // Mijoz almashtirilgan bo'lsa — buyurtmalar sonini ko'chiramiz (parallel, xato bo'lsa ham asosiy saqlash bekor bo'lmaydi)
  if ((order.client_id || null) !== clientId) {
    const bump = async (id: string, delta: number) => {
      const { data: c } = await db.from('clients').select('total_orders').eq('id', id).maybeSingle()
      if (c) await db.from('clients').update({ total_orders: Math.max(0, (c.total_orders || 0) + delta) }).eq('id', id)
    }
    await Promise.all([
      order.client_id ? bump(order.client_id as string, -1) : null,
      clientId ? bump(clientId, +1) : null,
    ])
  }

  // Narx o'zgargan bo'lsa — to'langan summa va qarz qayta hisoblanadi (to'lovlar jadvalidan)
  if (price !== null && Number(order.total_amount || 0) !== price) {
    const { error: rpcErr } = await db.rpc('orders_recalc_paid', { p_order: params.id })
    if (rpcErr) console.error('orders_recalc_paid:', rpcErr.message)
  }

  // Nima o'zgardi — odam o'qiydigan ro'yxat (Tarix va dizaynerga ogohlantirish uchun)
  const oldCopies = Number((item as any).quantity) || Number((order as any).quantity) || null
  const oldUnit = (item as any).unit_price != null ? Number((item as any).unit_price) : (order as any).total_amount != null && oldCopies ? Number((order as any).total_amount) / oldCopies : null
  const changes = describeChanges(
    { spec: oldSpec, copies: oldCopies, deadline: oldDeadline, clientId: (order.client_id as string | null) || null, unitPrice: oldUnit },
    { spec, copies, deadline, clientId, unitPrice: price !== null ? price / copies : oldUnit },
  )

  // Tarix: buyurtma tahrirlandi — nima o'zgargani bilan
  await logActivity({ actor, action: 'order_edit', orderId: params.id, details: { changes, stage: (order as any).stage ?? null } })

  // Dizayn bosqichidagi buyurtma tahrirlandi — dizaynerga ogohlantirish (ovoz + oyna; dizayn kartasida "Ko'rdim" bosilguncha turadi)
  if (changes.length && ['design', 'design_ready'].includes(String((order as any).stage))) {
    await notifyOrderEdited(params.id, changes, actor.employeeId)
  }

  return NextResponse.json({ ok: true, spineMm: spec.spineMm })
}

const fmtSom = (n: number) => `${Math.round(n).toLocaleString('ru-RU').replace(/,/g, ' ')} söm`

/** Bitta mahsulotli buyurtma (oddiy yoki UV): nomi, soni, jami narx, izoh, mijoz va sana. Bosqich o'zgarmaydi */
async function patchItemOrder(
  orderId: string,
  itemId: string | null,
  body: Record<string, any>,
  f: { clientId: string | null; customerSegment: string | null; deadline: string; hasTime: boolean; deadlineTime: string | null },
  actor: NonNullable<Awaited<ReturnType<typeof getFileActor>>>,
) {
  const it = body.item as Record<string, unknown>
  const name = String(it.name ?? '').trim().slice(0, 200)
  if (!name) return NextResponse.json({ error: 'Mahsulot yoki xizmat nomini yozing' }, { status: 400 })
  const quantity = Math.floor(Number(it.quantity) || 0)
  if (!(quantity >= 1 && quantity <= 100_000)) return NextResponse.json({ error: 'Sonini kiriting (1 dan 100 000 gaça)' }, { status: 400 })
  const total = Math.round(Number(it.total) || 0)
  if (!(total >= 0 && total < 1e12)) return NextResponse.json({ error: 'Narx notöğri' }, { status: 400 })
  const notes = it.notes ? String(it.notes).trim().slice(0, 1000) : null

  const db = serviceClient()
  const [{ data: order }, { data: item }] = await Promise.all([
    db.from('orders').select('id, stage, line, client_id, deadline, quantity, total_amount, order_name').eq('id', orderId).maybeSingle(),
    itemId ? db.from('order_items').select('id, spec').eq('id', itemId).eq('order_id', orderId).maybeSingle() : Promise.resolve({ data: null }),
  ])
  if (!order) return NextResponse.json({ error: 'Buyurtma topilmadi' }, { status: 404 })
  if (itemId && !item) return NextResponse.json({ error: 'Mahsulot bu buyurtmaga tegişli emas' }, { status: 400 })
  if ((item as { spec?: unknown } | null)?.spec) return NextResponse.json({ error: 'Bu kitob buyurtmasi — kitob formasida tahrirlang' }, { status: 400 })

  const oldDeadline = order.deadline ? String(order.deadline).slice(0, 10) : null
  const todayTashkent = new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10)
  if (f.deadline !== oldDeadline && f.deadline < todayTashkent) {
    return NextResponse.json({ error: 'Kerakli sana bugundan oldin bölişi mumkin emas' }, { status: 400 })
  }

  const isUv = order.line === 'uv'
  const orderPatch: Record<string, unknown> = {
    client_id: f.clientId,
    customer_segment: f.customerSegment,
    deadline: f.deadline,
    order_name: name,
    quantity,
    total_amount: total,
    description: [isUv ? `UV pechat: ${name}, ${quantity} dona` : `${name}, ${quantity} dona`, notes ? `Izoh: ${notes}` : ''].filter(Boolean).join(' | '),
    updated_at: new Date().toISOString(),
  }
  if (f.hasTime) orderPatch.deadline_time = f.deadlineTime
  const itemFields = { name, quantity, unit_price: Math.round(total / quantity), total_price: total, notes }

  const { error: oErr } = await db.from('orders').update(orderPatch).eq('id', orderId)
  if (oErr) return NextResponse.json({ error: oErr.code === '23503' ? 'Mijoz topilmadi' : oErr.message }, { status: oErr.code === '23503' ? 404 : 500 })
  let savedItemId = itemId
  if (itemId) {
    const { error } = await db.from('order_items').update(itemFields).eq('id', itemId)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  } else {
    // Eski buyurtmada mahsulot qatori yo'q edi — qo'shiladi
    const { data, error } = await db.from('order_items').insert({ ...itemFields, order_id: orderId }).select('id').single()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    savedItemId = (data as { id: string }).id
  }

  if ((order.client_id || null) !== f.clientId) {
    const bump = async (id: string, delta: number) => {
      const { data: c } = await db.from('clients').select('total_orders').eq('id', id).maybeSingle()
      if (c) await db.from('clients').update({ total_orders: Math.max(0, (c.total_orders || 0) + delta) }).eq('id', id)
    }
    await Promise.all([order.client_id ? bump(order.client_id as string, -1) : null, f.clientId ? bump(f.clientId, +1) : null])
  }
  if (Number(order.total_amount || 0) !== total) {
    const { error: rpcErr } = await db.rpc('orders_recalc_paid', { p_order: orderId })
    if (rpcErr) console.error('orders_recalc_paid:', rpcErr.message)
  }

  // Nima o'zgardi — Tarix va dizaynerga ogohlantirish uchun
  const changes: string[] = []
  if ((order.order_name || '') !== name) changes.push(`Nomi: ${order.order_name || '—'} → ${name}`)
  if (Number(order.quantity || 0) !== quantity) changes.push(`Soni: ${order.quantity ?? '—'} → ${quantity}`)
  if (Number(order.total_amount || 0) !== total) changes.push(`Narx: ${fmtSom(Number(order.total_amount || 0))} → ${fmtSom(total)}`)
  if (oldDeadline !== f.deadline) changes.push(`Kerakli sana: ${oldDeadline || '—'} → ${f.deadline}`)
  if ((order.client_id || null) !== f.clientId) changes.push('Mijoz almaştirildi')

  await logActivity({ actor, action: 'order_edit', orderId, details: { changes, stage: order.stage ?? null } })
  if (changes.length && ['design', 'design_ready'].includes(String(order.stage))) {
    await notifyOrderEdited(orderId, changes, actor.employeeId)
  }
  return NextResponse.json({ ok: true, itemId: savedItemId })
}
