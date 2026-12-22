import { NextResponse, type NextRequest } from 'next/server'
import { serviceClient } from '@/lib/storage/access'
import { getFinanceActor } from '@/lib/crm/team'
import { factsFromExpense, logFinance } from '@/lib/activity/finance'
import { monthLockError } from '@/lib/finance/monthLock'
import { bad, dbError, loadItems, UUID, wmsActor } from '@/lib/wms/server'
import { fmtQty } from '@/lib/wms/shared'

export const dynamic = 'force-dynamic'

/**
 * POST — xaridni bekor qilish (xato kiritilgan bo'lsa). Xarid va kirimlar o'chirilmaydi:
 *  • har kirimga teskari «Tuzatiş» yoziladi (qoldiq qaytadi);
 *  • kassadagi xarajat yozuvi o'chiriladi (to'liq nusxasi Tarixda qoladi; yopilgan oy qoidasi bilan);
 *  • «Qarzlarimiz»dagi yozuv o'chiriladi — faqat undan hali to'lov qilinmagan bo'lsa.
 * Shartlar bajarilmasa hech narsa o'zgarmaydi.
 */
export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const r = await wmsActor()
  if ('error' in r) return r.error
  const fin = await getFinanceActor()
  if (!fin || !['admin', 'manager', 'accountant'].includes(String(fin.role || '').toLowerCase())) return bad('Xaridni Moliyaga kirişi bor xodim bekor qiladi', 403)
  const { id } = await ctx.params
  if (!UUID.test(id)) return bad('Xarid topilmadi', 404)
  const db = serviceClient()
  const { data: p, error } = await db.from('wms_purchases')
    .select('id, doc_id, happened_on, expense_id, debt_id, cancelled_at, supplier:wms_suppliers(name)').eq('id', id).maybeSingle()
  if (error) return dbError(error.message)
  if (!p) return bad('Xarid topilmadi', 404)
  const pur = p as any
  if (pur.cancelled_at) return bad('Bu xarid allaqaçon bekor qilingan', 409)

  // 1) Tekshiruvlar — hech narsa yozilmasdan oldin
  const [moves, expense, debtPays] = await Promise.all([
    db.from('wms_moves').select('id, item_id, qty').eq('doc_id', pur.doc_id).eq('kind', 'in'),
    pur.expense_id ? db.from('expenses').select('*').eq('id', pur.expense_id).maybeSingle() : Promise.resolve({ data: null }),
    pur.debt_id ? db.from('our_debt_payments').select('id').eq('debt_id', pur.debt_id).limit(1) : Promise.resolve({ data: [] as any[] }),
  ])
  if (moves.error) return dbError(moves.error.message)
  if ((debtPays.data || []).length) return bad('Bu xarid qarzidan tölov qilingan — avval Moliya → Qarzlarimizda tölovni töğrilang', 409)
  if (expense.data) {
    const locked = await monthLockError(fin.role, [(expense.data as any).date])
    if (locked) return locked
  }
  const mv = (moves.data || []) as { id: number; item_id: string; qty: number }[]
  const items = await loadItems({ ids: mv.map((m) => m.item_id) })
  if ('error' in items) return dbError(items.error)
  const byId = new Map(items.items.map((i) => [i.id, i]))
  for (const m of mv) {
    const item = byId.get(m.item_id)
    if (item && Number(m.qty) > item.qty + 1e-9) {
      return bad(`«${item.name}»: omborda ${fmtQty(item.qty)} ${item.unit} qolgan, xaridda ${fmtQty(Number(m.qty))} edi — bir qismi işlatilgan, bekor qilib bölmaydi`, 409)
    }
  }

  // 2) Ombor: teskari yozuvlar
  if (mv.length) {
    const { error: e } = await db.from('wms_moves').insert(mv.map((m) => ({
      item_id: m.item_id, kind: 'adjust', qty: -Number(m.qty), reason: `Xarid bekor qilindi: ${pur.supplier?.name || ''}`.trim(), reverses: m.id,
      employee_id: r.actor.employeeId, employee_name: r.actor.name,
    })))
    if (e) return e.code === '23505' ? bad('Bu xarid kirimlari allaqaçon bekor qilingan', 409) : dbError(e.message)
  }
  // 3) Pul: kassa yozuvi va qarz
  if (expense.data) {
    const { error: e } = await db.from('expenses').delete().eq('id', pur.expense_id)
    if (!e) await logFinance(fin, 'finance_delete', { ...factsFromExpense(expense.data as any), snapshot: expense.data as Record<string, unknown> })
  }
  if (pur.debt_id) {
    const { data: debtRow } = await db.from('our_debts').select('*').eq('id', pur.debt_id).maybeSingle()
    const { error: e } = await db.from('our_debts').delete().eq('id', pur.debt_id)
    if (!e && debtRow) await logFinance(fin, 'debt_delete', { type: 'debt', amount: Number((debtRow as any).amount) || 0, date: (debtRow as any).date ?? null, description: String((debtRow as any).creditor || ''), snapshot: debtRow as Record<string, unknown> })
  }
  await db.from('wms_purchases').update({ cancelled_at: new Date().toISOString() }).eq('id', id)
  return NextResponse.json({ ok: true })
}
