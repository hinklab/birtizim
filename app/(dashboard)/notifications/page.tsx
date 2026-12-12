'use client'

import { useState, useEffect, useCallback } from 'react'
import {
  Bell, Check, Loader2, ShoppingCart, RefreshCw,
  CheckCircle2, Clock, CreditCard, User, ArrowRight
} from 'lucide-react'
import { m } from 'motion/react'
import { createClient } from '@/lib/supabase/client'
import { MotionProvider } from '@/components/motion/MotionProvider'
import { listItem, listParent } from '@/lib/motion/variants'

interface Notification {
  id: string
  type: string
  title: string
  message: string
  link?: string | null
  is_read: boolean
  created_at: string
}

const TYPE_LABEL: Record<string, string> = {
  new_order: 'Yangi buyurtma',
  status_changed: 'Holat özgardi',
  approval_needed: 'Tasdiqlaş kerak',
  deadline_soon: 'Muddati yaqin',
  payment_due: 'Tölov kutilmoqda',
  new_client: 'Yangi mijoz',
}

function renderNotificationIcon(type: string, className = 'w-4 h-4') {
  const cls = `${className} text-slate-400`
  switch (type) {
    case 'new_order':
      return <ShoppingCart className={cls} />
    case 'status_changed':
      return <RefreshCw className={cls} />
    case 'approval_needed':
      return <CheckCircle2 className={cls} />
    case 'deadline_soon':
      return <Clock className={cls} />
    case 'payment_due':
      return <CreditCard className={cls} />
    case 'new_client':
      return <User className={cls} />
    default:
      return <Bell className={cls} />
  }
}

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime()
  const mins = Math.floor(diff / 60000)
  const hours = Math.floor(mins / 60)
  const days = Math.floor(hours / 24)
  if (days >= 1) return `${days} kun oldin`
  if (hours >= 1) return `${hours} soat oldin`
  if (mins >= 1) return `${mins} daqiqa oldin`
  return 'Hozirgina'
}

type FilterType = 'all' | 'unread' | 'new_order' | 'status_changed' | 'approval_needed' | 'deadline_soon' | 'payment_due' | 'new_client'

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<FilterType>('all')
  const [employeeId, setEmployeeId] = useState<string | null>(null)
  const supabase = createClient()

  const fetchAll = useCallback(async (empId: string) => {
    setLoading(true)
    const { data } = await supabase
      .from('notifications')
      .select('id, type, title, message, link, is_read, created_at')
      .eq('employee_id', empId)
      .order('created_at', { ascending: false })
    setNotifications(data || [])
    setLoading(false)
  }, [supabase])

  useEffect(() => {
    async function init() {
      const { data: { user } } = await supabase.auth.getUser()
      // Foydalanuvchi yoki xodim topilmasa ham spinner to'xtaydi (oldin cheksiz aylanardi)
      if (!user) { setLoading(false); return }
      const { data: emp } = await supabase
        .from('employees')
        .select('id')
        .eq('auth_user_id', user.id)
        .single()
      if (!emp) { setLoading(false); return }
      setEmployeeId(emp.id)
      fetchAll(emp.id)
    }
    init()
  }, [supabase, fetchAll])

  async function markRead(id: string) {
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, is_read: true } : n))
    await supabase.from('notifications').update({ is_read: true }).eq('id', id)
  }

  async function markAllRead() {
    if (!employeeId) return
    setNotifications(prev => prev.map(n => ({ ...n, is_read: true })))
    await supabase.from('notifications').update({ is_read: true }).eq('employee_id', employeeId)
  }

  const filtered = notifications.filter(n => {
    if (filter === 'unread') return !n.is_read
    if (filter === 'all') return true
    return n.type === filter
  })

  const unreadCount = notifications.filter(n => !n.is_read).length

  const FILTERS: { key: FilterType; label: string }[] = [
    { key: 'all', label: 'Barçasi' },
    { key: 'unread', label: `Öqilmagan (${unreadCount})` },
    { key: 'new_order', label: 'Yangi buyurtma' },
    { key: 'status_changed', label: 'Holat' },
    { key: 'approval_needed', label: 'Tasdiqlaş' },
    { key: 'deadline_soon', label: 'Muddati' },
    { key: 'payment_due', label: "Tölov" },
  ]

  return (
    <MotionProvider>
      <div className="px-4 sm:px-8 py-8 max-w-5xl mx-auto">
        {/* Sarlavha */}
        <header className="flex items-end justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3.5">
            <span className="max-lg:hidden w-11 h-11 rounded-xl bg-slate-900 text-white flex items-center justify-center" aria-hidden="true">
              <Bell className="w-5 h-5" />
            </span>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Bildirişnomalar</h1>
              <p className="mt-0.5 text-sm text-slate-500">
                {notifications.length} ta jami{unreadCount > 0 ? `, ${unreadCount} ta öqilmagan` : ''}
              </p>
            </div>
          </div>
          {unreadCount > 0 && (
            <button
              onClick={markAllRead}
              className="h-10 px-4 rounded-lg ring-1 ring-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5 transition-colors focus-visible:ring-2 focus-visible:ring-blue-300 outline-none"
            >
              <Check className="w-4 h-4" /> Barçasini öqildi deb belgilaş
            </button>
          )}
        </header>

        {/* Filtr tablari */}
        <div className="mt-6 border-b border-slate-200 overflow-x-auto">
          <div className="flex items-center gap-5 min-w-max" role="tablist" aria-label="Bildirişnoma turi" data-hotkey-tabs="">
            {FILTERS.map(f => {
              const active = filter === f.key
              return (
                <button
                  key={f.key}
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(f.key)}
                  className={`relative h-10 text-sm whitespace-nowrap transition-colors outline-none focus-visible:text-slate-900 ${
                    active ? 'text-slate-900 font-medium' : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {f.label}
                  {active && (
                    <m.span
                      layoutId="notif-tab-underline"
                      className="absolute inset-x-0 -bottom-px h-0.5 bg-slate-900"
                    />
                  )}
                </button>
              )
            })}
          </div>
        </div>

        {/* Röyxat */}
        <div className="mt-6 rounded-xl border border-slate-200 bg-white overflow-hidden">
          {loading ? (
            <div className="flex justify-center p-12">
              <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="px-6 py-14 flex flex-col items-center text-center">
              <Bell className="w-9 h-9 text-slate-300" aria-hidden="true" />
              <p className="mt-3 font-medium text-slate-900">Bildirişnomalar yöq</p>
              <p className="mt-1 text-sm text-slate-500">
                {filter === 'all' ? 'Yangi xabarlar şu yerda paydo böladi.' : 'Bu filtr böyiça heç narsa topilmadi.'}
              </p>
              {filter !== 'all' && (
                <button
                  onClick={() => setFilter('all')}
                  className="mt-5 h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium inline-flex items-center gap-1.5 transition-colors focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:ring-offset-2 outline-none"
                >
                  Barçasini körsatiş
                </button>
              )}
            </div>
          ) : (
            <m.ul className="divide-y divide-slate-100" variants={listParent} initial="hidden" animate="show">
              {filtered.map(n => (
                <m.li
                  key={n.id}
                  variants={listItem}
                  onClick={() => !n.is_read && markRead(n.id)}
                  className="flex gap-3.5 px-5 py-4 transition-colors cursor-pointer hover:bg-slate-50"
                >
                  <div className="shrink-0 mt-0.5 w-8 h-8 rounded-lg bg-slate-50 flex items-center justify-center">
                    {renderNotificationIcon(n.type)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start gap-3 justify-between">
                      <div className="min-w-0">
                        <p className={`text-sm leading-snug ${!n.is_read ? 'font-semibold text-slate-900' : 'text-slate-700'}`}>
                          {n.title}
                        </p>
                        <p className="text-sm text-slate-500 mt-0.5">{n.message}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs text-slate-400 whitespace-nowrap">{timeAgo(n.created_at)}</span>
                        {!n.is_read && (
                          <span className="w-2 h-2 rounded-full bg-slate-900" aria-label="Öqilmagan" />
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 mt-1.5">
                      <span className="text-xs text-slate-500">
                        {TYPE_LABEL[n.type] || n.type}
                      </span>
                      {n.link && (
                        <a
                          href={n.link}
                          className="text-xs text-blue-600 hover:underline inline-flex items-center gap-1"
                          onClick={e => e.stopPropagation()}
                        >
                          <span>Köriş</span>
                          <ArrowRight className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                </m.li>
              ))}
            </m.ul>
          )}
        </div>
      </div>
    </MotionProvider>
  )
}
