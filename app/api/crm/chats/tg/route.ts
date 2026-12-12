import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, serviceClient, UUID_RE } from '@/lib/storage/access'
import { canUseLeads, isUvActor, seesAllLeads } from '@/lib/crm/leads'
import { supervisorAccess } from '@/lib/crm/team'
import { listTgChats, openTgChat, resetTgDirectory, visibleTgChats } from '@/lib/crm/tgChats'
import { appendMessage, OUT_MEDIA_KEY_RE, sendBusinessMediaToChat, sendBusinessToChat } from '@/lib/crm/telegramBusiness'
import { mediaKindOf, type ChatMedia } from '@/lib/crm/media'

export const dynamic = 'force-dynamic'

// Chat paneli: lidga bog'lanmagan Telegram suhbatlari — eski mijozlar va boshqalar (lib/crm/tgChats.ts).
//   GET                       → ro'yxat (yengil: faqat oxirgi xabar). Menejer — o'z mijozlari; admin va rahbar — hammasi
//   GET ?chat=<id>            → bitta suhbat, xabarlari bilan
//   POST { chat, text }       → kompaniya akkaunti nomidan Telegram'da javob
//   POST { chat, action: 'link_client', clientId } — suhbatni bazadagi mijozga bog'lash (admin va rahbar):
//        mijoz kartasiga shu suhbatning Telegram username'i yoziladi
//   POST { chat, action: 'assign_client', managerId } — mijozning mas'ul menejeri (admin va rahbar)

async function who() {
  const actor = await getFileActor()
  if (!actor?.employeeId || !canUseLeads(actor) || isUvActor(actor)) return null
  const all = seesAllLeads(actor) || Boolean((await supervisorAccess(actor))?.supervisor)
  return { actor, all }
}

export async function GET(req: NextRequest) {
  const w = await who()
  if (!w) return NextResponse.json({ error: 'Ruxsat yöq' }, { status: 403 })
  try {
    const chat = req.nextUrl.searchParams.get('chat')
    if (chat) {
      const full = await openTgChat(Number(chat), w.actor, w.all)
      if (!full) return NextResponse.json({ error: 'Suhbat topilmadi' }, { status: 404 })
      return NextResponse.json({ chat: full, all: w.all })
    }
    // Mas'ul tanlovi uchun menejerlar (faqat admin va rahbarga)
    const { data: staff } = w.all
      ? await serviceClient().from('employees').select('id, full_name').eq('role', 'manager').eq('is_active', true).order('full_name')
      : { data: null }
    return NextResponse.json({
      items: await visibleTgChats(await listTgChats(), w.actor, w.all), all: w.all, me: w.actor.employeeId,
      managers: ((staff || []) as { id: string; full_name: string }[]).map((s) => ({ id: s.id, name: s.full_name })),
    })
  } catch (e: any) {
    console.error('tg chats:', e?.message || e)
    return NextResponse.json({ error: e?.message || String(e) }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const w = await who()
  if (!w) return NextResponse.json({ error: 'Ruxsat yöq' }, { status: 403 })
  const body = await req.json().catch(() => null)
  const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
  const full = await openTgChat(Number(body?.chat), w.actor, w.all)
  if (!full) return bad('Suhbat topilmadi', 404)
  const db = serviceClient()

  if (body?.action === 'link_client') {
    if (!w.all) return bad('Mijozga faqat admin yoki rahbar boğlaydi', 403)
    const clientId = String(body.clientId || '')
    if (!UUID_RE.test(clientId)) return bad('Mijozni tanlang')
    if (!full.handle) return bad("Bu suhbatning Telegram username'i yöq — mijoz kartasiga boğlab bölmaydi. Telegram'da kontakt nomini mijoz ID'si bilan boşlang (masalan «#ID…»)", 409)
    const { data: client } = await db.from('clients').select('id, telegram_username').eq('id', clientId).maybeSingle()
    if (!client) return bad('Mijoz topilmadi', 404)
    const cur = String((client as any).telegram_username || '').trim().replace(/^@/, '')
    if (cur && cur.toLowerCase() !== full.handle) return bad(`Bu mijozda boşqa Telegram yozilgan (@${cur}). Avval mijoz kartasida tögrilang`, 409)
    const { error } = await db.from('clients').update({ telegram_username: full.handle, updated_at: new Date().toISOString() }).eq('id', clientId)
    if (error) return bad(error.message, 500)
    resetTgDirectory()
    return NextResponse.json({ ok: true })
  }

  // Mijozga mas'ul menejer (admin va rahbar): shundan keyin suhbat o'sha menejerga ko'rinadi
  if (body?.action === 'assign_client') {
    if (!w.all) return bad("Mas'ulni faqat admin yoki rahbar belgilaydi", 403)
    if (!full.client) return bad('Bu suhbat mijozga boğlanmagan')
    const managerId = body.managerId ? String(body.managerId) : null
    if (managerId && !UUID_RE.test(managerId)) return bad('Xodim notöğri')
    if (managerId) {
      const { data: m } = await db.from('employees').select('id, is_active').eq('id', managerId).maybeSingle()
      if (!m || (m as any).is_active === false) return bad('Xodim topilmadi')
    }
    const { error } = await db.from('clients').update({ assigned_manager_id: managerId, updated_at: new Date().toISOString() }).eq('id', full.client.id)
    if (error) return bad(error.message, 500)
    resetTgDirectory()
    return NextResponse.json({ ok: true })
  }

  const text = String(body?.text ?? '').trim().slice(0, 4000)
  // Fayl yoki rasm: brauzer avval R2 ga yuklaydi (/api/crm/chats/upload), bu yerga `media` keladi
  let media: ChatMedia | null = null
  if (body?.media) {
    const key = String(body.media.key || '')
    if (!OUT_MEDIA_KEY_RE.test(key)) return bad('Fayl notöğri')
    const type = String(body.media.type || 'application/octet-stream').slice(0, 100)
    media = { kind: mediaKindOf(type), key, type, name: body.media.name ? String(body.media.name).slice(0, 120) : null, size: Math.max(0, Math.floor(Number(body.media.size) || 0)) }
  }
  if (!text && !media) return bad('Xabar böş')
  const { data: emp } = await db.from('employees').select('full_name').eq('id', w.actor.employeeId!).maybeSingle()
  const by = (emp as { full_name?: string } | null)?.full_name ?? null
  const { error, msg } = media
    ? await sendBusinessMediaToChat(full.chat_id, full.bc_id, media, text, by)
    : await sendBusinessToChat(full.chat_id, full.bc_id, text, by)
  if (error || !msg) return bad(error || 'Yuborilmadi', 409)
  // Shu chatga bog'langan (arxivdagi) lid bo'lsa — uning suhbatiga ham, mijoz oynasidagi kabi
  const { data: lead } = await db.from('leads').select('id').eq('telegram_chat_id', full.chat_id).order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (lead) await appendMessage((lead as { id: string }).id, msg)
  return NextResponse.json({ ok: true })
}
