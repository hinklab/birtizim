import 'server-only'
import { serviceClient } from '@/lib/storage/access'
import { leadEvent } from '@/lib/crm/leads'

// Buyurtma topshirilganda uning lidi shu zahoti "sotildi" bo'ladi (Tizim 4). Oldin buni faqat kimdir Lidlar sahifasini
// ochganda /api/leads bajarardi — ungacha Analitika va Voronkada sotuv ko'rinmasdi (u yerdagi tekshiruv zaxira bo'lib qoladi).

export async function closeLeadOfOrder(orderId: string, orderNumber: string | null): Promise<void> {
  const now = new Date().toISOString()
  const { data, error } = await serviceClient().from('leads')
    .update({ result: 'won', archived_at: now, updated_at: now })
    .eq('order_id', orderId).is('result', null).select('id, stage')
  if (error) { console.error('closeLeadOfOrder:', error.message); return }
  await Promise.all(((data || []) as { id: string; stage: string }[]).map((l) =>
    leadEvent({ leadId: l.id, type: 'won', fromStage: l.stage, note: `Buyurtma ${orderNumber || ''} topşirildi`.replace('  ', ' ') })))
}

/** Topshirish qaytarilsa ("Qaytarish" yoki arxivdan taxtaga) — lid yana "Jarayon"da. Qo'lda yopilgan lidga tegilmaydi */
export async function reopenLeadOfOrder(orderId: string, orderNumber: string | null): Promise<void> {
  const now = new Date().toISOString()
  const { data, error } = await serviceClient().from('leads')
    .update({ result: null, archived_at: null, updated_at: now })
    .eq('order_id', orderId).eq('result', 'won').eq('stage', 'in_progress').select('id')
  if (error) { console.error('reopenLeadOfOrder:', error.message); return }
  await Promise.all(((data || []) as { id: string }[]).map((l) =>
    leadEvent({ leadId: l.id, type: 'note', note: `Buyurtma ${orderNumber || ''} topşirişdan qaytarildi`.replace('  ', ' ') })))
}
