import { NextResponse, type NextRequest } from 'next/server'
import { serviceClient } from '@/lib/storage/access'
import { ACCESS_ROLES, canManageEmployees, currentActor } from '@/lib/employees/server'

export const dynamic = 'force-dynamic'

/** GET — lavozimlar ro'yxati */
export async function GET() {
  const actor = await currentActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { data, error } = await serviceClient().from('employee_positions').select('id, name, access_role').order('created_at')
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ positions: data || [] })
}

/** POST { name, accessRole } — yangi lavozim (faqat admin). accessRole — tizimdagi ruxsat darajasi */
export async function POST(req: NextRequest) {
  const actor = await currentActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canManageEmployees(actor)) return NextResponse.json({ error: 'Faqat admin lavozim qöşa oladi' }, { status: 403 })

  let body: any
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Notöğri JSON' }, { status: 400 }) }
  const name = String(body?.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)
  const accessRole = String(body?.accessRole ?? 'worker')
  if (name.length < 2) return NextResponse.json({ error: 'Lavozim nomini kiriting' }, { status: 400 })
  if (!(ACCESS_ROLES as readonly string[]).includes(accessRole)) return NextResponse.json({ error: 'Ruxsat darajasi notöğri' }, { status: 400 })

  const { data, error } = await serviceClient()
    .from('employee_positions')
    .insert({ name, access_role: accessRole })
    .select('id, name, access_role')
    .single()
  if (error) {
    const msg = error.code === '23505' ? 'Bunday lavozim bor' : error.message
    return NextResponse.json({ error: msg }, { status: error.code === '23505' ? 409 : 500 })
  }
  return NextResponse.json({ position: data })
}
