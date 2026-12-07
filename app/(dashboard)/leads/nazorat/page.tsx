import { ControlReport } from '@/components/crm/ControlReport'

export const dynamic = 'force-dynamic'

// CRM nazorati (docs/REJA-CRM-nazorat.md, 4-bosqiç): admin — menejerlar hisoboti va jarimalar; menejer — öz natijasi va jarimalari
export default function CrmControlPage() {
  return <ControlReport />
}
