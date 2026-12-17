import { NextResponse, type NextRequest } from 'next/server'
import { serviceClient, systemClient, UUID_RE } from '@/lib/storage/access'
import { canManageEmployees, canMarkDefects, currentActor, randomPassword } from '@/lib/employees/server'
import { loadEmployeeDetail } from '@/lib/employees/queries'

export const dynamic = 'force-dynamic'

/** GET — xodim profili va braklari. Admin/menejer/sotuvchi yoki xodimning o'zi ("me" — o'zi) */
export async function GET(_req: NextRequest, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP // Next 15: params — Promise (Tizim 9)
  const actor = await currentActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const id = params.id === 'me' ? actor.employeeId : params.id
  if (!id || !UUID_RE.test(id)) return NextResponse.json({ error: 'Xodim topilmadi' }, { status: 404 })
  if (id !== actor.employeeId && !canMarkDefects(actor)) return NextResponse.json({ error: 'Ruxsat yöq' }, { status: 403 })

  try {
    const detail = await loadEmployeeDetail(id)
    if (!detail) return NextResponse.json({ error: 'Xodim topilmadi' }, { status: 404 })
    return NextResponse.json({ ...detail, canManage: canManageEmployees(actor) && id !== actor.employeeId })
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Server xatosi' }, { status: 500 })
  }
}

/**
 * PATCH { action } — faqat admin, o'ziga emas:
 *   'reset-password' → yangi tasodifiy parol (javobda bir marta)
 *   'block' / 'unblock' → tizimga kirishni to'xtatish / qaytarish
 */
export async function PATCH(req: NextRequest, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP // Next 15: params — Promise (Tizim 9)
  const actor = await currentActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canManageEmployees(actor)) return NextResponse.json({ error: 'Faqat admin' }, { status: 403 })
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'Xodim topilmadi' }, { status: 404 })
  if (params.id === actor.employeeId) return NextResponse.json({ error: "Özingizni bu yerdan özgartirib bölmaydi — Profil sahifasidan" }, { status: 400 })

  let body: any
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Notöğri JSON' }, { status: 400 }) }
  const action = String(body?.action ?? '')

  const db = serviceClient()
  const { data: emp } = await db.from('employees').select('id, auth_user_id').eq('id', params.id).maybeSingle()
  if (!emp) return NextResponse.json({ error: "Xodim topilmadi (öçirilgan bölişi mumkin) — sahifani yangilang" }, { status: 404 })
  if (!emp.auth_user_id) return NextResponse.json({ error: "Bu xodimning kiriş logini yöq" }, { status: 400 })

  // Bosh admin (platforma egasi) hisobini boshqa admin o'zgartira olmaydi: parolini almashtirgan odam hamma kompaniyaga kirardi (Tizim 3)
  if (['reset-password', 'block', 'unblock'].includes(action)) {
    const { data: target, error: tErr } = await systemClient().auth.admin.getUserById(emp.auth_user_id)
    if (tErr || !target?.user) return NextResponse.json({ error: tErr?.message || 'Xodim hisobi topilmadi' }, { status: 400 })
    if (target.user.app_metadata?.platform_admin === true) return NextResponse.json({ error: 'Boş admin hisobini bu yerdan özgartirib bölmaydi' }, { status: 403 })
  }

  if (action === 'reset-password') {
    const password = randomPassword()
    const { error } = await systemClient().auth.admin.updateUserById(emp.auth_user_id, { password })
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    return NextResponse.json({ ok: true, password })
  }
  if (action === 'block' || action === 'unblock') {
    const blocked = action === 'block'
    const { error } = await systemClient().auth.admin.updateUserById(emp.auth_user_id, { ban_duration: blocked ? '876000h' : 'none' })
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    await db.from('employees').update({ is_active: !blocked }).eq('id', params.id)
    return NextResponse.json({ ok: true, blocked })
  }
  return NextResponse.json({ error: "Nomaʼlum amal" }, { status: 400 })
}
