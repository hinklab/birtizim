import { NextResponse, type NextRequest } from 'next/server'
import { randomUUID } from 'node:crypto'
import { serviceClient } from '@/lib/storage/access'
import { getFinanceActor } from '@/lib/crm/team'
import { logFinance } from '@/lib/activity/finance'
import { monthLockError } from '@/lib/finance/monthLock'
import { bad, dbError, loadItems, UUID, wmsActor } from '@/lib/wms/server'
import { loadPurchases } from '@/lib/wms/purchases'
import { parseNum } from '@/lib/wms/shared'

export const dynamic = 'force-dynamic'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const FINANCE_ROLES = ['admin', 'manager', 'accountant']

/** GET — xaridlar ro'yxati (yangisi tepada), har birida materiallar va qolgan qarz */
export async function GET() {
  const r = await wmsActor()
  if ('error' in r) return r.error
  const res = await loadPurchases()
  if ('error' in res) return dbError(res.error)
  return NextResponse.json(res)
}

/**
 * POST { supplier_id, happened_on, lines: [{ item_id, qty, unit_price }], paid, method: 'cash'|'card', note }
 * Bitta amalda uch joy yangilanadi:
 *  1) ombor kirimi (har material — wms_moves, bitta doc_id);
 *  2) to'langan qism — Moliya kassasida «Material» xarajati (yopilgan oy qoidasi bilan);
 *  3) qarzga qolgan qism — Moliya → «Qarzlarimiz» (o'sha yerdan to'lanadi).
 * Biror qadam yozilmasa — oldingilari qaytarib olinadi (yarim yozilgan xarid qolmaydi).
 */
export async function POST(req: NextRequest) {
  const r = await wmsActor()
  if ('error' in r) return r.error
  // Pul yoziladi — Moliyaga kirishi bor xodim bo'lishi kerak (call center rahbari va operatori — yo'q)
  const fin = await getFinanceActor()
  if (!fin || !FINANCE_ROLES.includes(String(fin.role || '').toLowerCase())) return bad('Xaridni Moliyaga kirişi bor xodim yozadi', 403)

  const body = await req.json().catch(() => null)
  const supplierId = String(body?.supplier_id || '')
  if (!UUID.test(supplierId)) return bad('Yetkazib beruvçini tanlang')
  const date = ISO_DATE.test(String(body?.happened_on || '')) ? String(body.happened_on) : null
  if (!date) return bad('Sanani tanlang')
  const note = String(body?.note ?? '').trim().slice(0, 300)
  const raw: any[] = Array.isArray(body?.lines) ? body.lines.slice(0, 100) : []
  if (!raw.length) return bad('Kamida bitta material kiriting')

  const lines: { item_id: string; qty: number; unit_price: number }[] = []
  for (const l of raw) {
    const item_id = String(l?.item_id || '')
    if (!UUID.test(item_id)) return bad('Material tanlanmagan')
    if (lines.some((x) => x.item_id === item_id)) return bad('Bitta material ikki marta kiritilgan')
    const qty = parseNum(l?.qty)
    if (qty == null || qty <= 0) return bad('Miqdor notöğri')
    const price = parseNum(l?.unit_price)
    if (price == null || price < 0) return bad('Xaridda har material narxi kiritiladi')
    lines.push({ item_id, qty, unit_price: Math.round(price * 100) / 100 })
  }
  // Jami — qatorlar bo'yicha (so'mgacha yaxlitlanadi); brauzer yuborgan jami ishlatilmaydi
  const total = Math.round(lines.reduce((s, l) => s + l.qty * l.unit_price, 0))
  if (total <= 0) return bad('Xarid summasi 0 — narxlarni kiriting')
  const paid = body?.paid === '' || body?.paid == null ? total : Math.round(parseNum(body.paid) ?? -1)
  if (paid < 0 || paid > total) return bad('Tölangan summa 0 dan jami summagaça bölişi kerak')
  const method: 'cash' | 'card' = body?.method === 'card' ? 'card' : 'cash'

  const db = serviceClient()
  const [{ data: supplier }, items] = await Promise.all([
    db.from('wms_suppliers').select('id, name, archived_at').eq('id', supplierId).maybeSingle(),
    loadItems({ ids: lines.map((l) => l.item_id) }),
  ])
  if (!supplier || (supplier as any).archived_at) return bad('Yetkazib beruvçi topilmadi yoki arxivda', 404)
  if ('error' in items) return dbError(items.error)
  const byId = new Map(items.items.map((i) => [i.id, i]))
  for (const l of lines) if (!byId.get(l.item_id) || byId.get(l.item_id)!.archived) return bad('Material topilmadi yoki arxivda', 404)
  if (paid > 0) {
    const locked = await monthLockError(fin.role, [date])
    if (locked) return locked
  }

  const supplierName = String((supplier as any).name)
  const what = lines.map((l) => byId.get(l.item_id)!.name).join(', ').slice(0, 300)
  const description = `Ombor xaridi: ${supplierName} — ${what}`.slice(0, 500)
  const debt = total - paid
  const doc_id = randomUUID()
  let expenseId: string | null = null
  let debtId: string | null = null
  let purchaseId: string | null = null
  const undo = async () => {
    if (purchaseId) await db.from('wms_purchases').delete().eq('id', purchaseId)
    if (debtId) await db.from('our_debts').delete().eq('id', debtId)
    if (expenseId) await db.from('expenses').delete().eq('id', expenseId)
  }

  if (paid > 0) {
    const { data, error } = await db.from('expenses').insert({
      category: method === 'cash' ? 'expense_cash' : 'expense', amount: -paid, description, date,
      expense_category: 'material', added_by: r.actor.employeeId, created_at: new Date().toISOString(),
    }).select('id').single()
    if (error) return bad(`Kassaga yozib bölmadi: ${error.message}`, 500)
    expenseId = data.id
  }
  if (debt > 0) {
    const { data, error } = await db.from('our_debts').insert({
      creditor: supplierName, amount: debt, date, note: `Ombor xaridi — ${what}`.slice(0, 500), created_by: r.actor.employeeId,
    }).select('id').single()
    if (error) { await undo(); return bad(`Qarzni yozib bölmadi: ${error.message}`, 500) }
    debtId = data.id
  }
  {
    const { data, error } = await db.from('wms_purchases').insert({
      supplier_id: supplierId, doc_id, happened_on: date, total, paid, method: paid > 0 ? method : null, note,
      expense_id: expenseId, debt_id: debtId, employee_id: r.actor.employeeId, employee_name: r.actor.name,
    }).select('id').single()
    if (error) { await undo(); return dbError(error.message) }
    purchaseId = data.id
  }
  {
    const { error } = await db.from('wms_moves').insert(lines.map((l) => ({
      item_id: l.item_id, kind: 'in', qty: l.qty, unit_price: l.unit_price, reason: `Xarid: ${supplierName}${note ? ` — ${note}` : ''}`.slice(0, 300),
      doc_id, happened_on: date, employee_id: r.actor.employeeId, employee_name: r.actor.name,
    })))
    if (error) { await undo(); return dbError(error.message) }
  }

  if (paid > 0) await logFinance(fin, 'finance_create', { type: 'expense', amount: paid, method, date, description, expenseCategory: 'material' })
  if (debt > 0) await logFinance(fin, 'debt_create', { type: 'debt', amount: debt, date, description: `${supplierName} — ombor xaridi` })
  return NextResponse.json({ ok: true, id: purchaseId, total, paid, debt })
}
