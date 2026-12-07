import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor } from '@/lib/storage/access'
import { canUseLeads } from '@/lib/crm/leads'
import { presignGet, presignInlineStable } from '@/lib/storage/r2'

export const dynamic = 'force-dynamic'

// CRM suhbatidagi media (L24): GET /api/leads/media?key=crm/media/...&name=... → R2 ga 302.
// Faqat CRM xodimlari (admin, menejer); kalit faqat crm/media/ ichida. ?dl=1 — yuklab olish.
const KEY_RE = /^crm\/media\/(telegram|instagram)\/\d{4}-\d{2}\/[0-9a-f-]{36}\.[a-z0-9]{1,6}$/

export async function GET(req: NextRequest) {
  const actor = await getFileActor()
  if (!canUseLeads(actor)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const key = req.nextUrl.searchParams.get('key') || ''
  if (!KEY_RE.test(key)) return NextResponse.json({ error: 'Kalit notöğri' }, { status: 400 })
  const name = (req.nextUrl.searchParams.get('name') || key.split('/').pop()!).slice(0, 200)
  try {
    if (req.nextUrl.searchParams.get('dl') === '1') return NextResponse.redirect(presignGet(key, name, false), 302)
    // Bir soat davomida bir xil havola — pleyer/rasm brauzer keşidan olinadi
    const { url, freshFor } = presignInlineStable(key, name)
    const res = NextResponse.redirect(url, 302)
    res.headers.set('Cache-Control', `private, max-age=${Math.max(0, freshFor - 60)}`)
    return res
  } catch (e: any) {
    return NextResponse.json({ error: `R2 xatosi: ${e?.message ?? e}` }, { status: 502 })
  }
}
