import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { serviceClient, UUID_RE } from '@/lib/storage/access'
import { canMarkDefects, currentActor } from '@/lib/employees/server'
import { advanceOrder } from '@/lib/orders/advanceOrder'
import { logActivity } from '@/lib/activity/log'
import { revokeForDefect, type DefectPart } from '@/lib/kpi/award'

export const dynamic = 'force-dynamic'

/** n kitobni k xodimga teng bo'lish: qoldiq birinchilarga (10 / 3 → 4, 3, 3). 0 chiqqanlar yozilmaydi */
function splitEven(n: number, k: number): number[] {
  const base = Math.floor(n / k)
  const rest = n % k
  return Array.from({ length: k }, (_, i) => base + (i < rest ? 1 : 0))
}

/**
 * POST { employeeIds: string[], note? } — buyurtmani "Yaroqsiz" (brak) deb belgilash.
 * Buyurtmadagi kitoblar soni tanlangan xodimlar orasida teng bo'linib, har biriga brak yoziladi;
 * so'ng buyurtma bekor qilinadi (Kanbandan yo'qoladi) — menejer uni qaytadan yozadi.
 */
export async function POST(req: NextRequest, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP // Next 15: params — Promise (Tizim 9)
  const actor = await currentActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canMarkDefects(actor)) return NextResponse.json({ error: "Brak belgilaşga ruxsat yöq" }, { status: 403 })
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'Buyurtma topilmadi' }, { status: 404 })

  let body: any
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Notöğri JSON' }, { status: 400 }) }
  const employeeIds: string[] = Array.from(new Set((Array.isArray(body?.employeeIds) ? body.employeeIds : []).map(String)))
  const note = String(body?.note ?? '').trim().slice(0, 1000) || null
  // Brak qaysi qismda: ichki qism / muqova / butun kitob — boshqa qism xodimlarining bali saqlanadi
  const part: DefectPart = body?.part === 'inner' || body?.part === 'cover' ? body.part : 'whole'
  if (!employeeIds.length || employeeIds.length > 50 || !employeeIds.every((x) => UUID_RE.test(x))) {
    return NextResponse.json({ error: 'Kamida bitta xodimni tanlang' }, { status: 400 })
  }

  const db = serviceClient()
  const [{ data: order }, { data: emps }] = await Promise.all([
    db.from('orders').select('id, order_number, stage, quantity, order_items(name, quantity)').eq('id', params.id).maybeSingle(),
    db.from('employees').select('id').in('id', employeeIds),
  ])
  if (!order) return NextResponse.json({ error: 'Buyurtma topilmadi' }, { status: 404 })
  if (order.stage === 'cancelled') return NextResponse.json({ error: 'Buyurtma allaqaçon bekor qilingan' }, { status: 409 })
  if ((emps || []).length !== employeeIds.length) return NextResponse.json({ error: 'Xodim topilmadi' }, { status: 400 })

  const items = (order.order_items || []) as { name: string | null; quantity: number | null }[]
  const books = Math.max(1, items.reduce((s, i) => s + (Number(i.quantity) || 0), 0) || Number(order.quantity) || 1)
  const title = items.map((i) => i.name).filter(Boolean).join(', ') || null
  const parts = splitEven(books, employeeIds.length)

  const rows = employeeIds
    .map((employee_id, i) => ({
      order_id: order.id,
      employee_id,
      quantity: parts[i],
      order_number: order.order_number,
      book_title: title,
      note,
      marked_by: actor.employeeId,
      marked_by_email: actor.email,
    }))
    .filter((r) => r.quantity > 0)
  const { error: insErr } = await db.from('order_defects').insert(rows)
  if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 })

  // Buyurtma bekor qilinadi (bosqich tarixi va ruxsat tekshiruvi — umumiy dvigatel orqali)
  const res = await advanceOrder((await createClient()) as any, order.id, 'cancelled', { reason: 'defect' })
  if (!res.success) {
    // Bekor qilinmasa — brak yozuvlari ham qaytariladi (yarim holat qolmasin)
    await db.from('order_defects').delete().eq('order_id', order.id).in('employee_id', employeeIds)
    return NextResponse.json({ error: res.error || 'Buyurtma bekor qilinmadi' }, { status: 400 })
  }
  // Ball qaytarib olinadi (jarima yo'q): brak bo'lmagan qism xodimlarining bali qoladi
  const revoked = await revokeForDefect(order.id, part)
  // Tarix: brak — kimlarga, necha kitob, qaysi qism; buyurtma bekor qilindi
  await logActivity({
    actor, action: 'defect', orderId: order.id, fromStage: order.stage ?? null, toStage: 'cancelled',
    details: { note, part, revokedPoints: revoked.points, revokedLogIds: revoked.ids, workers: rows.map((r) => ({ id: r.employee_id, count: r.quantity })) },
  })
  return NextResponse.json({ ok: true, books, split: rows.map((r) => ({ employeeId: r.employee_id, quantity: r.quantity })) })
}
