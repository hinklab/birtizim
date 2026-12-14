import { Suspense } from 'react'
import { LessonsClient } from '@/components/hr/LessonsClient'

export const dynamic = 'force-dynamic'

// HR → Darsliklar: hamma xodimga (har kim o'z lavozimiga biriktirilgan darsliklarni ko'radi), admin yuklaydi va boshqaradi.
// Ruxsat API'da tekshiriladi (lib/hr/lessons.ts)
export default function Page() {
  return (
    <Suspense>
      <LessonsClient />
    </Suspense>
  )
}
