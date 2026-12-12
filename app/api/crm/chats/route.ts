import { NextResponse } from 'next/server'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { canUseLeads, isUvActor, seesAllLeads } from '@/lib/crm/leads'
import { supervisorAccess } from '@/lib/crm/team'

export const dynamic = 'force-dynamic'

// Chat tugmasi (o'ng pastda, components/crm/ChatDock.tsx) uchun yengil hisob: nechta suhbat javob kutyapti.
// Ko'rinish qoidasi /api/leads bilan bir xil ma'noda: admin va call center rahbari — hammasi; menejer — faqat o'ziga
// biriktirilgan lidlar. To'liq ro'yxat panel ochilganda /api/leads dan olinadi.

type Msg = { from?: string }

export async function GET() {
  const actor = await getFileActor()
  if (!actor?.employeeId || !canUseLeads(actor)) return NextResponse.json({ error: 'Ruxsat yöq' }, { status: 403 })
  const uv = isUvActor(actor)
  const all = seesAllLeads(actor) || uv || Boolean((await supervisorAccess(actor))?.supervisor)
  let q = serviceClient().from('leads').select('id, assigned_to, messages, first_message').is('archived_at', null).limit(1000)
  q = uv ? q.eq('line', 'uv') : q.neq('line', 'uv')
  if (!all) q = q.eq('assigned_to', actor.employeeId)
  const { data, error } = await q
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  let chats = 0
  let waiting = 0
  for (const l of (data || []) as { messages: Msg[] | null; first_message: string | null }[]) {
    const m = Array.isArray(l.messages) ? l.messages : []
    if (!m.length && !l.first_message) continue
    chats++
    const last = m.length ? m[m.length - 1] : { from: 'client' }
    if ((last.from ?? 'client') === 'client') waiting++
  }
  return NextResponse.json({ chats, waiting, all })
}
