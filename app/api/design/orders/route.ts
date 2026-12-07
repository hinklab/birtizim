import { NextResponse, type NextRequest } from 'next/server'
import { UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'
import { canUseDesignChat, roleOf } from '@/lib/design/chat'

export const dynamic = 'force-dynamic'

// CRM chatidan "Dizaynerga yuborish" — qaysi buyurtmaga: mijozning faol (arxivlanmagan) buyurtmalari.
//  GET ?clientId=…[&orderId=…] → { orders: [{ id, number, name, stage }] }   orderId — lidga bog'langan buyurtma (mijozsiz bo'lsa ham)
export async function GET(req: NextRequest) {
  const actor = await getFileActor()
  if (!canUseDesignChat(actor) || roleOf(actor) === 'designer') return NextResponse.json({ error: 'Faqat menejer' }, { status: 403 })
  const clientId = req.nextUrl.searchParams.get('clientId') || ''
  const orderId = req.nextUrl.searchParams.get('orderId') || ''
  if (!UUID_RE.test(clientId) && !UUID_RE.test(orderId)) return NextResponse.json({ orders: [] })
  let q = serviceClient().from('orders').select('id, order_number, order_name, stage, created_at, order_items(name)')
    .not('stage', 'in', '("cancelled","delivered")').neq('status', 'archived').order('created_at', { ascending: false }).limit(30)
  q = UUID_RE.test(clientId) && UUID_RE.test(orderId) ? q.or(`client_id.eq.${clientId},id.eq.${orderId}`)
    : UUID_RE.test(clientId) ? q.eq('client_id', clientId) : q.eq('id', orderId)
  const { data, error } = await q
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({
    orders: ((data || []) as any[]).map((o) => ({ id: o.id, number: o.order_number, name: o.order_items?.[0]?.name || o.order_name || '', stage: o.stage })),
  })
}
