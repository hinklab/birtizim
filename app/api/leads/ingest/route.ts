import { NextResponse, type NextRequest } from 'next/server'
import { runAsCompany, serviceClient } from '@/lib/storage/access'
import { companyBySecret } from '@/lib/company/integrations'
import {
  findExistingLead, leadEvent, matchClient, nextAssignee, normalizeHandle, normalizePhone, notifyLead, splitContact,
  type LeadLine,
} from '@/lib/crm/leads'
import { linkContactToNewLead } from '@/lib/crm/manychat'
import { renameLegacyKeys } from '@/lib/crm/fields'
import { getLeadForm } from '@/lib/crm/leadFormConfig'

export const dynamic = 'force-dynamic'

/**
 * POST /api/leads/ingest — tashqi manbadan yangi lid (Instagram → ManyChat → Cloudflare ko'prigi).
 * Sarlavha: `Authorization: Bearer <LEADS_INGEST_SECRET>` (yoki `x-leads-secret`). Kalitsiz — 401.
 *
 * Tana (JSON), hammasi ixtiyoriy, lekin kontaktdan kamida bittasi kerak:
 *   { source: "Instagram DM", contact: "+998…|@username", phone, telegram, instagram,
 *     message: "birinchi xabar", messages: ["oldingi", "xabarlar"],
 *     request: { product, qty, details, amount } } — eski kalitlar (book_type, copies, format) ham qabul qilinadi
 * → { ok: true, id, repeat: boolean }
 *
 * Sayt formasi (Book Factory katalogi, 2026-12-09): { source: "Katalog sayti", channel: "site", phone, message, request }.
 * Kalit faqat sayt serverida turadi (brauzerga çiqmaydi). Matn suhbat paneliga emas, lid tarixiga yoziladi.
 *
 * UV Instagram profili (2026-12-07): öz kaliti bilan keladi — `LEADS_INGEST_SECRET_UV`. Bunday lid 'uv' liniyasiga
 * yoziladi: faqat UV xodim (va admin) köradi, zavod menejerlariga tuşmaydi. Liniya kalitdan aniqlanadi, tanadan emas.
 *
 * Takroriy lid (o'sha telefon/Telegram/Instagram): yangi karta ochilmaydi — eski karta tarixi bilan
 * "Yangi so'rov"ga qaytadi ("qayta yozdi"). Jarayondagi (buyurtmasi bor) lid joyida qoladi, faqat belgi oladi.
 */
/**
 * Kalit qaysi kompaniya va liniyaniki: kompaniyaning lid kaliti (Sozlamalar → Tashqi ulanishlar) yoki eski LEADS_INGEST_SECRET —
 * asosiy liniya; UV kaliti (LEADS_INGEST_SECRET_UV) — UV liniyasi. Mos kelmasa — null
 */
async function authorized(req: NextRequest): Promise<{ companyId: string; line: LeadLine } | null> {
  const got = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '') || req.headers.get('x-leads-secret') || ''
  const main = await companyBySecret('ingest', got)
  if (main) return { companyId: main, line: 'main' }
  const uv = await companyBySecret('ingest_uv', got)
  if (uv) return { companyId: uv, line: 'uv' }
  return null
}

const text = (v: unknown, max = 2000) => {
  const s = String(v ?? '').trim()
  return s ? s.slice(0, max) : null
}

export async function POST(req: NextRequest) {
  const auth = await authorized(req)
  if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  // Lid kalit egasi bo'lgan kompaniyaga yoziladi (boshqa kompaniyaning lidlari bilan aralashmaydi)
  return runAsCompany(auth.companyId, () => ingest(req, auth.line))
}

async function ingest(req: NextRequest, line: LeadLine) {
  const body = await req.json().catch(() => null)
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
  const channel = body.channel === 'telegram' ? 'telegram' : 'instagram'
  // Sayt formasi (masalan katalog saytidagi "Buyurtma beriş", channel: "site") — yozişma emas: matn suhbat paneliga
  // tuşmaydi, faqat lid tarixiga va birinçi xabar sifatida yoziladi
  const fromSite = body.channel === 'site'
  const message = text(body.message)
  const now = new Date().toISOString()
  const incoming = fromSite ? [] : [
    // Xabar matn yoki { text } obyekt bo'lişi mumkin (ko'prik formati özgarsa ham sinmasin)
    ...(Array.isArray(body.messages) ? body.messages : [])
      .map((m: unknown) => text(m && typeof m === 'object' ? (m as { text?: unknown }).text : m)).filter(Boolean),
    ...(message ? [message] : []),
  ].slice(-50).map((t) => ({ text: t as string, at: now, channel }))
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
    const prev = ((existing.messages as { text?: string }[]) || [])
    const seen = new Set(prev.slice(-20).map((m) => m?.text))
    const msgs = [...prev, ...incoming.filter((m) => !seen.has(m.text))].slice(-100)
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
      note: message, details: { source, ...(existing.archived_at ? { unarchived: true } : {}) },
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
  await leadEvent({ leadId: data.id, type: 'created', toStage: 'new', note: message, details: { source, assignedTo } })
  // Instagram suhbati (ManyChat vositachisi yozgan, bot javoblari bilan) — shu lidga bog'lanadi (L23). Worker lidni
  // javobdan keyin yuboradi, shuning uchun suhbat lid ochilishidan oldin yozilgan bo'ladi
  // ManyChat suhbati — hozircha faqat zavod profili boti (UV profili boti ulanganda alohida qilinadi)
  if (line === 'main') await linkContactToNewLead(data.id, phone).catch((e) => console.error('linkContactToNewLead:', e?.message || e))
  // UV lidi biriktirilmasa (UV xodim yöq) — zavod menejerlariga xabar ketmaydi
  if (line === 'uv' && !assignedTo) return NextResponse.json({ ok: true, id: data.id, repeat: false })
  await notifyLead(assignedTo, `Yangi lid (${source})`, [phone || telegram || instagram || contactRaw, message].filter(Boolean).join('\n'), data.id)
  return NextResponse.json({ ok: true, id: data.id, repeat: false })
}
