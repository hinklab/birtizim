import { NextResponse, type NextRequest } from 'next/server'
import { systemClient, UUID_RE } from '@/lib/storage/access'
import { cronAuthorized } from '@/lib/crm/tickAuth'
import { sendPush } from '@/lib/push/send'
import { notificationHref } from '@/lib/notify/link'

export const dynamic = 'force-dynamic'

// Bazadagi trigger (user_notifications ga yangi yozuv, 20270101) çaqiradi: shu bildirishnomani oluvchining
// telefon(lar)iga yuboradi. Kalit — pg_cron bilan bir xil (Vault `crm_tick_secret`).

export async function POST(req: NextRequest) {
  if (!(await cronAuthorized(req.headers.get('authorization')))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json().catch(() => ({}))
  const id = String(body?.id || '')
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'id notöğri' }, { status: 400 })

  const db = systemClient()
  const { data: n } = await db
    .from('user_notifications')
    .select('id, recipient_id, company_id, order_id, kind, track, title, body, read_at')
    .eq('id', id)
    .maybeSingle()
  if (!n || n.read_at) return NextResponse.json({ ok: true, sent: 0 })

  // Sayt ichidagi qo'ng'iroqcha bilan bir xil manzil
  const url = notificationHref(n) || '/'
  const { data: devices } = await db
    .from('push_devices')
    .select('id, token, platform')
    .eq('employee_id', n.recipient_id)
    .eq('company_id', n.company_id)
  let sent = 0
  const gone: string[] = []
  for (const d of devices || []) {
    const r = await sendPush(d.platform, d.token, { title: n.title, body: n.body, url })
    if (r === 'ok') sent++
    else if (r === 'gone') gone.push(d.id)
  }
  if (gone.length) await db.from('push_devices').delete().in('id', gone)
  return NextResponse.json({ ok: true, sent, removed: gone.length })
}
