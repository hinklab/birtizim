import { NextResponse, type NextRequest } from 'next/server'
import { UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'
import { logActivity } from '@/lib/activity/log'

export const dynamic = 'force-dynamic'

/**
 * DELETE — buyurtmadagi "Muammo bor" belgisini olish (Kanban "Hal qilindi", dizayn kartasi "Tayyor").
 * Oldin brauzer orders jadvaliga o'zi yozardi; endi jadval brauzerdan yozishga yopiq (Tizim 3).
 */
export async function DELETE(_req: NextRequest, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP // Next 15: params — Promise (Tizim 9)
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'Buyurtma topilmadi' }, { status: 404 })
  const { data, error } = await serviceClient()
    .from('orders')
    .update({ has_issue: false, issue_topic: null, updated_at: new Date().toISOString() })
    .eq('id', params.id).eq('has_issue', true)
    .select('id')
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  // Belgi allaqaçon olingan bo'lsa (boshqa xodim) — xato emas
  if (data?.length) await logActivity({ actor, action: 'issue_clear', orderId: params.id })
  return NextResponse.json({ ok: true })
}
