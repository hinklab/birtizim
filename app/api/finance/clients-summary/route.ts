import { NextResponse, type NextRequest } from 'next/server'
import { UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'
import { clientsFinance, debtOf, type ClientFinanceSummary } from '@/lib/finance/clientsSummary'
import { OPENING_LABEL } from '@/lib/finance/openingBalances'

export const dynamic = 'force-dynamic'

// Mijozlar moliyasi (hisob — lib/finance/clientsSummary.ts).
// GET            → { clients: { [clientId]: Summary } }
// GET ?clientId= → { summary, debtOrders: [...], payments: [...] }  (mijoz kartasi uchun)

const ROLES = ['admin', 'manager', 'sales', 'accountant']

export async function GET(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!ROLES.includes((actor.role || '').toLowerCase())) return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 403 })

  const clientId = req.nextUrl.searchParams.get('clientId') || ''
  if (clientId && !UUID_RE.test(clientId)) return NextResponse.json({ error: 'clientId notöğri' }, { status: 400 })

  let fin: Awaited<ReturnType<typeof clientsFinance>>
  try {
    fin = await clientsFinance(serviceClient(), clientId || undefined)
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Xato' }, { status: 500 })
  }
  const { map, orders, incomeRows, allocated, openings } = fin

  if (!clientId) return NextResponse.json({ clients: Object.fromEntries(Array.from(map.entries())) })

  const summary: ClientFinanceSummary = map.get(clientId) || { orders: 0, ordersSum: 0, debt: 0, paid: 0, spent: 0, credit: 0, lastActivity: null }
  // Boshlang'ich qoldiq qarzi — ro'yxat boshida (eng eskisi)
  const openingDebts = openings
    .filter((ob) => ob.remaining > 0)
    .map((ob) => ({ id: ob.id, label: OPENING_LABEL, name: ob.note, createdAt: ob.as_of, total: ob.amount, debt: ob.remaining }))
  const debtOrders = openingDebts.concat(orders
    .filter((o) => debtOf(o) > 0)
    .map((o) => ({
      id: o.id as string,
      label: String(o.telegram_card_no || o.order_number || ''),
      name: String(o.order_name || ''),
      createdAt: o.created_at as string,
      total: Math.max(0, Number(o.total_amount) || 0),
      debt: debtOf(o),
    })))
  const payments = incomeRows.slice(0, 50).map((e) => ({
    id: e.id,
    date: e.date,
    amount: Math.abs(Number(e.amount) || 0),
    method: e.category === 'income_cash' ? 'cash' : 'card',
    allocated: allocated.get(e.id) || 0,
  }))
  return NextResponse.json({ summary, debtOrders, payments })
}
