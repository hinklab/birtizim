import 'server-only'
import { UUID_RE, serviceClient } from '@/lib/storage/access'
import type { ActivityAction } from '@/lib/activity/log'

// Takroriy yuborish (Tizim 4): har yaratish amali Tarixga requestId bilan yoziladi. Xuddi shu raqam yana kelsa —
// amal allaqachon bajarilgan, ikkinchi marta yozilmaydi. Raqamni brauzer beradi (lib/utils/requestId.ts).

const WINDOW_MS = 6 * 3600_000

export const cleanRequestId = (v: unknown): string | null => (typeof v === 'string' && UUID_RE.test(v) ? v : null)

/** Shu raqam bilan yozilgan Tarix qatorlari (so'nggi 6 soat). Raqam yo'q yoki topilmasa — bo'sh */
export async function doneByRequest(requestId: string | null, action: ActivityAction): Promise<{ order_id: string | null }[]> {
  if (!requestId) return []
  const { data, error } = await serviceClient().from('activity_log').select('order_id')
    .eq('action', action).gte('created_at', new Date(Date.now() - WINDOW_MS).toISOString())
    .eq('details->>requestId', requestId)
  // Tekshirib bo'lmasa amal to'xtamaydi — avvalgidek ishlaydi
  if (error) { console.error('requestOnce:', error.message); return [] }
  return (data || []) as { order_id: string | null }[]
}
