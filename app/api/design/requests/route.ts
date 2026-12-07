import { NextResponse, type NextRequest } from 'next/server'
import { UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'
import { MISSING, NEEDS_MIGRATION, canUseDesignChat, roleOf } from '@/lib/design/chat'
import { fetchAllRows } from '@/lib/supabase/fetchAll'
import { logActivity } from '@/lib/activity/log'

export const dynamic = 'force-dynamic'

// Dizayn so'rovlari (A + B, 2026-12-02) — buyurtma yozilmasdan dizayn qildirish.
//  GET   ?id=…                         → { request }
//  GET   [?closed=1]                    → { requests, orders, unread }  "Dizayn" bo'limi navbati: faol so'rovlar + dizayndagi buyurtmalar
//  POST  { title, brief?, clientId?, leadId?, contactName?, contactPhone?, deadline? } → { ok, id }   (menejer, sotuvchi, admin)
//  PATCH { id, action: 'lost', reason }   → "Bekor — ketdi" (lid bo'lsa — u ham Bekor)
//  PATCH { id, action: 'reopen' }         → qayta ochish
//  PATCH { id, action: 'take' }           → dizayner ishni oladi (o'ziga biriktiradi)
//  PATCH { id, title?, brief?, deadline?, clientId?, contactName?, contactPhone? } → tahrirlash
//  DELETE ?id=…                         → o'chirish (menejer; buyurtmaga aylanganini emas). Chat xabarlari ham o'chadi

const SELECT = 'id, number, title, brief, client_id, lead_id, contact_name, contact_phone, deadline, status, lost_reason, designer_id, created_by, order_id, created_at, updated_at, closed_at, ' +
  'client:clients(id, client_code, first_name, last_name, company_name, phone_primary), ' +
  'designer:employees!design_requests_designer_id_fkey(full_name), creator:employees!design_requests_created_by_fkey(full_name), ' +
  'order:orders(id, order_number, stage)'

const one = (v: any) => (Array.isArray(v) ? v[0] : v) ?? null
function shapeRequest(r: any) {
  const c = one(r.client)
  return {
    id: r.id, number: r.number, code: `DZ-${String(r.number).padStart(3, '0')}`, title: r.title, brief: r.brief,
    clientId: r.client_id, leadId: r.lead_id,
    client: c ? { id: c.id, code: c.client_code, name: c.company_name || [c.first_name, c.last_name].filter(Boolean).join(' ') || null, phone: c.phone_primary } : null,
    contactName: r.contact_name, contactPhone: r.contact_phone, deadline: r.deadline, status: r.status, lostReason: r.lost_reason,
    designerId: r.designer_id, designerName: one(r.designer)?.full_name || null, createdBy: r.created_by, creatorName: one(r.creator)?.full_name || null,
    order: one(r.order), createdAt: r.created_at, updatedAt: r.updated_at, closedAt: r.closed_at,
  }
}

async function guard(opts?: { allowUv?: boolean }) {
  const actor = await getFileActor()
  if (!actor) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  // UV xodim (2026-12-07): faqat röyxatni köradi — unda faqat UV buyurtmalar
  if (opts?.allowUv && roleOf(actor) === 'uv') return { actor }
  if (!canUseDesignChat(actor)) return { error: NextResponse.json({ error: "Dizayn bölimi faqat menejer, sotuvçi, admin va dizayner uçun" }, { status: 403 }) }
  return { actor }
}
const err = (e: { message: string }) => NextResponse.json(MISSING(e.message) ? NEEDS_MIGRATION : { error: e.message }, { status: MISSING(e.message) ? 409 : 500 })

export async function GET(req: NextRequest) {
  const { actor, error } = await guard({ allowUv: true })
  if (error) return error
  const db = serviceClient()
  const id = req.nextUrl.searchParams.get('id') || ''
  const uvOnly = roleOf(actor) === 'uv'
  if (id && uvOnly) return NextResponse.json({ error: "UV xodim dizayn sörovlarini körmaydi" }, { status: 403 })
  if (id) {
    if (!UUID_RE.test(id)) return NextResponse.json({ error: 'id notöğri' }, { status: 400 })
    const { data, error: e } = await db.from('design_requests').select(SELECT).eq('id', id).maybeSingle()
    if (e) return err(e)
    if (!data) return NextResponse.json({ error: 'Topilmadi' }, { status: 404 })
    return NextResponse.json({ request: shapeRequest(data), me: { id: actor!.employeeId, role: roleOf(actor) } })
  }
  const closed = req.nextUrl.searchParams.get('closed') === '1'
  let q = db.from('design_requests').select(SELECT).order('created_at', { ascending: false }).limit(closed ? 200 : 500)
  q = closed ? q.in('status', ['converted', 'lost']) : q.in('status', ['new', 'in_work', 'review', 'approved'])
  const [{ data, error: e }, orders, reads, msgs] = await Promise.all([
    // Dizayn sörovlari (buyurtmasiz) — zavodniki; UV xodimga körinmaydi
    uvOnly ? Promise.resolve({ data: [] as any[], error: null }) : q,
    // Dizayndagi buyurtmalar (Kanban'dagi PDF buyurtma / Dizayn TY) — navbatda ular ham ko'rinadi
    closed ? Promise.resolve({ data: [] as any[] }) : (() => {
      const oq = db.from('orders').select('id, order_number, order_name, stage, line, deadline, created_at, client:clients(client_code, company_name, first_name, last_name), order_items(name)')
        .in('stage', ['reception', 'design', 'design_ready']).neq('status', 'archived').neq('status', 'cancelled').order('created_at', { ascending: false }).limit(200)
      return uvOnly ? oq.eq('line', 'uv') : oq
    })(),
    db.from('design_request_reads').select('request_id, read_at').eq('employee_id', actor!.employeeId || '00000000-0000-0000-0000-000000000000'),
    fetchAllRows<{ request_id: string; author_id: string | null; created_at: string }>((a, b) =>
      db.from('design_messages').select('request_id, author_id, created_at').not('request_id', 'is', null).order('id').range(a, b)).catch(() => []),
  ])
  if (e) return err(e)
  const readAt = new Map(((reads.data || []) as any[]).map((r) => [r.request_id as string, r.read_at as string]))
  const unread: Record<string, number> = {}
  for (const m of msgs) if (m.author_id !== actor!.employeeId && (!readAt.has(m.request_id) || m.created_at > readAt.get(m.request_id)!)) unread[m.request_id] = (unread[m.request_id] || 0) + 1
  return NextResponse.json({
    requests: (data || []).map(shapeRequest),
    orders: ((orders.data || []) as any[]).map((o) => {
      const c = one(o.client)
      return { id: o.id, number: o.order_number, name: o.order_items?.[0]?.name || o.order_name || '', stage: o.stage, line: o.line === 'uv' ? 'uv' : 'factory', deadline: o.deadline, createdAt: o.created_at,
        client: c ? (c.client_code || c.company_name || [c.first_name, c.last_name].filter(Boolean).join(' ')) : null }
    }),
    unread,
    me: { id: actor!.employeeId, role: roleOf(actor) },
  })
}

export async function POST(req: NextRequest) {
  const { actor, error } = await guard()
  if (error) return error
  if (roleOf(actor) === 'designer') return NextResponse.json({ error: "Dizayn sörovini menejer oçadi" }, { status: 403 })
  const b = await req.json().catch(() => null)
  const title = String(b?.title ?? '').trim().slice(0, 200)
  const brief = String(b?.brief ?? '').trim().slice(0, 4000) || null
  const clientId = UUID_RE.test(String(b?.clientId ?? '')) ? String(b.clientId) : null
  const leadId = UUID_RE.test(String(b?.leadId ?? '')) ? String(b.leadId) : null
  const contactName = String(b?.contactName ?? '').trim().slice(0, 200) || null
  const contactPhone = String(b?.contactPhone ?? '').trim().slice(0, 40) || null
  const deadline = typeof b?.deadline === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.deadline) ? b.deadline : null
  if (title.length < 2) return NextResponse.json({ error: "Nima dizayn qilinadi — nomini yozing" }, { status: 400 })
  if (!clientId && !leadId && !contactName && !contactPhone) return NextResponse.json({ error: "Mijozni tanlang yoki ism/telefon yozing" }, { status: 400 })
  const db = serviceClient()
  // Lid bo'lsa — mijozi ham olinadi
  let client = clientId
  if (leadId && !client) client = ((await db.from('leads').select('client_id').eq('id', leadId).maybeSingle()).data as any)?.client_id ?? null
  const { data, error: e } = await db.from('design_requests').insert({
    title, brief, client_id: client, lead_id: leadId, contact_name: contactName, contact_phone: contactPhone, deadline, created_by: actor!.employeeId,
  }).select('id, number').single()
  if (e) return err(e)
  // Dizaynerlarga bildirishnoma
  const { data: designers } = await db.from('employees').select('id').eq('role', 'designer').eq('is_active', true)
  if (designers?.length) {
    await db.from('user_notifications').insert((designers as { id: string }[]).map((d) => ({
      recipient_id: d.id, order_id: null, kind: 'design_request', track: `dreq:${data.id}`,
      title: `Yangi dizayn sörovi DZ-${String(data.number).padStart(3, '0')}`, body: title, urgency: 'normal',
    }))).then(() => {}, () => {})
  }
  await logActivity({ actor: actor!, action: 'order_create', order: { order_number: `DZ-${String(data.number).padStart(3, '0')}`, client_label: null, book_name: title }, details: { note: "Dizayn sörovi oçildi" } })
  return NextResponse.json({ ok: true, id: data.id })
}

export async function PATCH(req: NextRequest) {
  const { actor, error } = await guard()
  if (error) return error
  const b = await req.json().catch(() => null)
  const id = String(b?.id ?? '')
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'id notöğri' }, { status: 400 })
  const db = serviceClient()
  const { data: cur, error: e0 } = await db.from('design_requests').select('id, status, lead_id, designer_id').eq('id', id).maybeSingle()
  if (e0) return err(e0)
  if (!cur) return NextResponse.json({ error: 'Topilmadi' }, { status: 404 })
  const role = roleOf(actor)
  const now = new Date().toISOString()
  const action = String(b?.action ?? '')
  let patch: Record<string, unknown> = { updated_at: now }

  if (action === 'take') {
    patch = { ...patch, designer_id: actor!.employeeId, ...(cur.status === 'new' ? { status: 'in_work' } : {}) }
  } else if (action === 'lost') {
    if (role === 'designer') return NextResponse.json({ error: 'Faqat menejer' }, { status: 403 })
    const reason = String(b?.reason ?? '').trim().slice(0, 500)
    if (!reason) return NextResponse.json({ error: 'Sababini yozing' }, { status: 400 })
    patch = { ...patch, status: 'lost', lost_reason: reason, closed_at: now }
    // Lid bo'lsa — u ham "Bekor" (sababi bilan)
    if (cur.lead_id) {
      await db.from('leads').update({ stage: 'lost', reason_note: `Dizayndan keyin ketdi: ${reason}`, updated_at: now }).eq('id', cur.lead_id)
        .then(() => {}, () => {})
    }
  } else if (action === 'reopen') {
    if (role === 'designer') return NextResponse.json({ error: 'Faqat menejer' }, { status: 403 })
    patch = { ...patch, status: 'in_work', lost_reason: null, closed_at: null }
  } else {
    if (role === 'designer') return NextResponse.json({ error: 'Faqat menejer' }, { status: 403 })
    if (typeof b?.title === 'string') { const t = b.title.trim().slice(0, 200); if (t.length < 2) return NextResponse.json({ error: 'Nom qisqa' }, { status: 400 }); patch.title = t }
    if (typeof b?.brief === 'string') patch.brief = b.brief.trim().slice(0, 4000) || null
    if (b?.deadline === null || (typeof b?.deadline === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.deadline))) patch.deadline = b.deadline
    if (b?.clientId === null || UUID_RE.test(String(b?.clientId ?? ''))) { if (b?.clientId !== undefined) patch.client_id = b.clientId }
    if (typeof b?.contactName === 'string') patch.contact_name = b.contactName.trim().slice(0, 200) || null
    if (typeof b?.contactPhone === 'string') patch.contact_phone = b.contactPhone.trim().slice(0, 40) || null
  }
  const { data, error: e } = await db.from('design_requests').update(patch).eq('id', id).select(SELECT).single()
  if (e) return err(e)
  return NextResponse.json({ ok: true, request: shapeRequest(data) })
}

export async function DELETE(req: NextRequest) {
  const { actor, error } = await guard()
  if (error) return error
  if (roleOf(actor) === 'designer') return NextResponse.json({ error: "Dizayn sörovini faqat menejer öçiradi" }, { status: 403 })
  const id = req.nextUrl.searchParams.get('id') || ''
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'id notöğri' }, { status: 400 })
  const db = serviceClient()
  const { data: cur, error: e0 } = await db.from('design_requests').select('id, number, title, status').eq('id', id).maybeSingle()
  if (e0) return err(e0)
  if (!cur) return NextResponse.json({ error: 'Topilmadi' }, { status: 404 })
  if (cur.status === 'converted') return NextResponse.json({ error: "Buyurtmaga aylangan sörov öçirilmaydi" }, { status: 409 })
  // Xabarlar (design_messages) va o'qilganlik — on delete cascade; R2 fayllari saqlanib qoladi
  const { error: e } = await db.from('design_requests').delete().eq('id', id)
  if (e) return err(e)
  await db.from('user_notifications').delete().eq('track', `dreq:${id}`).then(() => {}, () => {})
  const code = `DZ-${String(cur.number).padStart(3, '0')}`
  await logActivity({ actor: actor!, action: 'order_delete', order: { order_number: code, client_label: null, book_name: cur.title }, details: { note: "Dizayn sörovi öçirildi" } })
  return NextResponse.json({ ok: true })
}
