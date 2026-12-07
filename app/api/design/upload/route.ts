import { NextResponse, type NextRequest } from 'next/server'
import { randomUUID } from 'node:crypto'
import { UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'
import { presignPut } from '@/lib/storage/r2'
import { MISSING, NEEDS_MIGRATION, canUseDesignChat, mediaKindOf } from '@/lib/design/chat'

export const dynamic = 'force-dynamic'

// Dizayn so'rovi chatiga fayl yuklash (buyurtma hali yo'q — order_files emas): R2 kalit + imzolangan PUT havola.
//  POST { requestId, name, type, size } → { url, media: { kind, key, type, name, size } }
// Brauzer faylni url ga PUT qiladi, keyin /api/design/messages ga { requestId, media } yuboradi.
// Buyurtmaga aylantirilganda shu fayllar order_files ga nusxalanadi.
const MAX = 2 * 1024 * 1024 * 1024 // 2 GB (bitta PUT)

export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  if (!canUseDesignChat(actor)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json().catch(() => null)
  const requestId = String(body?.requestId ?? '')
  const name = String(body?.name ?? 'fayl').slice(0, 200)
  const type = String(body?.type || 'application/octet-stream').split(';')[0].trim().toLowerCase().slice(0, 100)
  const size = Math.max(0, Number(body?.size) || 0)
  if (!UUID_RE.test(requestId)) return NextResponse.json({ error: 'requestId notöğri' }, { status: 400 })
  if (size > MAX) return NextResponse.json({ error: 'Fayl 2 GB dan katta' }, { status: 400 })
  const { data, error } = await serviceClient().from('design_requests').select('id').eq('id', requestId).maybeSingle()
  if (error) return NextResponse.json(MISSING(error.message) ? NEEDS_MIGRATION : { error: error.message }, { status: MISSING(error.message) ? 409 : 500 })
  if (!data) return NextResponse.json({ error: "Dizayn sörovi topilmadi" }, { status: 404 })
  const ext = (name.includes('.') ? name.split('.').pop()! : 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin'
  const key = `design/req/${requestId}/${new Date().toISOString().slice(0, 7)}/${randomUUID()}.${ext}`
  return NextResponse.json({ url: presignPut(key), media: { kind: mediaKindOf(type, name), key, type, name, size } })
}
