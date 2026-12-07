import type { LucideIcon } from 'lucide-react'
import { Factory, Megaphone, PhoneCall, UserCog, Warehouse, Wallet } from 'lucide-react'

/** Bo'lim ikonkalari — bosh ekran kartochkasi va kirish o'tishi uchun bir xil */
export const MODULE_ICONS: Record<string, LucideIcon> = {
  mes: Factory, crm: PhoneCall, pos: Wallet, wms: Warehouse, hr: UserCog, marketing: Megaphone,
}
