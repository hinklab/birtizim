import { getFileActor, serviceClient } from '@/lib/storage/access'
import { selectAll } from '@/lib/supabase/fetchAll'
import { canUseLeads } from '@/lib/crm/leads'
import { clientsFinance } from '@/lib/finance/clientsSummary'
import { ClientsClient, type ClientsInitial } from './ClientsClient'
import type { Client } from '@/lib/types'

export const dynamic = 'force-dynamic'
// Bazaga so'rovlar keshlanmaydi: oldin bir ochilishda 2 ta, boshqasida 5 ta donalik mijoz ko'rinardi
export const fetchCache = 'force-no-store'
export const revalidate = 0

/**
 * Mijozlar bazasi (kirish huquqi — layout.tsx: admin, menejer, sotuvchi).
 * Mijozlar ro'yxati va moliyasi shu yerda, serverda PARALLEL tayyorlanadi: sahifa ochilgach brauzer bazaga alohida
 * so'rov yubormaydi (oldin bo'sh sahifa → brauzerdan bazaga va moliya API'siga — ikki ketma-ket aylanish edi).
 */
export default async function ClientsPage() {
  const db = serviceClient()
  let initial: ClientsInitial | undefined
  try {
    const [clientsRes, fin] = await Promise.all([
      selectAll<any>((a, b) => db.from('clients').select('*').order('id').range(a, b)),
      clientsFinance(db).catch(() => null),
    ])
    if (!clientsRes.error) {
      initial = {
        clients: (clientsRes.data || []) as Client[],
        fin: fin ? Object.fromEntries(Array.from(fin.map.entries())) : null,
        generatedAt: Date.now(),
      }
    }
  } catch {
    initial = undefined // brauzer o'zi so'raydi
  }
  // Mijoz oynasidagi yozişma — faqat CRM xodimlari (admin, menejer); sotuvchi oynani avvalgidek ko'radi
  const canChat = canUseLeads(await getFileActor().catch(() => null))
  return <ClientsClient initial={initial} canChat={canChat} />
}
