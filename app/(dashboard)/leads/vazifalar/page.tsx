import { Suspense } from 'react'
import { TasksBoard } from '@/components/crm/TasksBoard'

export const dynamic = 'force-dynamic'

// CRM vazifalari: muddatli işlar röyxati (lidga boğlangan yoki mustaqil)
export default function TasksPage() {
  return (
    <Suspense fallback={null}>
      <TasksBoard />
    </Suspense>
  )
}
