import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, serviceClient, UUID_RE } from '@/lib/storage/access'
import { canUseLeads, seesAllLeads } from '@/lib/crm/leads'
import { supervisorAccess } from '@/lib/crm/team'
import { presignInlineStable } from '@/lib/storage/r2'

export const dynamic = 'force-dynamic'

/**
 * Lid qo'ng'iroqlari (Moi zvonki, 2026-12-12). GET ?lead=<id> → { calls }
 * Lidga bog'langan yoki lid raqamidagi qo'ng'iroqlar (oxirgi 50 ta). Yozuv — vaqtinchalik imzolangan havola (R2).
 * Admin hammasini ko'radi, menejer — faqat o'ziga biriktirilgan lidnikini.
 * GET ?employee=<id|none> — xodimning oxirgi 50 qo'ng'iroqi (Analitika, faqat admin).
 */
const SELECT = 'id, direction, phone, contact_name, provider_user, started_at, duration, answered, recording_status, recording_key, employee:employees(full_name)'

function shape({ recording_key, ...c }: any) {
  return {
    ...c,
    employee: c.employee?.full_name || c.provider_user || null,
    audio: c.recording_status === 'saved' && recording_key
      ? presignInlineStable(recording_key, `qongiroq-${String(c.started_at).slice(0, 10)}.${String(recording_key).split('.').pop()}`, 6).url
      : null,
  }
}

export async function GET(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canUseLeads(actor)) return NextResponse.json({ error: 'CRM bölimiga ruxsat yöq' }, { status: 403 })
  const db = serviceClient()
  const sp = req.nextUrl.searchParams

  // Analitika → xodim ustiga bosilganda: uning oxirgi qo'ng'iroqlari (faqat admin). employee=none — xodimga bog'lanmaganlar
  const emp = sp.get('employee')
  if (emp) {
    if (!(await supervisorAccess(actor))) return NextResponse.json({ error: 'Faqat admin yoki rahbar' }, { status: 403 })
    // Bir nechta xodim (jamoa qatori): employee=<id>,<id>
    const ids = emp === 'none' ? [] : emp.split(',').slice(0, 20)
    if (emp !== 'none' && (!ids.length || !ids.every((x) => UUID_RE.test(x)))) return NextResponse.json({ error: 'xodim notöğri' }, { status: 400 })
    let q = db.from('calls').select(`${SELECT}, lead_id, lead:leads(id, phone, contact_raw, instagram, telegram)`)
    q = emp === 'none' ? q.is('employee_id', null) : q.in('employee_id', ids)
    const { data, error } = await q.order('started_at', { ascending: false }).limit(50)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ calls: ((data || []) as any[]).map(shape) })
  }

  const leadId = sp.get('lead') || ''
  if (!UUID_RE.test(leadId)) return NextResponse.json({ error: 'lid notöğri' }, { status: 400 })
  const { data: lead } = await db.from('leads').select('id, phone, assigned_to').eq('id', leadId).maybeSingle()
  if (!lead) return NextResponse.json({ error: 'Lid topilmadi' }, { status: 404 })
  if (!seesAllLeads(actor) && (lead as any).assigned_to !== actor.employeeId && !(await supervisorAccess(actor))) return NextResponse.json({ error: 'Ruxsat yöq' }, { status: 403 })

  let q = db.from('calls').select(SELECT)
  const phone = (lead as any).phone as string | null
  q = phone ? q.or(`lead_id.eq.${leadId},phone.eq.${phone}`) : q.eq('lead_id', leadId)
  const { data, error } = await q.order('started_at', { ascending: false }).limit(50)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ calls: ((data || []) as any[]).map(shape) })
}
