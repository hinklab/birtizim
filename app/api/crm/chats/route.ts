import { NextResponse, type NextRequest } from 'next/server'
import { timed } from '@/lib/perf/serverTiming'
import { getFileActor, serviceClient, UUID_RE } from '@/lib/storage/access'
import { canUseLeads, isUvActor, seesAllLeads } from '@/lib/crm/leads'
import { supervisorAccess } from '@/lib/crm/team'
import { chatWaits, isChat, type ChatLeadLite } from '@/lib/crm/chatList'
import { listTgChats, openTgChat, visibleTgChats } from '@/lib/crm/tgChats'
import { loadChatReads, markChatRead } from '@/lib/crm/chatReads'

export const dynamic = 'force-dynamic'

// Chat tugmasi (o'ng pastda, components/crm/ChatDock.tsx) uchun yengil hisob: nechta suhbat javob kutyapti.
// Ko'rinish qoidasi /api/leads bilan bir xil ma'noda: admin va call center rahbari — hammasi; menejer — faqat o'ziga
// biriktirilgan lidlar. To'liq ro'yxat panel ochilganda /api/leads dan olinadi.


async function handleGET() {
  const actor = await getFileActor()
  if (!actor?.employeeId || !canUseLeads(actor)) return NextResponse.json({ error: 'Ruxsat yöq' }, { status: 403 })
  const uv = isUvActor(actor)
  // Hammasi bir vaqtda (Tizim 5): oldin rahbar tekshiruvi → lidlar → Telegram chatlari ketma-ket kutilardi.
  // Lidlar hamma uchun bir xil so'raladi, menejerniki keyin ajratiladi (soni bir necha yuz — farqi yo'q)
  // Faqat oxirgi xabar (messages->-1): son uçun butun yozişma kerak emas — javob 10+ baravar kiçik (2026-12-14, tezlik 1-bosqiç)
  let q = serviceClient().from('leads').select('id, assigned_to, stage, result, last:messages->-1').is('archived_at', null).limit(1000)
  q = uv ? q.eq('line', 'uv') : q.neq('line', 'uv')
  const [{ data, error }, reads, sup, tg] = await Promise.all([
    q,
    loadChatReads(),
    seesAllLeads(actor) || uv ? Promise.resolve(null) : supervisorAccess(actor),
    uv ? Promise.resolve(null) : listTgChats().catch((e: any) => { console.error('tg chats count:', e?.message || e); return null }),
  ])
  const all = seesAllLeads(actor) || uv || Boolean(sup?.supervisor)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  const rows = ((data || []) as any[]).filter((l) => all || l.assigned_to === actor.employeeId)
    .map(({ last, ...l }) => ({ ...l, messages: last ? [last] : [] }) as ChatLeadLite & { id: string }).filter(isChat)
  const chats = rows.length
  const waiting = rows.filter((l) => chatWaits(l, reads?.get(`lead:${l.id}`))).length
  // «Javob shart emas» belgilari — panel ro'yxati ham shulardan hisoblaydi (faqat ko'rinadigan lidlarniki)
  const leadReads: Record<string, string> = {}
  for (const l of rows) { const at = reads?.get(`lead:${l.id}`); if (at) leadReads[l.id] = at }
  // Lidsiz Telegram suhbatlari (eski mijozlar; admin va rahbarga — boshqalar ham): so'nggi 7 kunda javob kutayotganlari
  let clientWaiting = 0
  if (tg) {
    // Tugmadagi songa faqat bazadagi mijozlar kiradi; «Boshqalar» (noma'lum yozishmalar) soni panel ichida ko'rinadi
    try { clientWaiting = (await visibleTgChats(tg, actor, all)).filter((i) => i.waiting && i.kind === 'client').length } catch (e: any) { console.error('tg chats count:', e?.message || e) }
  }
  return NextResponse.json({ chats, waiting: waiting + clientWaiting, leadWaiting: waiting, clientWaiting, all, reads: leadReads, readsReady: reads !== null })
}

/** POST { kind: 'lead' | 'tg', id } — suhbatni «javob shart emas» deb belgilash (mijoz yana yozsa, yana kutadi) */
export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor?.employeeId || !canUseLeads(actor)) return NextResponse.json({ error: 'Ruxsat yöq' }, { status: 403 })
  const body = await req.json().catch(() => null)
  const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
  const all = seesAllLeads(actor) || isUvActor(actor) || Boolean((await supervisorAccess(actor))?.supervisor)
  const id = String(body?.id || '')
  let key: string
  if (body?.kind === 'lead') {
    if (!UUID_RE.test(id)) return bad('Lid notöğri')
    const { data: lead } = await serviceClient().from('leads').select('id, assigned_to').eq('id', id).maybeSingle()
    if (!lead || (!all && (lead as any).assigned_to !== actor.employeeId)) return bad('Suhbat topilmadi', 404)
    key = `lead:${id}`
  } else if (body?.kind === 'tg') {
    const chat = await openTgChat(Number(id), actor, all)
    if (!chat) return bad('Suhbat topilmadi', 404)
    key = `tg:${chat.chat_id}`
  } else return bad('Suhbat turi notöğri')
  const err = await markChatRead(key, actor.employeeId)
  if (err) return bad(err, 500)
  return NextResponse.json({ ok: true })
}

// Javobga server vaqti (Tizim 5, lib/perf/serverTiming.ts)
export const GET = timed(handleGET)
