import { NextResponse } from 'next/server'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { canUseLeads, isUvActor, seesAllLeads } from '@/lib/crm/leads'
import { supervisorAccess } from '@/lib/crm/team'
import { chatWaits, isChat, type ChatLeadLite } from '@/lib/crm/chatList'
import { listTgChats, visibleTgChats } from '@/lib/crm/tgChats'

export const dynamic = 'force-dynamic'

// Chat tugmasi (o'ng pastda, components/crm/ChatDock.tsx) uchun yengil hisob: nechta suhbat javob kutyapti.
// Ko'rinish qoidasi /api/leads bilan bir xil ma'noda: admin va call center rahbari — hammasi; menejer — faqat o'ziga
// biriktirilgan lidlar. To'liq ro'yxat panel ochilganda /api/leads dan olinadi.


export async function GET() {
  const actor = await getFileActor()
  if (!actor?.employeeId || !canUseLeads(actor)) return NextResponse.json({ error: 'Ruxsat yöq' }, { status: 403 })
  const uv = isUvActor(actor)
  const all = seesAllLeads(actor) || uv || Boolean((await supervisorAccess(actor))?.supervisor)
  let q = serviceClient().from('leads').select('id, assigned_to, stage, result, messages').is('archived_at', null).limit(1000)
  q = uv ? q.eq('line', 'uv') : q.neq('line', 'uv')
  if (!all) q = q.eq('assigned_to', actor.employeeId)
  const { data, error } = await q
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  const rows = ((data || []) as ChatLeadLite[]).filter(isChat)
  const chats = rows.length
  const waiting = rows.filter(chatWaits).length
  // Lidsiz Telegram suhbatlari (eski mijozlar; admin va rahbarga — boshqalar ham): so'nggi 7 kunda javob kutayotganlari
  let clientWaiting = 0
  if (!uv) {
    // Tugmadagi songa faqat bazadagi mijozlar kiradi; «Boshqalar» (noma'lum yozishmalar) soni panel ichida ko'rinadi
    try { clientWaiting = visibleTgChats(await listTgChats(), actor, all).filter((i) => i.waiting && i.kind === 'client').length } catch (e: any) { console.error('tg chats count:', e?.message || e) }
  }
  return NextResponse.json({ chats, waiting: waiting + clientWaiting, leadWaiting: waiting, clientWaiting, all })
}
