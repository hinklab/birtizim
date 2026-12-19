import { NextResponse, type NextRequest } from 'next/server'
import { timed } from '@/lib/perf/serverTiming'
import { UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'
import {
  MISSING, NEEDS_MIGRATION, canReview, canUseDesignChat, cleanMedia, markDesignRead, notifyDesignChat, roleOf, type ChatTarget,
} from '@/lib/design/chat'

export const dynamic = 'force-dynamic'

// Dizayn chati (2026-12-02): menejer ↔ dizayner yozishmasi — buyurtma (orderId) yoki dizayn so'rovi (requestId) ichida.
//  GET   ?orderId=… | ?requestId=…  [&read=1]          → { messages, me }
//  POST  { orderId|requestId, text?, fileId?, media?, version?: boolean }
//          fileId — buyurtma fayli (order_files); media — so'rov chatiga yuklangan fayl (design/req/…) yoki CRM media
//  POST  { orderId|requestId, forward: [{ text, at, from, media }] }  → CRM mijoz chatidan yuborish (menejer)
//  PATCH { id, review: 'approved'|'changes', note? }    → variant bo'yicha qaror (menejer, sotuvchi, admin)

const SELECT = 'id, order_id, request_id, author_id, author_role, text, file_id, media, forwarded_from, forwarded_at, version, review, review_note, reviewed_by, reviewed_at, created_at, ' +
  'author:employees!design_messages_author_id_fkey(full_name), reviewer:employees!design_messages_reviewed_by_fkey(full_name), ' +
  'file:order_files(id, file_name, content_type, size_bytes, kind, status, deleted_at)'

const one = (v: any) => (Array.isArray(v) ? v[0] : v) ?? null

function shape(r: any) {
  const f = one(r.file)
  return {
    id: r.id, orderId: r.order_id, requestId: r.request_id, authorId: r.author_id, authorRole: r.author_role, authorName: one(r.author)?.full_name || null,
    text: r.text, media: r.media || null,
    file: f && !f.deleted_at && f.status === 'uploaded' ? { id: f.id, name: f.file_name, contentType: f.content_type, size: Number(f.size_bytes) || null, kind: f.kind } : null,
    fileGone: Boolean(r.file_id && (!f || f.deleted_at)),
    forwardedFrom: r.forwarded_from, forwardedAt: r.forwarded_at,
    version: r.version, review: r.review, reviewNote: r.review_note, reviewedBy: one(r.reviewer)?.full_name || null, reviewedAt: r.reviewed_at,
    createdAt: r.created_at,
  }
}

async function guard() {
  const actor = await getFileActor()
  if (!actor) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  if (!canUseDesignChat(actor)) return { error: NextResponse.json({ error: 'Dizayn chati faqat menejer, sotuvçi, admin va dizayner uçun' }, { status: 403 }) }
  return { actor }
}

/** orderId yoki requestId — bittasi; mavjudligi tekshiriladi */
async function targetOf(src: { orderId?: unknown; requestId?: unknown }): Promise<ChatTarget | NextResponse> {
  const orderId = src.orderId ? String(src.orderId) : ''
  const requestId = src.requestId ? String(src.requestId) : ''
  const db = serviceClient()
  if (UUID_RE.test(orderId)) {
    const { data } = await db.from('orders').select('id').eq('id', orderId).maybeSingle()
    return data ? { orderId } : NextResponse.json({ error: 'Buyurtma topilmadi' }, { status: 404 })
  }
  if (UUID_RE.test(requestId)) {
    const { data, error } = await db.from('design_requests').select('id').eq('id', requestId).maybeSingle()
    if (error) return NextResponse.json(MISSING(error.message) ? NEEDS_MIGRATION : { error: error.message }, { status: MISSING(error.message) ? 409 : 500 })
    return data ? { requestId } : NextResponse.json({ error: "Dizayn sörovi topilmadi" }, { status: 404 })
  }
  return NextResponse.json({ error: 'orderId yoki requestId kerak' }, { status: 400 })
}
const colOf = (t: ChatTarget) => (t.orderId ? { order_id: t.orderId } : { request_id: t.requestId })

async function handleGET(req: NextRequest) {
  const { actor, error } = await guard()
  if (error) return error
  const sp = req.nextUrl.searchParams
  const t = await targetOf({ orderId: sp.get('orderId'), requestId: sp.get('requestId') })
  if (t instanceof NextResponse) return t
  let q = serviceClient().from('design_messages').select(SELECT).order('created_at').limit(1000)
  q = t.orderId ? q.eq('order_id', t.orderId) : q.eq('request_id', t.requestId!)
  const { data, error: e } = await q
  if (e) return NextResponse.json(MISSING(e.message) ? { messages: [], ...NEEDS_MIGRATION } : { error: e.message }, { status: MISSING(e.message) ? 200 : 500 })
  if (sp.get('read') === '1') await markDesignRead(t, actor!.employeeId).catch(() => {})
  return NextResponse.json({ messages: (data || []).map(shape), me: { id: actor!.employeeId, role: roleOf(actor), canReview: canReview(actor) } })
}

async function handlePOST(req: NextRequest) {
  const { actor, error } = await guard()
  if (error) return error
  const body = await req.json().catch(() => null)
  const t = await targetOf(body || {})
  if (t instanceof NextResponse) return t
  const db = serviceClient()
  const role = roleOf(actor)
  const reqId = t.requestId || null

  // CRM mijoz chatidan yuborish — bir nechta xabar birdan (asl vaqti va kimdan ekani saqlanadi)
  if (Array.isArray(body?.forward)) {
    if (role === 'designer') return NextResponse.json({ error: 'Faqat menejer yuboradi' }, { status: 403 })
    const rows = (body.forward as any[]).slice(0, 50).map((m) => {
      const media = cleanMedia(m?.media)
      const text = String(m?.text ?? '').trim().slice(0, 4000) || null
      const at = typeof m?.at === 'string' && !isNaN(Date.parse(m.at)) ? m.at : null
      const from = ['client', 'manager', 'bot'].includes(m?.from) ? m.from : 'client'
      return media || text ? { ...colOf(t), author_id: actor!.employeeId, author_role: role, text, media, forwarded_from: from, forwarded_at: at } : null
    }).filter(Boolean)
    if (!rows.length) return NextResponse.json({ error: "Yuboriladigan xabar yöq" }, { status: 400 })
    const { error: e } = await db.from('design_messages').insert(rows as any[])
    if (e) return NextResponse.json(MISSING(e.message) ? NEEDS_MIGRATION : { error: e.message }, { status: MISSING(e.message) ? 409 : 500 })
    await markDesignRead(t, actor!.employeeId).catch(() => {})
    await notifyDesignChat(t, actor!, `Mijoz materiallari: ${rows.length} ta xabar`)
    return NextResponse.json({ ok: true, count: rows.length })
  }

  const text = String(body?.text ?? '').trim().slice(0, 4000) || null
  const fileId = body?.fileId ? String(body.fileId) : null
  const media = body?.media ? cleanMedia(body.media, reqId) : null
  if (fileId && !UUID_RE.test(fileId)) return NextResponse.json({ error: 'fileId notöğri' }, { status: 400 })
  if (body?.media && !media) return NextResponse.json({ error: 'Fayl notöğri' }, { status: 400 })
  if (!text && !fileId && !media) return NextResponse.json({ error: 'Xabar böş' }, { status: 400 })
  if (fileId) {
    if (!t.orderId) return NextResponse.json({ error: 'Fayl notöğri' }, { status: 400 })
    const { data: f } = await db.from('order_files').select('id, order_id, status').eq('id', fileId).maybeSingle()
    if (!f || (f as any).order_id !== t.orderId || (f as any).status !== 'uploaded') return NextResponse.json({ error: 'Fayl topilmadi' }, { status: 404 })
  }
  // Dizayner yuborgan fayl — variant (1, 2, 3 …), agar u "oddiy fayl" demagan bo'lsa
  let version: number | null = null
  if ((fileId || media) && role === 'designer' && body?.version !== false) {
    let cq = db.from('design_messages').select('id', { count: 'exact', head: true }).not('version', 'is', null)
    cq = t.orderId ? cq.eq('order_id', t.orderId) : cq.eq('request_id', t.requestId!)
    const { count } = await cq
    version = (count || 0) + 1
  }
  const { data, error: e } = await db.from('design_messages')
    .insert({ ...colOf(t), author_id: actor!.employeeId, author_role: role, text, file_id: fileId, media, version })
    .select(SELECT).single()
  if (e) return NextResponse.json(MISSING(e.message) ? NEEDS_MIGRATION : { error: e.message }, { status: MISSING(e.message) ? 409 : 500 })
  // So'rov holati: dizayner variant yubordi → "Tekshiruvda"; birinchi dizayner xabari → "Ishda" (va dizayner biriktiriladi)
  if (t.requestId && role === 'designer') {
    const { data: r } = await db.from('design_requests').select('status, designer_id').eq('id', t.requestId).maybeSingle()
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
    if (!(r as any)?.designer_id) patch.designer_id = actor!.employeeId
    if (version && ['new', 'in_work', 'review'].includes((r as any)?.status)) patch.status = 'review'
    else if ((r as any)?.status === 'new') patch.status = 'in_work'
    await db.from('design_requests').update(patch).eq('id', t.requestId)
  }
  await markDesignRead(t, actor!.employeeId).catch(() => {})
  await notifyDesignChat(t, actor!, version ? `${version}-variant tayyor${text ? ` — ${text}` : ''}` : text || 'Fayl')
  return NextResponse.json({ ok: true, message: shape(data) })
}

async function handlePATCH(req: NextRequest) {
  const { actor, error } = await guard()
  if (error) return error
  if (!canReview(actor)) return NextResponse.json({ error: 'Variantni menejer tasdiqlaydi' }, { status: 403 })
  const body = await req.json().catch(() => null)
  const id = String(body?.id ?? '')
  const review = body?.review === 'approved' ? 'approved' : body?.review === 'changes' ? 'changes' : null
  const note = String(body?.note ?? '').trim().slice(0, 2000) || null
  if (!UUID_RE.test(id) || !review) return NextResponse.json({ error: 'Parametrlar notöğri' }, { status: 400 })
  if (review === 'changes' && !note) return NextResponse.json({ error: "Nimani tuzatiş kerakligini yozing" }, { status: 400 })
  const db = serviceClient()
  const { data: msg } = await db.from('design_messages').select('id, order_id, request_id, version, author_id').eq('id', id).maybeSingle()
  if (!msg || !(msg as any).version) return NextResponse.json({ error: 'Variant topilmadi' }, { status: 404 })
  const { data, error: e } = await db.from('design_messages')
    .update({ review, review_note: note, reviewed_by: actor!.employeeId, reviewed_at: new Date().toISOString() })
    .eq('id', id).select(SELECT).single()
  if (e) return NextResponse.json({ error: e.message }, { status: 500 })
  const m = msg as any
  // So'rov holati: tasdiqlandi → "Tasdiqlangan", tuzatish → "Ishda"
  if (m.request_id) {
    await db.from('design_requests').update({ status: review === 'approved' ? 'approved' : 'in_work', updated_at: new Date().toISOString() })
      .eq('id', m.request_id).in('status', ['new', 'in_work', 'review', 'approved'])
  }
  // Dizaynerga: tasdiqlandi yoki tuzatish
  if (m.author_id && m.author_id !== actor!.employeeId) {
    let label = ''
    if (m.order_id) label = ((await db.from('orders').select('order_number').eq('id', m.order_id).maybeSingle()).data as any)?.order_number || ''
    else { const r = (await db.from('design_requests').select('number').eq('id', m.request_id).maybeSingle()).data as any; label = r ? `DZ-${r.number}` : '' }
    await db.from('user_notifications').insert({
      recipient_id: m.author_id, order_id: m.order_id || null,
      kind: m.order_id ? 'design_chat' : 'design_request', track: m.order_id ? 'design' : `dreq:${m.request_id}`,
      title: `${label ? `${label}: ` : ''}${m.version}-variant ${review === 'approved' ? 'tasdiqlandi' : 'tuzatiş kerak'}`,
      body: note, urgency: review === 'approved' ? 'success' : 'urgent',
    }).then(() => {}, () => {})
  }
  return NextResponse.json({ ok: true, message: shape(data) })
}

// Javobga server vaqti (lib/perf/serverTiming.ts): app, actor, db, dbn
export const GET = timed(handleGET)
export const POST = timed(handlePOST)
export const PATCH = timed(handlePATCH)
