import 'server-only'
import { serviceClient } from '@/lib/storage/access'
import { fmtQty } from '@/lib/wms/shared'

// Ombor 4-bosqich: «kam qoldi» bildirishnomasi. Material eng kam qoldiqdan pastga TUSHGAN paytda (yoki minusga o'tganda)
// admin va menejerlarga bir marta yuboriladi — har chiqimda qayta-qayta emas (faqat chegaradan o'tish payti).
// Xato bo'lsa asosiy amal to'xtamaydi.

export type StockChange = { id: string; name: string; unit: string; min_qty: number; before: number; after: number }

export async function notifyLowStock(changes: StockChange[], actorEmployeeId?: string | null): Promise<void> {
  try {
    const hit = changes.flatMap((c) => {
      if (c.before >= 0 && c.after < 0) return [{ c, text: `${c.name}: qoldiq minusda (${fmtQty(c.after)} ${c.unit}) — sanab tuzatiş kerak`, urgent: true }]
      if (c.min_qty > 0 && c.before > c.min_qty && c.after <= c.min_qty) {
        return [{ c, text: `${c.name}: ${fmtQty(c.after)} ${c.unit} qoldi (eng kam ${fmtQty(c.min_qty)})`, urgent: c.after <= 0 }]
      }
      return []
    })
    if (!hit.length) return
    const db = serviceClient()
    const { data } = await db.from('employees').select('id').eq('is_active', true).in('role', ['admin', 'manager'])
    const ids = ((data || []) as { id: string }[]).map((e) => e.id).filter((id) => id !== actorEmployeeId)
    if (!ids.length) return
    const rows = hit.flatMap(({ c, text, urgent }) => ids.map((recipient_id) => ({
      recipient_id, kind: 'wms', track: `wms:${c.id}`, title: c.after < 0 ? 'Ombor: qoldiq minusda' : 'Ombor: material kam qoldi', body: text,
      urgency: urgent ? 'urgent' : 'normal',
    })))
    const { error } = await db.from('user_notifications').insert(rows)
    if (error && !/user_notifications|schema cache/.test(error.message)) console.error('wms low stock notify:', error.message)
  } catch (e: any) {
    console.error('wms low stock notify:', e?.message || e)
  }
}
