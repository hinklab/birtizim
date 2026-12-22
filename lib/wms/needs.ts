import 'server-only'
import { serviceClient } from '@/lib/storage/access'
import { selectAllIn } from '@/lib/supabase/fetchAll'
import { hasFeature } from '@/lib/company/features'
import { syncCompanyFeatures } from '@/lib/company/configServer'
import { bookNeeds, BOOK_TRACK_LABEL } from '@/lib/wms/bookNeeds'
import type { WmsNeedRow } from '@/lib/wms/shared'

// Ombor 3-bosqich: «band» — faol buyurtmalarga kerak bo'lib, hali chiqarilmagan material.
//   band qoldig'i = kerak − shu buyurtmaga chiqarilgani (wms_moves.order_id bo'yicha, bekor qilinganlari ayirilgan).
// Kerak ikki manbadan: qo'lda yozilgan (wms_order_needs — hamma kompaniya) va kitob hisoblagichi (qo'shimcha yoqilgan
// bo'lsa; ish «Bajarildi» bo'lgach hisobdan chiqadi). Faol buyurtma — taxtadagi (yetkazilmagan, bekor qilinmagan, arxivlanmagan).

const n = (v: unknown) => Number(v) || 0

export async function loadNeeds(): Promise<{ rows: WmsNeedRow[]; reserved: Map<string, number> } | { error: string }> {
  await syncCompanyFeatures()
  const books = hasFeature('mes_books')
  const db = serviceClient()
  const [orders, manual, items] = await Promise.all([
    db.from('orders')
      .select('id, order_number, order_name, stage, quantity, tracks_done, order_items(name, spec, quantity)')
      .not('stage', 'in', '("cancelled","delivered")').neq('status', 'archived').neq('status', 'cancelled')
      .order('created_at', { ascending: false }).limit(2000),
    db.from('wms_order_needs').select('id, order_id, item_id, qty, note'),
    db.from('wms_items').select('id, name, unit, spec_key, archived_at'),
  ])
  if (orders.error) return { error: orders.error.message }
  if (manual.error) return { error: manual.error.message }
  if (items.error) return { error: items.error.message }
  const active = new Map<string, any>(((orders.data || []) as any[]).map((o) => [o.id, o]))
  const itemById = new Map<string, any>(((items.data || []) as any[]).map((i) => [i.id, i]))
  const itemByKey = new Map<string, any>(((items.data || []) as any[]).filter((i) => i.spec_key && !i.archived_at).map((i) => [i.spec_key, i]))

  // (buyurtma, material) → kerak; qo'lda yozilgani va hisoblangani qo'shiladi
  type Acc = { order: any; item: any; need: number; manualId: string | null; source: string[]; note: string }
  const acc = new Map<string, Acc>()
  const put = (order: any, item: any) => {
    const k = `${order.id}|${item.id}`
    let a = acc.get(k)
    if (!a) { a = { order, item, need: 0, manualId: null, source: [], note: '' }; acc.set(k, a) }
    return a
  }
  for (const m of (manual.data || []) as any[]) {
    const order = active.get(m.order_id), item = itemById.get(m.item_id)
    if (!order || !item) continue
    const a = put(order, item)
    a.need += n(m.qty); a.manualId = m.id; a.source.push('Qölda'); a.note = m.note || ''
  }
  if (books) {
    for (const order of Array.from(active.values())) {
      const done = new Set<string>(order.tracks_done || [])
      // Bosmadan o'tib ketgan (qo'lda surilgan bo'lsa ham) buyurtmada qog'oz band emas
      if (!['reception', 'design', 'design_ready', 'print'].includes(order.stage || 'reception')) continue
      for (const need of bookNeeds(order.order_items, order.quantity)) {
        if (done.has(need.track)) continue
        const item = itemByKey.get(need.spec_key)
        if (!item) continue
        const a = put(order, item)
        a.need += need.qty; a.source.push(BOOK_TRACK_LABEL[need.track])
      }
    }
  }
  if (!acc.size) return { rows: [], reserved: new Map() }

  // Shu buyurtmalarga allaqachon chiqarilgan (chiqim −, bekor qilish +)
  const orderIds = Array.from(new Set(Array.from(acc.values()).map((a) => a.order.id)))
  const moves = await selectAllIn<any>(orderIds, (chunk, a, b) =>
    db.from('wms_moves').select('id, order_id, item_id, qty, reverses').in('order_id', chunk).order('id').range(a, b))
  if (moves.error) return { error: moves.error.message }
  const outs = (moves.data || []) as any[]
  // Bekor qilish yozuvida order_id yo'q — asl yozuv id'si bo'yicha topiladi
  const outIds = outs.map((m) => m.id)
  const revs = outIds.length
    ? await selectAllIn<any>(outIds.map(String), (chunk, a, b) => db.from('wms_moves').select('reverses').in('reverses', chunk).order('id').range(a, b))
    : { data: [] as any[], error: null }
  if (revs.error) return { error: revs.error.message }
  const reversed = new Set(((revs.data || []) as any[]).map((r) => Number(r.reverses)))
  const issued = new Map<string, number>()
  for (const m of outs) {
    if (reversed.has(Number(m.id)) || n(m.qty) >= 0) continue
    const k = `${m.order_id}|${m.item_id}`
    issued.set(k, (issued.get(k) || 0) - n(m.qty))
  }

  const reserved = new Map<string, number>()
  const rows: WmsNeedRow[] = []
  for (const [k, a] of Array.from(acc.entries())) {
    const got = issued.get(k) || 0
    const left = Math.max(0, Math.round((a.need - got) * 1000) / 1000)
    if (left > 0) reserved.set(a.item.id, (reserved.get(a.item.id) || 0) + left)
    rows.push({
      key: k, need_id: a.manualId, order_id: a.order.id, order_number: a.order.order_number || '—',
      order_title: a.order.order_items?.[0]?.name || a.order.order_name || '', stage: a.order.stage || '',
      item_id: a.item.id, item: a.item.name, unit: a.item.unit,
      need: a.need, issued: got, left, source: Array.from(new Set(a.source)).join(', '), note: a.note,
    })
  }
  rows.sort((x, y) => (y.left > 0 ? 1 : 0) - (x.left > 0 ? 1 : 0) || x.order_number.localeCompare(y.order_number, undefined, { numeric: true }))
  return { rows, reserved }
}
