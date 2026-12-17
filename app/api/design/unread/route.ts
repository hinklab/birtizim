import { NextResponse } from 'next/server'
import { timed } from '@/lib/perf/serverTiming'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { MISSING, canUseDesignChat } from '@/lib/design/chat'
import { fetchAllRows } from '@/lib/supabase/fetchAll'

export const dynamic = 'force-dynamic'

// Kanban kartasi uchun: har buyurtma dizayn chatida menga o'qilmagan xabarlar soni va oxirgi variant holati.
//  GET → { byOrder: { [orderId]: { unread, lastVersion, review } } }
// Faqat faol (arxivlanmagan) buyurtmalar.
async function handleGET() {
  const actor = await getFileActor()
  if (!canUseDesignChat(actor)) return NextResponse.json({ byOrder: {} })
  const db = serviceClient()
  try {
    const [msgs, reads] = await Promise.all([
      fetchAllRows<{ order_id: string; author_id: string | null; created_at: string; version: number | null; review: string | null }>((a, b) =>
        db.from('design_messages').select('order_id, author_id, created_at, version, review, order:orders!inner(stage, status)')
          .not('order.stage', 'in', '("cancelled","delivered")').neq('order.status', 'archived')
          .order('id').range(a, b) as any),
      db.from('design_reads').select('order_id, read_at').eq('employee_id', actor!.employeeId || '00000000-0000-0000-0000-000000000000'),
    ])
    if (reads.error) throw new Error(reads.error.message)
    const readAt = new Map(((reads.data || []) as { order_id: string; read_at: string }[]).map((r) => [r.order_id, r.read_at]))
    const byOrder: Record<string, { unread: number; lastVersion: number | null; review: string | null }> = {}
    for (const m of msgs) {
      const o = (byOrder[m.order_id] ||= { unread: 0, lastVersion: null, review: null })
      if (m.author_id !== actor!.employeeId && (!readAt.has(m.order_id) || m.created_at > readAt.get(m.order_id)!)) o.unread++
      if (m.version && (!o.lastVersion || m.version > o.lastVersion)) { o.lastVersion = m.version; o.review = m.review }
    }
    return NextResponse.json({ byOrder })
  } catch (e: any) {
    const msg = String(e?.message || e)
    return NextResponse.json(MISSING(msg) ? { byOrder: {}, needsMigration: true } : { error: msg }, { status: MISSING(msg) ? 200 : 500 })
  }
}

// Javobga server vaqti (Tizim 5, lib/perf/serverTiming.ts)
export const GET = timed(handleGET)
