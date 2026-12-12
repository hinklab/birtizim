import { NextResponse, type NextRequest } from 'next/server'
import { randomUUID } from 'node:crypto'
import { getFileActor } from '@/lib/storage/access'
import { canUseLeads } from '@/lib/crm/leads'
import { presignPut } from '@/lib/storage/r2'
import { mediaKindOf } from '@/lib/crm/media'
import { OUT_MEDIA_MAX } from '@/lib/crm/telegramBusiness'

export const dynamic = 'force-dynamic'

// Chatdan fayl yuborish, 1-qadam: brauzer faylni R2 ga TO'G'RIDAN yuklaydi (server orqali emas — Vercel 4,5 MB dan
// katta so'rovni qabul qilmaydi). POST { name, type, size } → { url (imzolangan PUT), media }.
// Keyin brauzer `media` ni xabar bilan yuboradi (/api/leads send_message yoki /api/crm/chats/tg).

export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor?.employeeId || !canUseLeads(actor)) return NextResponse.json({ error: 'Ruxsat yöq' }, { status: 403 })
  const body = await req.json().catch(() => null)
  const name = String(body?.name || 'fayl').replace(/[\\/\x00-\x1f]/g, ' ').trim().slice(0, 120) || 'fayl'
  const type = String(body?.type || 'application/octet-stream').split(';')[0].trim().toLowerCase().slice(0, 100) || 'application/octet-stream'
  const size = Math.floor(Number(body?.size))
  if (!Number.isFinite(size) || size <= 0) return NextResponse.json({ error: 'Fayl böş' }, { status: 400 })
  if (size > OUT_MEDIA_MAX) return NextResponse.json({ error: 'Fayl 20 MB dan katta — Telegram orqali yuborib bölmaydi' }, { status: 400 })
  const ext = (name.includes('.') ? name.split('.').pop()! : '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6) || 'bin'
  const key = `crm/media/telegram/${new Date().toISOString().slice(0, 7)}/${randomUUID()}.${ext}`
  try {
    return NextResponse.json({ url: presignPut(key), media: { kind: mediaKindOf(type), key, type, name, size } })
  } catch (e: any) {
    return NextResponse.json({ error: `R2 xatosi: ${e?.message ?? e}` }, { status: 502 })
  }
}
