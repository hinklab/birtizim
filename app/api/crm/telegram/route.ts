import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { canUseLeads, seesAllLeads } from '@/lib/crm/leads'
import { createLinkCode } from '@/lib/crm/staffTelegram'
import { sendText } from '@/lib/clientBot/telegram'

export const dynamic = 'force-dynamic'

// CRM xodimining Telegram'i (5-bosqiç): GET — holat (admin uçun hamma menejerlar ham); POST { action: 'link' | 'unlink' | 'test' }

export async function GET() {
  const actor = await getFileActor()
  if (!actor || !canUseLeads(actor)) return NextResponse.json({ error: 'Ruxsat yöq' }, { status: 403 })
  const db = serviceClient()
  let q = db.from('employee_telegram').select('employee_id, tg_username, tg_name, linked_at').not('chat_id', 'is', null)
  if (!seesAllLeads(actor)) q = q.eq('employee_id', actor.employeeId!)
  const { data, error } = await q
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  const list = (data || []) as { employee_id: string; tg_username: string | null; tg_name: string | null; linked_at: string }[]
  return NextResponse.json({ me: list.find((r) => r.employee_id === actor.employeeId) ?? null, linked: list.map((r) => r.employee_id) })
}

export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor?.employeeId || !canUseLeads(actor)) return NextResponse.json({ error: 'Ruxsat yöq' }, { status: 403 })
  const body = await req.json().catch(() => null)
  const db = serviceClient()
  if (body?.action === 'link') {
    const r = await createLinkCode(actor.employeeId)
    if ('error' in r) return NextResponse.json({ error: r.error }, { status: 500 })
    return NextResponse.json({ ok: true, url: r.url })
  }
  if (body?.action === 'unlink') {
    const { error } = await db.from('employee_telegram').update({ chat_id: null, linked_at: null, updated_at: new Date().toISOString() }).eq('employee_id', actor.employeeId)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  }
  if (body?.action === 'test') {
    const { data } = await db.from('employee_telegram').select('chat_id').eq('employee_id', actor.employeeId).maybeSingle()
    const chatId = (data as { chat_id: number | null } | null)?.chat_id
    if (!chatId) return NextResponse.json({ error: 'Telegram ulanmagan' }, { status: 409 })
    const res = await sendText(chatId, '🔔 <b>Sinov xabari</b>\nCRM xabarlari şu yerga keladi.')
    if (!res?.ok) return NextResponse.json({ error: `Telegram yubormadi: ${res?.description || 'tarmoq'}` }, { status: 502 })
    return NextResponse.json({ ok: true })
  }
  return NextResponse.json({ error: 'Notöğri amal' }, { status: 400 })
}
