import { NextResponse, type NextRequest } from 'next/server'
import { serviceClient } from '@/lib/storage/access'
import { bad, dbError, readItemBody, specKeyTaken, wmsActor } from '@/lib/wms/server'

export const dynamic = 'force-dynamic'

/** POST { name, category, unit, pack_name, pack_size, min_qty, note } — yangi material */
export async function POST(req: NextRequest) {
  const r = await wmsActor()
  if ('error' in r) return r.error
  const parsed = readItemBody(await req.json().catch(() => null))
  if ('error' in parsed) return bad(parsed.error)
  const taken = await specKeyTaken(parsed.value.spec_key, null)
  if (taken) return bad(`Bu qoğoz «${taken}» materialiga boğlangan`, 409)
  const { data, error } = await serviceClient().from('wms_items')
    .insert({ ...parsed.value, created_by: r.actor.employeeId }).select('id').single()
  if (error) return error.code === '23505' ? bad('Bunday nomli material bor', 409) : dbError(error.message)
  return NextResponse.json({ id: data.id })
}
