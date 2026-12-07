import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { presignGet, presignInlineStable } from '@/lib/storage/r2'
import { MEDIA_KEY_OK, canUseDesignChat } from '@/lib/design/chat'

export const dynamic = 'force-dynamic'

// Dizayn chatidagi media: CRM'dan yuborilgan (crm/media/…) va dizayn so'roviga yuklangan (design/req/…) — GET ?key=…&name=…[&dl=1] → R2 ga 302.
// Dizayner CRM'ga kira olmaydi, shuning uchun alohida yo'l: kalit faqat dizayn chatiga yuborilgan bo'lsa ochiladi.
export async function GET(req: NextRequest) {
  const actor = await getFileActor()
  if (!canUseDesignChat(actor)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const key = req.nextUrl.searchParams.get('key') || ''
  if (!MEDIA_KEY_OK(key)) return NextResponse.json({ error: 'Kalit notöğri' }, { status: 400 })
  const { count } = await serviceClient().from('design_messages').select('id', { count: 'exact', head: true }).eq('media->>key', key)
  if (!count) return NextResponse.json({ error: 'Topilmadi' }, { status: 404 })
  const name = (req.nextUrl.searchParams.get('name') || key.split('/').pop()!).slice(0, 200)
  try {
    if (req.nextUrl.searchParams.get('dl') === '1') return NextResponse.redirect(presignGet(key, name, false), 302)
    const { url, freshFor } = presignInlineStable(key, name)
    const res = NextResponse.redirect(url, 302)
    res.headers.set('Cache-Control', `private, max-age=${Math.max(0, freshFor - 60)}`)
    return res
  } catch (e: any) {
    return NextResponse.json({ error: `R2 xatosi: ${e?.message ?? e}` }, { status: 502 })
  }
}
