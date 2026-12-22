import { NextResponse, type NextRequest } from 'next/server'
import { serviceClient } from '@/lib/storage/access'
import { bad, dbError, readItemBody, specKeyTaken, UUID, wmsActor } from '@/lib/wms/server'

export const dynamic = 'force-dynamic'

/** PATCH — materialni tahrirlash; { archived: true|false } — arxivga / qaytarish (o'chirilmaydi, tarix saqlanadi) */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const r = await wmsActor()
  if ('error' in r) return r.error
  const { id } = await ctx.params
  if (!UUID.test(id)) return bad('Material topilmadi', 404)
  const body = await req.json().catch(() => null)
  let patch: Record<string, unknown>
  if (typeof body?.archived === 'boolean') {
    patch = { archived_at: body.archived ? new Date().toISOString() : null }
  } else {
    const parsed = readItemBody(body)
    if ('error' in parsed) return bad(parsed.error)
    patch = parsed.value
    const taken = await specKeyTaken(parsed.value.spec_key, id)
    if (taken) return bad(`Bu qoğoz «${taken}» materialiga boğlangan`, 409)
  }
  const { data, error } = await serviceClient().from('wms_items')
    .update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id).select('id').maybeSingle()
  if (error) return error.code === '23505' ? bad('Bunday nomli material bor', 409) : dbError(error.message)
  if (!data) return bad('Material topilmadi', 404)
  return NextResponse.json({ ok: true })
}
