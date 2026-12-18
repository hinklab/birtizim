import { NextResponse, type NextRequest } from 'next/server'
import { UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'
import { logActivity } from '@/lib/activity/log'
import { needsBegovka, parseSpec } from '@/lib/orders/bookSpec'

export const dynamic = 'force-dynamic'

/**
 * PATCH /api/orders/:id/spec  { itemId, spineMm }
 * Karishok (koreshok, mm) — dizayner texnik kartada har bir kitob uchun kiritadi. Boshqa maydonlar o'zgarmaydi.
 */
export async function PATCH(req: NextRequest, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP // Next 15: params — Promise (Tizim 9)
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: "id notöğri" }, { status: 400 })
  if (!['admin', 'manager', 'designer'].includes(actor.role ?? '')) {
    return NextResponse.json({ error: 'Karişokni faqat dizayner, menejer yoki admin kiritadi' }, { status: 403 })
  }

  const body = await req.json().catch(() => null)
  const itemId = String(body?.itemId ?? '')
  if (!UUID_RE.test(itemId)) return NextResponse.json({ error: "itemId notöğri" }, { status: 400 })
  const raw = body?.spineMm
  const spine = raw === null || raw === '' || raw === undefined ? null : Number(raw)
  if (spine !== null && (!Number.isFinite(spine) || spine <= 0 || spine >= 500)) {
    return NextResponse.json({ error: "Karişok 0 dan 500 mm gaça bölişi kerak" }, { status: 400 })
  }

  const db = serviceClient()
  const { data: item } = await db
    .from('order_items')
    .select('id, spec')
    .eq('id', itemId)
    .eq('order_id', params.id)
    .maybeSingle()
  if (!item) return NextResponse.json({ error: 'Kitob topilmadi' }, { status: 404 })
  if (!item.spec) return NextResponse.json({ error: "Bu kitobda texnik körsatkiç yöq" }, { status: 409 })

  const spec = parseSpec({ ...item.spec, spineMm: spine })
  const { error } = await db.from('order_items').update({ spec }).eq('id', itemId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  // Begovka karishokka bog'liq (5 mm dan kichik — kerak emas): bajarilmagan bo'lsa ro'yxat yangilanadi
  const { data: order } = await db.from('orders').select('postpress_expected, postpress_done').eq('id', params.id).maybeSingle()
  const expected = ((order as any)?.postpress_expected || []) as string[]
  const doneOps = ((order as any)?.postpress_done || []) as string[]
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (!doneOps.includes('begovka') && expected.length) {
    const want = needsBegovka(spec)
    const has = expected.includes('begovka')
    if (want && !has) {
      // Ish oqimi tartibida — laminatsiyadan keyin
      const at = expected.indexOf('laminatsiya')
      patch.postpress_expected = at >= 0 ? [...expected.slice(0, at + 1), 'begovka', ...expected.slice(at + 1)] : ['begovka', ...expected]
    } else if (!want && has) {
      patch.postpress_expected = expected.filter((x) => x !== 'begovka')
    }
  }
  await db.from('orders').update(patch).eq('id', params.id)
  // Tarix: texnik kartada karishok o'zgardi (oldingi va yangi qiymat)
  await logActivity({ actor, action: 'spec_edit', orderId: params.id, details: { field: 'spineMm', from: (item.spec as any)?.spineMm ?? null, to: spec.spineMm ?? null } })
  return NextResponse.json({ ok: true, spineMm: spec.spineMm })
}
