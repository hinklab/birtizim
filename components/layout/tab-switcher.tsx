'use client'

import Link from 'next/link'
import { m } from 'motion/react'
import { useDashboardUser } from '@/components/layout/dashboard-shell'
import { MotionProvider } from '@/components/motion/MotionProvider'
import { usePathname } from 'next/navigation'
import { ClipboardList, Archive, Map } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface TabItem {
  id: string
  label: string
  href: string
  icon: any
  roles: string[]
}

export interface GenericTabSwitcherProps {
  tabs: TabItem[]
  activeTab?: string
  onTabChange?: (tabId: string) => void
  className?: string
}

export function TabSwitcher({ tabs, activeTab, onTabChange, className }: GenericTabSwitcherProps) {
  const pathname = usePathname()
  // Rol — layout aniqlagani (eskirgan localStorage emas)
  const role = (useDashboardUser()?.role || '').toLowerCase()
  const visibleTabs = tabs.filter(t => t.roles.includes('*') || t.roles.includes(role))

  // Minimal tablar (Xodimlar / Mijozlar uslubida): tagi chizilgan, chiziq tablar orasida sirpanib o'tadi
  const tabClass = (isActive: boolean) => cn(
    'relative h-10 inline-flex items-center gap-2 text-sm whitespace-nowrap transition-colors select-none outline-none focus-visible:text-slate-900',
    isActive ? 'text-slate-900 font-medium' : 'text-slate-500 hover:text-slate-800'
  )
  const underline = <m.span layoutId="orders-tab-underline" className="absolute inset-x-0 -bottom-px h-0.5 bg-slate-900 rounded-full" />

  return (
    <MotionProvider>
    <div role={onTabChange ? 'tablist' : undefined} data-hotkey-tabs="" className={cn('tab-strip flex items-center gap-x-6 -mb-px', className)}>
      {visibleTabs.map(t => {
        const Icon = t.icon
        const isActive = activeTab
          ? activeTab === t.id
          : pathname === t.href || pathname?.startsWith(t.href + '/')

        if (onTabChange) {
          return (
            <button key={t.id} type="button" role="tab" aria-selected={isActive} onClick={() => onTabChange(t.id)}
              className={cn(tabClass(isActive), 'cursor-pointer')}>
              <Icon className="w-4 h-4" aria-hidden="true" />
              <span>{t.label}</span>
              {isActive && underline}
            </button>
          )
        }

        return (
          <Link key={t.id} href={t.href} prefetch={true} aria-current={isActive ? 'page' : undefined} className={tabClass(isActive)}>
            <Icon className="w-4 h-4" aria-hidden="true" />
            <span>{t.label}</span>
            {isActive && underline}
          </Link>
        )
      })}
    </div>
    </MotionProvider>
  )
}

export function OrdersTabSwitcher({
  activeTab,
  onTabChange,
  className
}: {
  activeTab?: 'orders' | 'production' | 'archive'
  onTabChange?: (tab: 'orders' | 'production' | 'archive') => void
  className?: string
}) {
  const tabs: TabItem[] = [
    // Buyurtmalar (Kanban) — hamma xodim uchun; ustunlar rolga qarab (orders/page.tsx → ROLE_COLUMNS).
    // Arxiv — pechatnik va ishchiga kerak emas
    { id: 'orders', label: 'Buyurtmalar', href: '/dashboard', icon: ClipboardList, roles: ['*'] },
    // Mapping vaqtincha Sozlamalar → "Mapping" tabida (/settings?tab=mapping). Qaytarish uchun shu qatorni tiklang.
    // { id: 'production', label: 'Mapping', href: '/dashboard?tab=mapping', icon: Map, roles: ['admin', 'manager'] },
    { id: 'archive', label: 'Arxiv', href: '/dashboard?tab=archive', icon: Archive, roles: ['admin', 'manager', 'sales', 'designer'] },
  ]

  return <TabSwitcher tabs={tabs} activeTab={activeTab} onTabChange={onTabChange as any} className={className} />
}
