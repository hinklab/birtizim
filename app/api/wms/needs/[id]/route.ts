import { NextResponse, type NextRequest } from 'next/server'
import { serviceClient } from '@/lib/storage/access'
import { bad, dbError, UUID, wmsActor } from '@/lib/wms/server'

export const dynamic = 'force-dynamic'

/** DELETE — qo'lda yozilgan bandni olib tashlash (ombor harakati emas — faqat reja; qoldiq o'zgarmaydi) */
export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const r = await wmsActor()
  if ('error' in r) return r.error
  const { id } = await ctx.params
  if (!UUID.test(id)) return bad('Yozuv topilmadi', 404)
  const { data, error } = await serviceClient().from('wms_order_needs').delete().eq('id', id).select('id')
  if (error) return dbError(error.message)
  if (!data?.length) return bad('Yozuv topilmadi', 404)
  return NextResponse.json({ ok: true })
}
