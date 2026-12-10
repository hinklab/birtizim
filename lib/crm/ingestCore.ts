import 'server-only'
import { NextResponse } from 'next/server'
import { serviceClient } from '@/lib/storage/access'
import { parseChatItems } from '@/lib/crm/externalChat'
import {
  findExistingLead, leadEvent, matchClient, nextAssignee, normalizeHandle, normalizePhone, notifyLead, splitContact,
  type LeadLine,
} from '@/lib/crm/leads'
import type { ChatMessage } from '@/lib/crm/telegramBusiness'
import { linkContactToNewLead } from '@/lib/crm/manychat'
import { renameLegacyKeys } from '@/lib/crm/fields'
import { getLeadForm } from '@/lib/crm/leadFormConfig'

// Lid qabul qilish yadrosi (2026-12-10): /api/leads/ingest (tashqi bot, sayt formasi) va /api/leads/meta (Meta reklama formasi)
// shu funksiyani chaqiradi. Chaqiruvchi so'rovni kompaniya nomidan ishlatadi (runAsCompany). Tana formati — ingest route izohida.

const text = (v: unknown, max = 2000) => {
  const s = String(v ?? '').trim()
  return s ? s.slice(0, max) : null
}

/** extraDetails — lid tarixi yozuviga (created/repeat) qo'shiladi, masalan { leadgenId } — Meta lidi qayta kelsa tanib olish uchun */
export async function ingestLead(body: any, line: LeadLine, extraDetails: Record<string, unknown> = {}) {
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'JSON kerak' }, { status: 400 })

  const fromContact = splitContact(body.contact)
  const phone = normalizePhone(body.phone) ?? fromContact.phone
  const telegram = normalizeHandle(body.telegram) ?? fromContact.telegram
  const instagram = normalizeHandle(body.instagram)
  const contactRaw = text(body.contact, 200)
  if (!phone && !telegram && !instagram && !contactRaw) {
    return NextResponse.json({ error: 'Kontakt yöq (telefon, Telegram yoki Instagram)' }, { status: 400 })
  }
  // Manba yuborilmasa — Instagram (kompaniya sozlamasidagi nomi bilan; Sozlamalar → CRM nazorati → Manbalar)
  const source = text(body.source, 80) || (line === 'uv' ? 'UV Instagram' : (await getLeadForm()).igSource)
  // Xabar qaysi kanaldan (lid oynasidagi suhbat paneli kanal bo'yiça ajratadi, L22). Yuborilmasa — Instagram
  const channel: ChatMessage['channel'] = body.channel === 'telegram' ? 'telegram' : 'instagram'
  // Sayt formasi (masalan katalog saytidagi "Buyurtma beriş", channel: "site") — yozişma emas: matn suhbat paneliga
  // tuşmaydi, faqat lid tarixiga va birinçi xabar sifatida yoziladi
  const fromSite = body.channel === 'site'
  const message = text(body.message)
  const now = new Date().toISOString()
  // Xabarlar: eski format — matnlar (mijozniki) + `message`; to'liq suhbat ({ text, from, at }) — `message` qo'shilmaydi
  const parsed = parseChatItems(body.messages, channel, now)
  const incoming: ChatMessage[] = fromSite ? [] : parsed.structured ? parsed.items : [
    ...parsed.items.slice(-50),
    ...(message ? [{ text: message, at: now, from: 'client' as const, channel }] : []),
  ]
  // Bot mijoz aytmagan maydonni null yuboradi — null/bo'ş qiymat eski ma'lumotni öçirib yubormasin
  const request = renameLegacyKeys(Object.fromEntries(
    Object.entries(body.request && typeof body.request === 'object' ? body.request : {})
      .filter(([, v]) => v !== null && v !== undefined && typeof v !== 'object' && String(v).trim() !== '')
      // Taşqi forma — qiymat qisqa matn yoki son bölsin (uzun matn / obyekt kartani buzmasin)
      .slice(0, 20)
      .map(([k, v]) => [String(k).slice(0, 40), typeof v === 'number' ? v : String(v).slice(0, 300)]),
  ))

  const db = serviceClient()
  const existing = await findExistingLead({ phone, telegram, instagram, line })

  if (existing) {
    const keepStage = existing.stage === 'in_progress'
    // Ko'prik har safar oxirgi 5 xabarni ham yuboradi — kartada allaqaçon bor matnlar takrorlanmasin
    // To'liq suhbat xabarlari — belgisi (ext) böyiça, eski format — oxirgi 20 matn böyiça
    const prev = ((existing.messages as { text?: string; ext?: string }[]) || [])
    const seen = new Set(prev.slice(-20).map((m) => m?.text))
    const seenExt = new Set(prev.map((m) => m?.ext).filter(Boolean))
    const msgs = [...prev, ...incoming.filter((m) => (m.ext ? !seenExt.has(m.ext) : !seen.has(m.text)))].slice(-300)
    const { error } = await db.from('leads').update({
      stage: keepStage ? existing.stage : 'new',
      repeat_count: (Number(existing.repeat_count) || 0) + 1,
      last_inbound_at: now,
      updated_at: now,
      messages: msgs,
      phone: existing.phone ?? phone,
      telegram: existing.telegram ?? telegram,
      instagram: existing.instagram ?? instagram,
      request: { ...(existing.request || {}), ...request },
      // Arxivdagi (qölda arxivlangan "Bekor") lid qayta yozdi — taxtaga qaytadi (oldin "Yangi"ga ötib, arxivda körinmay qolardi)
      archived_at: null,
      // Bekor qilingan lid qaytdi — sababi tozalanadi (yangi so'rov)
      ...(keepStage ? {} : { reason_id: null, reason_note: null, next_contact_at: null }),
    }).eq('id', existing.id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    await leadEvent({
      leadId: existing.id, type: 'repeat', fromStage: existing.stage, toStage: keepStage ? existing.stage : 'new',
      note: message, details: { source, ...extraDetails, ...(existing.archived_at ? { unarchived: true } : {}) },
    })
    if (line === 'main' || existing.assigned_to) await notifyLead(existing.assigned_to, 'Lid qayta yozdi', [phone || telegram || instagram || contactRaw, message].filter(Boolean).join('\n'), existing.id)
    return NextResponse.json({ ok: true, id: existing.id, repeat: true })
  }

  const [assignedTo, clientId] = await Promise.all([nextAssignee(line), matchClient({ phone, telegram })])
  const { data, error } = await db.from('leads').insert({
    source, phone, telegram, instagram, contact_raw: contactRaw,
    first_message: message, messages: incoming, request,
    assigned_to: assignedTo, client_id: clientId, last_inbound_at: now, line,
  }).select('id').single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  await leadEvent({ leadId: data.id, type: 'created', toStage: 'new', note: message, details: { source, assignedTo, ...extraDetails } })
  // Instagram suhbati (ManyChat vositachisi yozgan, bot javoblari bilan) — shu lidga bog'lanadi (L23). Worker lidni
  // javobdan keyin yuboradi, shuning uchun suhbat lid ochilishidan oldin yozilgan bo'ladi
  // ManyChat suhbati — hozircha faqat zavod profili boti (UV profili boti ulanganda alohida qilinadi)
  if (line === 'main') await linkContactToNewLead(data.id, phone).catch((e) => console.error('linkContactToNewLead:', e?.message || e))
  // UV lidi biriktirilmasa (UV xodim yöq) — zavod menejerlariga xabar ketmaydi
  if (line === 'uv' && !assignedTo) return NextResponse.json({ ok: true, id: data.id, repeat: false })
  await notifyLead(assignedTo, `Yangi lid (${source})`, [phone || telegram || instagram || contactRaw, message].filter(Boolean).join('\n'), data.id)
  return NextResponse.json({ ok: true, id: data.id, repeat: false })
}
