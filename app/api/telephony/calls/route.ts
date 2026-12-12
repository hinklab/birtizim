import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, serviceClient, UUID_RE } from '@/lib/storage/access'
import { canUseLeads, seesAllLeads } from '@/lib/crm/leads'
import { presignInlineStable } from '@/lib/storage/r2'

export const dynamic = 'force-dynamic'

/**
 * Lid qo'ng'iroqlari (Moi zvonki, 2026-12-12). GET ?lead=<id> → { calls }
 * Lidga bog'langan yoki lid raqamidagi qo'ng'iroqlar (oxirgi 50 ta). Yozuv — vaqtinchalik imzolangan havola (R2).
 * Admin hammasini ko'radi, menejer — faqat o'ziga biriktirilgan lidnikini.
 */
export async function GET(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canUseLeads(actor)) return NextResponse.json({ error: 'CRM bölimiga ruxsat yöq' }, { status: 403 })
  const leadId = req.nextUrl.searchParams.get('lead') || ''
  if (!UUID_RE.test(leadId)) return NextResponse.json({ error: 'lid notöğri' }, { status: 400 })
  const db = serviceClient()
  const { data: lead } = await db.from('leads').select('id, phone, assigned_to').eq('id', leadId).maybeSingle()
  if (!lead) return NextResponse.json({ error: 'Lid topilmadi' }, { status: 404 })
  if (!seesAllLeads(actor) && (lead as any).assigned_to !== actor.employeeId) return NextResponse.json({ error: 'Ruxsat yöq' }, { status: 403 })

  let q = db.from('calls').select('id, direction, phone, contact_name, provider_user, started_at, duration, answered, recording_status, recording_key, employee:employees(full_name)')
  const phone = (lead as any).phone as string | null
  q = phone ? q.or(`lead_id.eq.${leadId},phone.eq.${phone}`) : q.eq('lead_id', leadId)
  const { data, error } = await q.order('started_at', { ascending: false }).limit(50)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  const calls = ((data || []) as any[]).map(({ recording_key, ...c }) => ({
    ...c,
    employee: c.employee?.full_name || c.provider_user || null,
    audio: c.recording_status === 'saved' && recording_key
      ? presignInlineStable(recording_key, `qongiroq-${String(c.started_at).slice(0, 10)}.${recording_key.split('.').pop()}`, 6).url
      : null,
  }))
  return NextResponse.json({ calls })
}
