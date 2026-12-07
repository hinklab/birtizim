import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { canUseLeads, seesAllLeads } from '@/lib/crm/leads'

export const dynamic = 'force-dynamic'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SELECT = 'id, title, due_at, done_at, created_at, lead_id, assigned_to, ' +
  'assignee:employees!assigned_to(id, full_name), lead:leads(id, phone, instagram, telegram, contact_raw, stage)'

async function guard() {
  const actor = await getFileActor()
  if (!actor) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  if (!canUseLeads(actor)) return { error: NextResponse.json({ error: 'CRM bölimiga ruxsat yöq' }, { status: 403 }) }
  return { actor }
}

/**
 * CRM vazifalari.
 * GET ?done=1 — bajarilganlar (oxirgi 100 ta); aks holda oçiqlari. ?lead=<id> — bitta lidniki.
 * Admin hammasini köradi, menejer — özinikini. → { tasks, managers, me }
 */
export async function GET(req: NextRequest) {
  const { actor, error } = await guard()
  if (error) return error
  const all = seesAllLeads(actor!)
  const sp = req.nextUrl.searchParams
  const done = sp.get('done') === '1'
  const lead = sp.get('lead')
  const db = serviceClient()

  let q = db.from('crm_tasks').select(SELECT)
  q = done ? q.not('done_at', 'is', null).order('done_at', { ascending: false }).limit(100) : q.is('done_at', null).order('due_at', { ascending: true }).limit(500)
  if (lead) {
    if (!UUID_RE.test(lead)) return NextResponse.json({ error: 'lid notöğri' }, { status: 400 })
    q = q.eq('lead_id', lead)
  }
  if (!all) q = q.eq('assigned_to', actor!.employeeId)

  const [tasks, managers] = await Promise.all([
    q,
    all ? db.from('employees').select('id, full_name').in('role', ['manager', 'admin']).eq('is_active', true).order('full_name') : Promise.resolve({ data: [] as any[] }),
  ])
  if (tasks.error) return NextResponse.json({ error: tasks.error.message }, { status: 500 })
  return NextResponse.json({ tasks: tasks.data || [], managers: managers.data || [], me: { id: actor!.employeeId, all } })
}

/**
 * POST { action: 'create', title, due_at, lead_id?, assigned_to? }
 *      { action: 'done', id, done: boolean } · { action: 'update', id, title?, due_at? } · { action: 'delete', id }
 * Menejer faqat öz vazifasini özgartiradi va faqat özi uçun yaratadi; admin — hamma uçun.
 */
export async function POST(req: NextRequest) {
  const { actor, error } = await guard()
  if (error) return error
  const all = seesAllLeads(actor!)
  const body = await req.json().catch(() => null)
  const action = String(body?.action || '')
  const db = serviceClient()

  const parseDue = (v: unknown) => {
    const d = new Date(String(v || ''))
    return Number.isNaN(d.getTime()) ? null : d.toISOString()
  }

  if (action === 'create') {
    const title = String(body?.title || '').trim().slice(0, 200)
    const due = parseDue(body?.due_at)
    if (!title) return NextResponse.json({ error: 'Vazifa nomini yozing' }, { status: 400 })
    if (!due) return NextResponse.json({ error: 'Muddatni tanlang' }, { status: 400 })
    const leadId = body?.lead_id ? String(body.lead_id) : null
    if (leadId && !UUID_RE.test(leadId)) return NextResponse.json({ error: 'lid notöğri' }, { status: 400 })
    let assignee = actor!.employeeId
    if (all && body?.assigned_to) {
      if (!UUID_RE.test(String(body.assigned_to))) return NextResponse.json({ error: 'Masʼul notöğri' }, { status: 400 })
      assignee = String(body.assigned_to)
    }
    const { data, error: e } = await db.from('crm_tasks')
      .insert({ title, due_at: due, lead_id: leadId, assigned_to: assignee, created_by: actor!.employeeId })
      .select(SELECT).single()
    if (e) return NextResponse.json({ error: e.message }, { status: 500 })
    return NextResponse.json({ task: data })
  }

  const id = String(body?.id || '')
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'id notöğri' }, { status: 400 })
  const { data: task } = await db.from('crm_tasks').select('id, assigned_to').eq('id', id).maybeSingle()
  if (!task || (!all && task.assigned_to !== actor!.employeeId)) return NextResponse.json({ error: 'Vazifa topilmadi' }, { status: 404 })

  if (action === 'delete') {
    const { error: e } = await db.from('crm_tasks').delete().eq('id', id)
    if (e) return NextResponse.json({ error: e.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  }

  const patch: Record<string, unknown> = {}
  if (action === 'done') patch.done_at = body?.done === false ? null : new Date().toISOString()
  else if (action === 'update') {
    if (body?.title !== undefined) {
      const title = String(body.title || '').trim().slice(0, 200)
      if (!title) return NextResponse.json({ error: 'Vazifa nomini yozing' }, { status: 400 })
      patch.title = title
    }
    if (body?.due_at !== undefined) {
      const due = parseDue(body.due_at)
      if (!due) return NextResponse.json({ error: 'Muddat notöğri' }, { status: 400 })
      patch.due_at = due
    }
  } else return NextResponse.json({ error: 'Amal notöğri' }, { status: 400 })

  const { data, error: e } = await db.from('crm_tasks').update(patch).eq('id', id).select(SELECT).single()
  if (e) return NextResponse.json({ error: e.message }, { status: 500 })
  return NextResponse.json({ task: data })
}
