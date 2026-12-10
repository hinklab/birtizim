import { NextResponse, type NextRequest } from 'next/server'
import { runAsCompany } from '@/lib/storage/access'
import { ingestAuth } from '@/lib/crm/externalChat'
import { ingestLead } from '@/lib/crm/ingestCore'

export const dynamic = 'force-dynamic'

/**
 * POST /api/leads/ingest — tashqi manbadan yangi lid (Instagram → ManyChat → Cloudflare ko'prigi).
 * Sarlavha: `Authorization: Bearer <LEADS_INGEST_SECRET>` (yoki `x-leads-secret`). Kalitsiz — 401.
 *
 * Tana (JSON), hammasi ixtiyoriy, lekin kontaktdan kamida bittasi kerak:
 *   { source: "Instagram DM", contact: "+998…|@username", phone, telegram, instagram,
 *     message: "birinchi xabar", messages: ["oldingi", "xabarlar"],
 *     — yoki to'liq suhbat (2026-12-10, UV boti): messages: [{ text, from: "client"|"bot", at: ISO }, ...]; bunda
 *       `message` (botning qisqa xulosasi) suhbatga emas, lid tarixiga yoziladi. Keyingi xabarlar — /api/leads/chat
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
export async function POST(req: NextRequest) {
  const auth = await ingestAuth(req)
  if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  // Lid kalit egasi bo'lgan kompaniyaga yoziladi (boshqa kompaniyaning lidlari bilan aralashmaydi)
  return runAsCompany(auth.companyId, async () => {
    const body = await req.json().catch(() => null)
    return ingestLead(body, auth.line)
  })
}

