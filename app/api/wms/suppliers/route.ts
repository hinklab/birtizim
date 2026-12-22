import { NextResponse, type NextRequest } from 'next/server'
import { serviceClient } from '@/lib/storage/access'
import { bad, dbError, wmsActor } from '@/lib/wms/server'
import { loadSuppliers, readSupplierBody } from '@/lib/wms/purchases'

export const dynamic = 'force-dynamic'

/** GET — yetkazib beruvchilar: xaridlar soni, jami summa va qarzimiz qoldig'i bilan */
export async function GET() {
  const r = await wmsActor()
  if ('error' in r) return r.error
  const res = await loadSuppliers()
  if ('error' in res) return dbError(res.error)
  return NextResponse.json(res)
}

/** POST { name, phone, note } — yangi yetkazib beruvchi */
export async function POST(req: NextRequest) {
  const r = await wmsActor()
  if ('error' in r) return r.error
  const parsed = readSupplierBody(await req.json().catch(() => null))
  if ('error' in parsed) return bad(parsed.error)
  const { data, error } = await serviceClient().from('wms_suppliers')
    .insert({ ...parsed.value, created_by: r.actor.employeeId }).select('id').single()
  if (error) return error.code === '23505' ? bad('Bunday nomli yetkazib beruvçi bor', 409) : dbError(error.message)
  return NextResponse.json({ id: data.id })
}
