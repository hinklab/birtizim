import 'server-only'
import { serviceClient } from '@/lib/storage/access'
import type { WmsPurchase, WmsSupplier } from '@/lib/wms/shared'

// Ombor 2-bosqich: xaridlar va yetkazib beruvchilar ro'yxati. Qarz qoldig'i Moliya → «Qarzlarimiz»dan olinadi
// (our_debts − our_debt_payments) — ombor o'zi alohida qarz hisobini yuritmaydi.

const n = (v: unknown) => Number(v) || 0

/** debt_id → qolgan qarz */
async function debtsLeft(ids: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>()
  if (!ids.length) return out
  const db = serviceClient()
  const [debts, pays] = await Promise.all([
    db.from('our_debts').select('id, amount').in('id', ids),
    db.from('our_debt_payments').select('debt_id, amount').in('debt_id', ids),
  ])
  for (const d of (debts.data || []) as any[]) out.set(d.id, n(d.amount))
  for (const p of (pays.data || []) as any[]) if (out.has(p.debt_id)) out.set(p.debt_id, Math.max(0, n(out.get(p.debt_id)) - n(p.amount)))
  return out
}

export async function loadPurchases(limit = 300): Promise<{ purchases: WmsPurchase[] } | { error: string }> {
  const db = serviceClient()
  const { data, error } = await db.from('wms_purchases')
    .select('id, supplier_id, doc_id, happened_on, total, paid, method, note, debt_id, employee_name, cancelled_at, supplier:wms_suppliers(name)')
    .order('happened_on', { ascending: false }).order('created_at', { ascending: false }).limit(limit)
  if (error) return { error: error.message }
  const rows = (data || []) as any[]
  const docs = rows.map((r) => r.doc_id)
  const [moves, left] = await Promise.all([
    docs.length
      ? db.from('wms_moves').select('doc_id, qty, unit_price, item:wms_items(name, unit)').in('doc_id', docs).eq('kind', 'in').order('id')
      : Promise.resolve({ data: [] as any[], error: null }),
    debtsLeft(rows.map((r) => r.debt_id).filter(Boolean)),
  ])
  if (moves.error) return { error: moves.error.message }
  const byDoc = new Map<string, WmsPurchase['lines']>()
  for (const m of (moves.data || []) as any[]) {
    const list = byDoc.get(m.doc_id) || []
    list.push({ item: m.item?.name || '—', unit: m.item?.unit || '', qty: n(m.qty), unit_price: m.unit_price == null ? null : n(m.unit_price) })
    byDoc.set(m.doc_id, list)
  }
  return {
    purchases: rows.map((r) => ({
      id: r.id, supplier_id: r.supplier_id, supplier: r.supplier?.name || '—', happened_on: r.happened_on,
      total: n(r.total), paid: n(r.paid), method: r.method, note: r.note || '', employee_name: r.employee_name || '',
      cancelled: Boolean(r.cancelled_at),
      // Qarz yozuvi Moliyada o'chirilgan bo'lsa — qarz yo'q deb hisoblanadi
      debt: r.cancelled_at || !r.debt_id ? 0 : left.get(r.debt_id) ?? 0,
      lines: byDoc.get(r.doc_id) || [],
    })),
  }
}

export async function loadSuppliers(): Promise<{ suppliers: WmsSupplier[] } | { error: string }> {
  const db = serviceClient()
  const [sup, pur] = await Promise.all([
    db.from('wms_suppliers').select('id, name, phone, note, archived_at').order('name'),
    loadPurchases(2000),
  ])
  if (sup.error) return { error: sup.error.message }
  if ('error' in pur) return { error: pur.error }
  const agg = new Map<string, { purchases: number; total: number; debt: number; last_on: string | null }>()
  for (const p of pur.purchases) {
    if (p.cancelled) continue
    const a = agg.get(p.supplier_id) || { purchases: 0, total: 0, debt: 0, last_on: null }
    a.purchases++; a.total += p.total; a.debt += p.debt
    if (!a.last_on || p.happened_on > a.last_on) a.last_on = p.happened_on
    agg.set(p.supplier_id, a)
  }
  return {
    suppliers: ((sup.data || []) as any[]).map((s) => ({
      id: s.id, name: s.name, phone: s.phone || '', note: s.note || '', archived: Boolean(s.archived_at),
      ...(agg.get(s.id) || { purchases: 0, total: 0, debt: 0, last_on: null }),
    })),
  }
}

export function readSupplierBody(body: any): { value: { name: string; phone: string; note: string } } | { error: string } {
  const name = String(body?.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 120)
  if (name.length < 2) return { error: 'Yetkazib beruvçi nomini kiriting' }
  return { value: { name, phone: String(body?.phone ?? '').trim().slice(0, 40), note: String(body?.note ?? '').trim().slice(0, 500) } }
}
