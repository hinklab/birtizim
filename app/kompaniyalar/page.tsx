import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { isPlatformAdmin } from '@/lib/company/companyServer'
import { systemClient } from '@/lib/storage/access'
import { CompaniesPanel, type CompanyItem } from '@/components/company/CompaniesPanel'

export const dynamic = 'force-dynamic'

// "Kompaniyalar" — faqat bosh admin (platforma egasi): tizimdagi kompaniyalar va yangi tizim yaratish
export default async function CompaniesPage() {
  const me = await getCurrentUser()
  if (!me) redirect('/login?e=noaccess')
  if (!(await isPlatformAdmin())) redirect('/')
  const db = systemClient()
  const [{ data: companies }, { data: emps }] = await Promise.all([
    db.from('companies').select('id, slug, name, status, created_at').order('created_at'),
    db.from('employees').select('company_id').eq('is_active', true),
  ])
  const count = new Map<string, number>()
  for (const e of (emps || []) as { company_id: string }[]) count.set(e.company_id, (count.get(e.company_id) || 0) + 1)
  const list: CompanyItem[] = ((companies || []) as Omit<CompanyItem, 'employees'>[]).map((c) => ({ ...c, employees: count.get(c.id) || 0 }))
  return <CompaniesPanel initial={list} />
}
