import { NextResponse, type NextRequest } from 'next/server'
import { serviceClient } from '@/lib/storage/access'
import { bad, dbError, UUID, wmsActor } from '@/lib/wms/server'
import { readSupplierBody } from '@/lib/wms/purchases'

export const dynamic = 'force-dynamic'

/** PATCH — tahrirlash; { archived: true|false } — arxivga / qaytarish (xaridlar tarixi saqlanadi) */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const r = await wmsActor()
  if ('error' in r) return r.error
  const { id } = await ctx.params
  if (!UUID.test(id)) return bad('Yetkazib beruvçi topilmadi', 404)
  const body = await req.json().catch(() => null)
  let patch: Record<string, unknown>
  if (typeof body?.archived === 'boolean') patch = { archived_at: body.archived ? new Date().toISOString() : null }
  else {
    const parsed = readSupplierBody(body)
    if ('error' in parsed) return bad(parsed.error)
    patch = parsed.value
  }
  const { data, error } = await serviceClient().from('wms_suppliers')
    .update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id).select('id').maybeSingle()
  if (error) return error.code === '23505' ? bad('Bunday nomli yetkazib beruvçi bor', 409) : dbError(error.message)
  if (!data) return bad('Yetkazib beruvçi topilmadi', 404)
  return NextResponse.json({ ok: true })
}
