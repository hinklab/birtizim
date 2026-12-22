import { NextResponse, type NextRequest } from 'next/server'
import { serviceClient } from '@/lib/storage/access'
import { bad, dbError, loadItems, wmsActor } from '@/lib/wms/server'
import { fmtQty } from '@/lib/wms/shared'

export const dynamic = 'force-dynamic'

/**
 * POST — yozuvni bekor qilish: asl yozuv o'chirilmaydi, unga teskari «Tuzatiş» yoziladi (tarix to'liq qoladi).
 * Bir yozuv faqat bir marta bekor qilinadi; bekor qilish yozuvining o'zi bekor qilinmaydi.
 */
export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const r = await wmsActor()
  if ('error' in r) return r.error
  const id = Number((await ctx.params).id)
  if (!Number.isSafeInteger(id) || id <= 0) return bad('Yozuv topilmadi', 404)
  const db = serviceClient()
  const { data: m, error } = await db.from('wms_moves').select('id, item_id, kind, qty, reverses, doc_id').eq('id', id).maybeSingle()
  if (error) return dbError(error.message)
  if (!m) return bad('Yozuv topilmadi', 404)
  const move = m as { id: number; item_id: string; kind: string; qty: number; reverses: number | null; doc_id: string }
  if (move.reverses) return bad('Bekor qiliş yozuvini bekor qilib bölmaydi')
  // Xaridga tegishli kirim alohida bekor qilinmaydi — pul yozuvlari bilan birga, butun xarid bekor qilinadi
  if (move.kind === 'in') {
    const { data: pur } = await db.from('wms_purchases').select('id').eq('doc_id', move.doc_id).is('cancelled_at', null).limit(1)
    if ((pur || []).length) return bad('Bu kirim xaridga tegişli — «Xaridlar» bölimida butun xaridni bekor qiling', 409)
  }
  const qty = -Number(move.qty)
  if (qty < 0) {
    // Kirim bekor qilinsa qoldiq kamayadi — ombordagidan ko'pini qaytarib bo'lmaydi
    const res = await loadItems({ ids: [move.item_id] })
    if ('error' in res) return dbError(res.error)
    const item = res.items[0]
    if (item && -qty > item.qty + 1e-9) return bad(`Omborda ${fmtQty(item.qty)} ${item.unit} qolgan — bu kirimni bekor qilib bölmaydi`, 409)
  }
  const label = move.kind === 'in' ? 'kirim' : move.kind === 'out' ? 'çiqim' : 'tuzatiş'
  const { error: insErr } = await db.from('wms_moves').insert({
    item_id: move.item_id, kind: 'adjust', qty, reason: `Bekor qilindi: ${label} №${move.id}`, reverses: move.id,
    employee_id: r.actor.employeeId, employee_name: r.actor.name,
  })
  if (insErr) return insErr.code === '23505' ? bad('Bu yozuv allaqaçon bekor qilingan', 409) : dbError(insErr.message)
  return NextResponse.json({ ok: true })
}
