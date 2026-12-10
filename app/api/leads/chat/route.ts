import { NextResponse, type NextRequest } from 'next/server'
import { runAsCompany, serviceClient } from '@/lib/storage/access'
import { ingestAuth, parseChatItems } from '@/lib/crm/externalChat'
import { findExistingLead, normalizeHandle, normalizePhone, type LeadLine } from '@/lib/crm/leads'

export const dynamic = 'force-dynamic'

/**
 * POST /api/leads/chat — tashqi bot (masalan UV Instagram boti) lid ochilgandan keyingi yozishmani suhbatga qo'shadi (2026-12-10).
 * Kalit — /api/leads/ingest bilan bir xil (`Authorization: Bearer <kalit>` yoki `x-leads-secret`); lid shu kalitning
 * kompaniyasi va liniyasidan izlanadi.
 *
 * Tana (JSON):
 *   { leadId?: "<uuid, ingest javobidagi id>", instagram?, phone?, telegram?,
 *     channel?: "instagram" (standart) | "telegram",
 *     messages: [{ text, from: "client"|"bot", at: ISO }, ...] }
 * → { ok: true, id, added } | 404 { error } (lid hali yo'q — to'liq suhbatni ingest bilan yuboring)
 *
 * Faqat suhbatga yozadi: bosqich, "qayta yozdi", bildirishnoma o'zgarmaydi. Har xabar takrorlanmaydi (from+matn+vaqt) —
 * qayta yuborish xavfsiz.
 */
export async function POST(req: NextRequest) {
  const auth = await ingestAuth(req)
  if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return runAsCompany(auth.companyId, () => chat(req, auth.line))
}

async function chat(req: NextRequest, line: LeadLine) {
  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'JSON kerak' }, { status: 400 })
  const now = new Date().toISOString()
  const channel = body.channel === 'telegram' ? 'telegram' : 'instagram'
  // Har xabarga vaqt kerak: vaqtsiz xabar takrorlanmaslik belgisini ololmaydi
  const { items } = parseChatItems(
    (Array.isArray(body.messages) ? body.messages : []).filter((m: unknown) => m && typeof m === 'object'), channel, now, 50,
  )
  const msgs = items.filter((m) => m.ext)
  if (!msgs.length) return NextResponse.json({ error: "Xabar yöq: messages [{ text, from, at }] kerak" }, { status: 400 })

  const db = serviceClient()
  let lead: { id: string; line: string | null } | null = null
  const leadId = String(body.leadId || '')
  if (/^[0-9a-f-]{36}$/i.test(leadId)) {
    const { data } = await db.from('leads').select('id, line').eq('id', leadId).maybeSingle()
    lead = (data as { id: string; line: string | null } | null) ?? null
  }
  if (!lead) {
    const phone = normalizePhone(body.phone)
    const telegram = normalizeHandle(body.telegram)
    const instagram = normalizeHandle(body.instagram)
    if (phone || telegram || instagram) lead = (await findExistingLead({ phone, telegram, instagram, line })) as typeof lead
  }
  // Boshqa liniyaning lidi (masalan UV kaliti bilan asosiy lid) — yozilmaydi
  if (!lead || (lead.line === 'uv') !== (line === 'uv')) return NextResponse.json({ error: 'Lid topilmadi' }, { status: 404 })

  // append_lead_message: true — qo'shildi, false — bu xabar allaqachon bor (ext böyiça)
  let added = 0
  for (const m of msgs) {
    const { data, error } = await db.rpc('append_lead_message', { p_lead: lead.id, p_msg: m })
    if (error) console.error('append_lead_message:', error.message)
    else if (data === true) added++
  }
  const lastClient = msgs.filter((m) => m.from === 'client').pop()
  if (lastClient) await db.from('leads').update({ last_inbound_at: lastClient.at }).eq('id', lead.id)
  return NextResponse.json({ ok: true, id: lead.id, added })
}
