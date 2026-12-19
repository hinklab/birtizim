import { convertDesignRequest } from '@/lib/design/convert'
import { timed } from '@/lib/perf/serverTiming'
import { NextResponse, type NextRequest } from 'next/server'
import { UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'
import { logActivity } from '@/lib/activity/log'
import { notifyNewWork } from '@/lib/notify/notify'
import { notifyClient } from '@/lib/clientBot/notify'
import { POSTPRESS_OPS } from '@/lib/orders/workflow'
import { isNoCover, parseSpec, postpressFromSpec, validateSpec, type BookSpec } from '@/lib/orders/bookSpec'
import { leadEvent, seesAllLeads } from '@/lib/crm/leads'
import { clientHasNoPhone } from '@/lib/clients/rules'
import { cleanRequestId, doneByRequest } from '@/lib/activity/requestOnce'
import { autoLinkLeadToOrder } from '@/lib/crm/autoLinkOrder'
import { afterResponse } from '@/lib/server/afterResponse'

export const dynamic = 'force-dynamic'

const TRACKS = ['muqova', 'pechat'] as const
const MAX_BOOKS = 30
/** Bitta kitobning nusxasi — xato kiritilgan son (masalan 100000) ballarni behad oşirib yubormasin */
const MAX_COPIES = 20_000

type ItemInput = { name?: unknown; quantity?: unknown; unitPrice?: unknown; totalPrice?: unknown; notes?: unknown }
type Intake = 'pdf' | 'design'
type BookInput = { spec: BookSpec; copies: number; price: number; postpress: string[]; notes: string | null; intakeType: Intake; directPrint: boolean }

/**
 * POST — saytdan yangi buyurtma yaratish.
 *
 * Kitob buyurtmasida HAR BIR KITOB ALOHIDA BUYURTMA (alohida Kanban kartasi) bo'ladi — sifat va har bir
 * kitob nazorati uchun. Kanban'da bir ustundagi bir mijozning kitoblari bitta katta kartaga birlashadi.
 *
 * { clientId, deadline (YYYY-MM-DD|null), deadlineTime ("HH:MM"|null — shoshilinch muddatda), isUrgent, tracksExpected, intakeType, customerSegment,
 *   books: [{ spec: BookSpec, copies, price?, postpress?: string[], notes? }] }
 * → { orders: [{ orderId, orderNumber, itemId }] }   (books tartibida)
 *
 * Kitob bo'lmagan eski format: { items: [...], totalAmount, quantity, description } → bitta buyurtma.
 */
async function handlePOST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  // Buyurtmani faqat ofis yozadi (B8, 2026-11-26): seh xodimi o'zi buyurtma ochib, unga ball yozib olmasin
  if (!['admin', 'manager', 'sales'].includes(String(actor.role || '').toLowerCase())) {
    return NextResponse.json({ error: 'Buyurtmani faqat admin, menejer yoki sotuvçi yoza oladi' }, { status: 403 })
  }

  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: "Notöğri JSON" }, { status: 400 })

  const clientId = body.clientId ? String(body.clientId) : null
  if (clientId && !UUID_RE.test(clientId)) return NextResponse.json({ error: "clientId notöğri" }, { status: 400 })
  // Javob yo'lda yo'qolib, xodim qayta bosgan bo'lsa — buyurtma ikkinchi marta yozilmaydi, yozilganlari qaytariladi (Tizim 4)
  const requestId = cleanRequestId(body.requestId)
  // Takror tekshiruvi va mijoz telefoni — bir vaqtda (Tizim 10: buyurtma yaratish 2–6 s edi, so'rovlar ketma-ket kutilardi)
  const [doneRows, clientRow] = await Promise.all([
    doneByRequest(requestId, 'order_create'),
    clientId ? serviceClient().from('clients').select('phone_primary').eq('id', clientId).maybeSingle() : Promise.resolve({ data: null }),
  ])
  const doneIds = doneRows.map((r) => r.order_id).filter(Boolean) as string[]
  if (doneIds.length) {
    const { data: prev } = await serviceClient().from('orders').select('id, order_number, order_items(id)').in('id', doneIds)
    const num = (o: any) => Number(String(o.order_number || '').replace(/\D/g, '')) || 0
    const list = ((prev || []) as any[]).sort((a, b) => num(a) - num(b))
    const want = Array.isArray(body.books) && body.books.length ? Math.min(body.books.length, MAX_BOOKS) : 1
    if (list.length !== want) return NextResponse.json({ error: 'Buyurtma allaqaçon yozilgan. Taxtani yangilab tekşiring.' }, { status: 409 })
    return NextResponse.json({ orders: list.map((o) => ({ orderId: o.id, orderNumber: o.order_number, itemId: o.order_items?.[0]?.id ?? null })), duplicate: true })
  }

  // Telefon majburiy (egasi, 2026-12-03): raqami yöq mijozga buyurtma yozilmaydi — formada avval raqam kiritiladi
  const cl = clientRow.data as { phone_primary?: string | null } | null
  if (cl && clientHasNoPhone(cl)) {
    return NextResponse.json({ error: 'Mijozning telefon raqami kiritilmagan. Avval raqamni kiriting.' }, { status: 400 })
  }

  const deadline =
    typeof body.deadline === 'string' && /^\d{4}-\d{2}-\d{2}/.test(body.deadline) ? body.deadline.slice(0, 10) : null
  if (Array.isArray(body.books) && body.books.length && !deadline) {
    return NextResponse.json({ error: 'Kerakli sana majburiy' }, { status: 400 })
  }
  // Shoshilinch muddatning aniq soati (Toshkent vaqti)
  const deadlineTime = deadline && typeof body.deadlineTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(body.deadlineTime)
    ? body.deadlineTime : null
  // Toshkent vaqti bo'yicha bugundan oldingi sana qabul qilinmaydi
  const todayTashkent = new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10)
  if (deadline && deadline < todayTashkent) {
    return NextResponse.json({ error: 'Kerakli sana bugundan oldin bölişi mumkin emas' }, { status: 400 })
  }
  // UV pechat (egasi, 2026-12-07): kitob emas — bitta oddiy buyurtma (mahsulot, soni, narxi). Bosma treki yöq:
  // PDF buyurtma / Dizayn → UV ustuni (stage 'print') → Tayyor
  const isUv = body.line === 'uv'
  if (isUv && (Array.isArray(body.books) && body.books.length)) {
    return NextResponse.json({ error: 'UV buyurtmada kitob bölmaydi' }, { status: 400 })
  }
  if (isUv && !deadline) return NextResponse.json({ error: 'Kerakli sana majburiy' }, { status: 400 })
  if (isUv && !(Array.isArray(body.items) && body.items.some((i: any) => String(i?.name ?? '').trim()))) {
    return NextResponse.json({ error: 'UV mahsulot nomini kiriting' }, { status: 400 })
  }
  const tracksExpected: string[] = isUv ? [] : Array.isArray(body.tracksExpected)
    ? TRACKS.filter((t) => body.tracksExpected.includes(t))
    : ['pechat']
  const intakeType: Intake = body.intakeType === 'pdf' ? 'pdf' : 'design'
  const customerSegment = body.customerSegment === 'b2b' || body.customerSegment === 'b2c' ? body.customerSegment : null
  // PDF tayyor → "PDF buyurtma" ustuni; aks holda → to'g'ridan-to'g'ri dizaynerga ("Dizayn TY")
  const stageFor = (it: Intake) => (it === 'pdf' ? 'reception' : 'design_ready')

  // ── Kitoblar: har birining texnik ko'rsatkichi to'liq bo'lishi shart
  const rawBooks: unknown[] = Array.isArray(body.books) ? body.books.slice(0, MAX_BOOKS) : []
  const books: BookInput[] = []
  for (let i = 0; i < rawBooks.length; i++) {
    const b = (rawBooks[i] || {}) as Record<string, unknown>
    const spec = parseSpec(b.spec)
    const missing = Object.keys(validateSpec(spec))
    if (missing.length) {
      return NextResponse.json(
        { error: `${i + 1}-kitobning texnik körsatkiçi töliq emas: ${missing.join(', ')}`, bookIndex: i },
        { status: 400 }
      )
    }
    if (Math.floor(Number(b.copies) || 1) > MAX_COPIES) {
      return NextResponse.json({ error: `${i + 1}-kitob: nusxa soni ${MAX_COPIES.toLocaleString('ru-RU')} dan oşmasin`, bookIndex: i }, { status: 400 })
    }
    books.push({
      spec,
      copies: Math.max(1, Math.floor(Number(b.copies) || 1)),
      price: Math.max(0, Number(b.price) || 0),
      postpress: Array.isArray(b.postpress)
        ? POSTPRESS_OPS.filter((op) => (b.postpress as unknown[]).includes(op))
        : postpressFromSpec(spec),
      notes: b.notes ? String(b.notes).slice(0, 1000) : null,
      // kitobning o'z turi (ichki blok PDF'i bor-yo'qligiga qarab); bo'lmasa umumiy tur
      intakeType: b.intakeType === 'pdf' || b.intakeType === 'design' ? b.intakeType : intakeType,
      // "Fayl tayyor" + dizaynerga yuborilmaydi: arxivdagi tayyor fayl va muqova bilan to'g'ridan-to'g'ri bosmaga
      directPrint: b.directPrint === true,
    })
    if (b.directPrint === true) {
      const srcId = String(b.archiveFileId ?? '')
      const bad = (msg: string) => NextResponse.json({ error: `${i + 1}-kitob: ${msg}`, bookIndex: i }, { status: 400 })
      if (!UUID_RE.test(srcId) || !clientId) return bad("to'g'ridan-to'g'ri bosma uçun mijoz arxividan fayl tanlang")
      if (spec.coverSource === 'design') return bad('muqova "Dizayn kerak" — dizaynerga yuboriladi')
      const noCover = isNoCover(spec)
      const dbc = serviceClient()
      const { data: src } = await dbc.from('order_files').select('order_id, status, deleted_at').eq('id', srcId).maybeSingle()
      const { data: so } = src ? await dbc.from('orders').select('client_id').eq('id', src.order_id).maybeSingle() : { data: null }
      if (!src || src.status !== 'uploaded' || src.deleted_at || so?.client_id !== clientId) return bad('arxivdagi fayl topilmadi')
      const { count } = await dbc.from('order_files').select('id', { count: 'exact', head: true })
        .eq('order_id', src.order_id).eq('status', 'uploaded').is('deleted_at', null).neq('kind', 'chat').ilike('file_name', '%.cdr')
      if (!count && !noCover) return bad("bu fayl olingan buyurtmada muqova Corel (.cdr) fayli yöq — dizaynerga yuboring")
    }
  }

  const db = serviceClient()

  // ── Kitob buyurtmalari: hammasi BITTA RPC'da, bitta tranzaksiyada (create_book_orders).
  // Oldin har kitobga 4 ta ketma-ket so'rov edi — uzoqdagi bazada har biri ~0.4 s.
  if (books.length) {
    const payload = books.map((b) => {
      const intake = b.intakeType
      return {
        order: {
          order_name: b.spec.title,
          manager_id: actor.employeeId,
          hashtags: [],
          stage: b.directPrint ? 'print' : stageFor(intake),
          status: b.directPrint ? 'printing' : intake === 'pdf' ? 'new' : 'approval',
          intake_type: intake,
          customer_segment: customerSegment,
          postpress_expected: b.postpress,
          postpress_done: [],
          deadline,
          is_urgent: Boolean(body.isUrgent),
          description: [`${b.spec.format}, ${b.spec.pages} sahifa, ${b.copies} nusxa`, b.notes ? `Izoh: ${b.notes}` : ''].filter(Boolean).join(' | '),
          quantity: b.copies,
          total_amount: b.price,
          prepayment_amount: 0,
          remaining_amount: b.price,
          remaining_paid: false,
          tracks_expected: isNoCover(b.spec) ? ['pechat'] : tracksExpected,
          tracks_done: [],
        },
        item: {
          name: b.spec.title.slice(0, 200),
          quantity: b.copies,
          unit_price: b.copies ? Math.round(b.price / b.copies) : b.price,
          total_price: b.price,
          notes: `${b.spec.format}, ${b.spec.pages} sahifa`,
          spec: b.spec,
        },
      }
    })
    const { data, error } = await db.rpc('create_book_orders', {
      p_orders: payload,
      p_client_id: clientId,
      p_changed_by: `web:${actor.email ?? actor.userId}`,
    })
    if (error) {
      // 23503 — mijoz (yoki menejer) topilmadi
      const status = error.code === '23503' ? 404 : 500
      return NextResponse.json({ error: error.code === '23503' ? 'Mijoz topilmadi' : `Buyurtma yaratilmadi: ${error.message}` }, { status })
    }
    const made = (data || []) as { orderId: string; orderNumber: string; itemId: string | null }[]
    // Yaratilgandan keyingi ishlar bir-biriga bog'liq emas — bir vaqtda bajariladi (Tizim 10; oldin ketma-ket kutilardi):
    const leadId = body.leadId ? String(body.leadId) : null
    await Promise.all([
      // Aniq soat — alohida yoziladi (create_book_orders funksiyasi ustunlar ro'yxati bilan ishlaydi)
      (async () => {
        if (!deadlineTime || !made.length) return
        const { error: tErr } = await db.from('orders').update({ deadline_time: deadlineTime }).in('id', made.map((o) => o.orderId))
        if (tErr) console.error('deadline_time:', tErr.message)
      })(),
      // Tarix: har bir yangi buyurtma (kitob) — kim yozgani. Takroriy bosishdan himoya shu yozuvga tayanadi — javobdan oldin yoziladi
      ...made.map((o) => logActivity({ actor, action: 'order_create', orderId: o.orderId, details: requestId ? { requestId } : {} })),
      (async () => {
        // CRM: lid kartasidan "Buyurtma yoziş" — lid birinçi buyurtmaga bog'lanadi va "Jarayon"ga ötadi
        let leadLinked = false
        if (leadId && UUID_RE.test(leadId) && made.length) {
          const { data: lead } = await db.from('leads').select('id, stage, assigned_to, first_contact_at, order_id').eq('id', leadId).maybeSingle()
          const mine = lead && (seesAllLeads(actor) || !lead.assigned_to || lead.assigned_to === actor.employeeId)
          if (lead && mine && !lead.order_id) {
            const now = new Date().toISOString()
            // .is('order_id', null) — tugma ikki marta bosilsa, lid ikkinchi buyurtmaga o'tib ketmasin
            const { data: upd, error: linkErr } = await db.from('leads').update({
              order_id: made[0].orderId, client_id: clientId, stage: 'in_progress', updated_at: now,
              first_contact_at: lead.first_contact_at ?? now, reason_id: null, reason_note: null, next_contact_at: null,
              ...(lead.assigned_to ? {} : { assigned_to: actor.employeeId }),
            }).eq('id', leadId).is('order_id', null).select('id')
            if (linkErr) console.error('lead link:', linkErr.message)
            if (upd?.length) await leadEvent({ leadId, actorId: actor.employeeId, type: 'order_link', fromStage: lead.stage, toStage: 'in_progress', note: made.map((o) => o.orderNumber).join(', ') })
            leadLinked = true
          } else if (lead?.order_id) leadLinked = true // lid allaqaçon boğlangan — boşqa lid qidirilmaydi
        }
        // Lid kartasidan emas, to'g'ridan-to'g'ri yozilgan buyurtma — mijozning ochiq lidi bo'lsa, o'zi bog'lanadi (Sotuv 1)
        if (!leadLinked && made.length) {
          await autoLinkLeadToOrder({ clientId, orderId: made[0].orderId, orderNumbers: made.map((o) => o.orderNumber), line: 'main', actorId: actor.employeeId })
        }
      })(),
      // Dizayn so'rovidan (buyurtmasiz dizayn) — chat va tasdiqlangan muqova birinchi buyurtmaga ko'chadi
      made.length ? convertDesignRequest(body.designRequestId, made[0].orderId, made[0].itemId, actor) : null,
    ])
    // Bildirishnomalar (xodimlarga yangi ish, mijozga Telegram) — javob ketgandan keyin, fonda: menejer ularni kutmaydi
    await afterResponse('order-create', () => Promise.allSettled([
      ...made.map((o) => notifyNewWork(o.orderId, null, actor.employeeId)),
      ...made.map((o) => notifyClient(o.orderId)),
    ]))
    return NextResponse.json({ orders: made })
  }

  if (clientId) {
    const { data: c } = await db.from('clients').select('id').eq('id', clientId).maybeSingle()
    if (!c) return NextResponse.json({ error: 'Mijoz topilmadi' }, { status: 404 })
  }

  async function nextOrderNumber(): Promise<string> {
    let lastErr: string | null = null
    for (let attempt = 0; attempt < 3; attempt++) {
      const { data, error } = await db.rpc('get_next_order_number')
      if (!error && data) return data as string
      lastErr = error?.message ?? null
    }
    throw new Error(`Buyurtma raqami olinmadi: ${lastErr ?? "noma'lum"}`)
  }

  async function insertOrder(intake: Intake, fields: Record<string, unknown>) {
    const startStage = stageFor(intake)
    const orderNumber = await nextOrderNumber()
    const { data: order, error } = await db
      .from('orders')
      .insert({
        order_number: orderNumber,
        client_id: clientId,
        manager_id: actor!.employeeId,
        hashtags: [],
        stage: startStage,
        status: intake === 'pdf' ? 'new' : 'approval',
        intake_type: intake,
        customer_segment: customerSegment,
        postpress_done: [],
        deadline,
        ...(deadlineTime ? { deadline_time: deadlineTime } : {}),
        is_urgent: Boolean(body.isUrgent),
        prepayment_amount: 0,
        remaining_paid: false,
        tracks_expected: tracksExpected,
        tracks_done: [],
        ...fields,
      })
      .select('id, order_number')
      .single()
    if (error || !order) throw new Error(`Buyurtma yaratilmadi: ${error?.message ?? "noma'lum"}`)
    await db.from('order_stage_history').insert({ order_id: order.id, stage: startStage, changed_by: `web:${actor!.email ?? actor!.userId}` })
    return order as { id: string; order_number: string }
  }

  const created: { orderId: string; orderNumber: string; itemId: string | null }[] = []
  try {
    {
      // Kitob bo'lmagan eski format — bitta buyurtma (kitoblar yuqorida RPC orqali yaratiladi)
      const totalAmount = Math.max(0, Number(body.totalAmount) || 0)
      const items = (Array.isArray(body.items) ? (body.items as ItemInput[]) : [])
        .map((i) => ({
          name: String(i?.name ?? '').trim().slice(0, 200),
          quantity: Math.min(MAX_COPIES, Math.max(1, Math.floor(Number(i?.quantity) || 1))),
          unit_price: Math.max(0, Number(i?.unitPrice) || 0),
          total_price: Math.max(0, Number(i?.totalPrice) || 0),
          notes: i?.notes ? String(i.notes).slice(0, 1000) : null,
        }))
        .filter((i) => i.name)
        .slice(0, 50)
      const order = await insertOrder(intakeType, {
        description: body.description ? String(body.description).slice(0, 4000) : null,
        ...(isUv ? { line: 'uv', order_name: String(body.items[0]?.name ?? '').trim().slice(0, 200) || 'UV pechat' } : {}),
        // Oddiy buyurtma (kitob qo'shimchasi yo'q kompaniya): kartada mahsulot yoki xizmat nomi ko'rinadi
        ...(!isUv && typeof body.orderName === 'string' && body.orderName.trim() ? { order_name: body.orderName.trim().slice(0, 200) } : {}),
        quantity: Math.min(MAX_COPIES, Math.max(1, Math.floor(Number(body.quantity) || 1))),
        total_amount: totalAmount,
        remaining_amount: totalAmount,
        postpress_expected: [],
      })
      // Avval ro'yxatga: mahsulot qatori yozilmasa, pastdagi catch buyurtmani ham o'chiradi (mahsulotsiz buyurtma qolmasin)
      created.push({ orderId: order.id, orderNumber: order.order_number, itemId: null })
      if (items.length) {
        const { error: itemErr } = await db.from('order_items').insert(items.map((i) => ({ ...i, order_id: order.id })))
        if (itemErr) throw new Error(`Mahsulot yozilmadi: ${itemErr.message}`)
      }
    }
  } catch (e: any) {
    // Yarim yaratilgan buyurtmalar qolmasin
    if (created.length) await db.from('orders').delete().in('id', created.map((c) => c.orderId))
    return NextResponse.json({ error: e?.message || 'Buyurtma yaratilmadi' }, { status: 500 })
  }

  await Promise.all([
    (async () => {
      if (!clientId) return
      const nowIso = new Date().toISOString()
      const { data: c } = await db.from('clients').select('total_orders, status').eq('id', clientId).maybeSingle()
      await db
        .from('clients')
        .update({
          total_orders: (c?.total_orders || 0) + created.length,
          last_order_date: nowIso,
          status: c?.status === 'vip' ? 'vip' : 'active',
          updated_at: nowIso,
        })
        .eq('id', clientId)
    })(),
    ...created.map((o) => logActivity({ actor, action: 'order_create', orderId: o.orderId, details: requestId ? { requestId } : {} })),
    // Mijozning ochiq lidi bo'lsa — buyurtma unga o'zi bog'lanadi (Sotuv 1)
    created.length ? autoLinkLeadToOrder({ clientId, orderId: created[0].orderId, orderNumbers: created.map((o) => o.orderNumber), line: isUv ? 'uv' : 'main', actorId: actor!.employeeId }) : null,
    created.length ? convertDesignRequest(body.designRequestId, (created[0] as any).orderId, (created[0] as any).itemId ?? null, actor!) : null,
  ])
  // Bildirishnomalar — javob ketgandan keyin, fonda
  await afterResponse('order-create', () => Promise.allSettled([
    ...created.map((o) => notifyNewWork(o.orderId, null, actor!.employeeId)),
    ...created.map((o) => notifyClient(o.orderId)),
  ]))
  return NextResponse.json({ orders: created })
}

// Javobga server vaqti (lib/perf/serverTiming.ts): app, actor, db, dbn
export const POST = timed(handlePOST)
