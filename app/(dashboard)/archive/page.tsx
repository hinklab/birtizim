import { redirect } from 'next/navigation'

// Eski manzil (xatcho'plar uchun): arxiv endi Kanban ichidagi tab. Server yo'naltiradi — og'ir komponent yuklanmaydi.
export default function ArchivePage() {
  redirect('/dashboard?tab=archive')
}
