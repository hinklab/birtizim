import { redirect } from 'next/navigation'
import { getFileActor } from '@/lib/storage/access'
import { OnlineReport } from '@/components/presence/OnlineReport'

export const dynamic = 'force-dynamic'

// HR → Onlayn vaqt: hozircha faqat admin (Asoschi ham admin). Call center rahbari va boshqalarga — egasi ruxsatidan keyin
export default async function Page() {
  const actor = await getFileActor()
  if ((actor?.role || '').toLowerCase() !== 'admin') redirect('/')
  return <OnlineReport />
}
