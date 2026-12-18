import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { createClient } from '@/lib/supabase/server'
import { PIN_MAX_ATTEMPTS, checkPin, hashPin, isValidPin } from '@/lib/auth/pin'

export const dynamic = 'force-dynamic'

// PIN kod (har xodim o'zi uchun). Jadval: employee_pins — faqat server o'qiydi.
//  GET                                  → { enabled, ready }
//  POST { action: 'verify', pin }       → { ok } | { ok: false, left } | { locked: true } (5 marta xato — sessiya yopiladi)
//  POST { action: 'set', pin, current } → yoqish yoki o'zgartirish (yoqilgan bo'lsa joriy PIN shart)
//  POST { action: 'disable', current }  → o'chirish (joriy PIN shart)

const missingTable = (msg?: string) => /employee_pins|schema cache/.test(msg || '')

async function loadRow(employeeId: string) {
  return serviceClient().from('employee_pins').select('pin_hash, failed_attempts').eq('employee_id', employeeId).maybeSingle()
}

export async function GET() {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!actor.employeeId) return NextResponse.json({ enabled: false, ready: true })
  const { data, error } = await loadRow(actor.employeeId)
  if (error) return NextResponse.json({ enabled: false, ready: !missingTable(error.message) })
  return NextResponse.json({ enabled: Boolean(data), ready: true })
}

export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!actor.employeeId) return NextResponse.json({ error: 'Xodim yozuvi topilmadi' }, { status: 400 })
  let body: any
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Notöğri sörov' }, { status: 400 }) }
  const action = String(body?.action || '')
  const db = serviceClient()
  const { data: row, error } = await loadRow(actor.employeeId)
  if (error) {
    return NextResponse.json(
      { error: missingTable(error.message) ? "PIN kod hali sozlanmagan (bazani yangilash kerak)" : error.message },
      { status: missingTable(error.message) ? 409 : 500 }
    )
  }

  if (action === 'verify') {
    if (!row) return NextResponse.json({ ok: true }) // PIN yoqilmagan
    if (isValidPin(body?.pin) && checkPin(body.pin, row.pin_hash)) {
      if (row.failed_attempts) await db.from('employee_pins').update({ failed_attempts: 0 }).eq('employee_id', actor.employeeId)
      return NextResponse.json({ ok: true })
    }
    const failed = (row.failed_attempts || 0) + 1
    if (failed >= PIN_MAX_ATTEMPTS) {
      // Ko'p marta xato — sessiya yopiladi; login va parol bilan qayta kirgach PINni yangilash mumkin
      await db.from('employee_pins').update({ failed_attempts: 0 }).eq('employee_id', actor.employeeId)
      // Faqat shu qurilma: PIN shu yerda terilgan, xodimning boshqa qurilmalari ishlayveradi
      await (await createClient()).auth.signOut({ scope: 'local' }).catch(() => {})
      return NextResponse.json({ ok: false, locked: true })
    }
    await db.from('employee_pins').update({ failed_attempts: failed }).eq('employee_id', actor.employeeId)
    return NextResponse.json({ ok: false, left: PIN_MAX_ATTEMPTS - failed })
  }

  if (action === 'set' || action === 'disable') {
    // Yoqilgan PINni o'zgartirish yoki o'chirish — joriy PIN bilan
    if (row && !(isValidPin(body?.current) && checkPin(body.current, row.pin_hash))) {
      return NextResponse.json({ error: "Joriy PIN kod notöğri" }, { status: 400 })
    }
    if (action === 'disable') {
      if (row) await db.from('employee_pins').delete().eq('employee_id', actor.employeeId)
      return NextResponse.json({ enabled: false })
    }
    if (!isValidPin(body?.pin)) return NextResponse.json({ error: "PIN kod 4 ta raqamdan iborat bölishi kerak" }, { status: 400 })
    const { error: upErr } = await db.from('employee_pins').upsert({
      employee_id: actor.employeeId, pin_hash: hashPin(body.pin), failed_attempts: 0, updated_at: new Date().toISOString(),
    })
    if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 })
    return NextResponse.json({ enabled: true })
  }

  return NextResponse.json({ error: "Nomaʼlum amal" }, { status: 400 })
}
