'use client'

import { alertDialog, confirmDialog } from '@/components/ui/app-dialog'
import { selectAll } from '@/lib/supabase/fetchAll'
import { OrdersTabSwitcher } from '@/components/layout/tab-switcher'
import { useState, useEffect, useRef, useMemo, useDeferredValue } from 'react'
import { Search, Eye, ChevronDown, ChevronRight, Trash2, BookOpen, Archive, Undo2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { formatCurrency, formatDate } from '@/lib/utils/format'
import { cn } from '@/lib/utils'
import { formatOrderLabel, formatClientLabel } from '@/lib/orders/displayNumber'
import { deleteOrderAction } from '@/app/actions/orders'
import { ArchiveOrderDetailModal, type ArchiveOrder } from '@/components/archive/ArchiveOrderDetailModal'
import { OrderBooksModal } from '@/components/orders/OrderBooksModal'
import { Order } from '@/lib/types'
import { useDashboardUser } from '@/components/layout/dashboard-shell'
import { LoadError } from '@/components/ui/load-error'

const UZ_MONTHS = [
  'Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun',
  'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'
]

function monthLabel(dateStr: string) {
  const d = new Date(dateStr)
  return `${UZ_MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

function OrderRow({
  order,
  onDelete,
  onRestore,
  onViewBooks,
  onViewDetails
}: {
  order: ArchiveOrder
  onDelete?: (order: ArchiveOrder) => void
  /** Taxtaga qaytariş — admin va menejer */
  onRestore?: (order: ArchiveOrder) => void
  onViewBooks?: (order: ArchiveOrder) => void
  onViewDetails?: (order: ArchiveOrder) => void
}) {
  const orderDisplay = formatOrderLabel(order)
  const clientName = formatClientLabel(order.client)
  const isCancelled = order.status === 'cancelled'

  return (
    <div className="flex items-center gap-4 px-5 py-3 hover:bg-slate-50 transition-colors border-b border-slate-100 last:border-b-0">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-semibold text-sm text-slate-900">
            {orderDisplay.date && (
              <span className="text-slate-400 font-normal mr-1 text-xs">
                {orderDisplay.date} ·
              </span>
            )}
            <span>{orderDisplay.label}</span>
          </span>
          {order.order_items && order.order_items.length > 1 ? (
            <button
              type="button"
              onClick={() => onViewBooks?.(order)}
              className="inline-flex items-center gap-1.5 ml-1 h-6 px-2 rounded-md text-xs font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100 transition-colors cursor-pointer group"
              title="Kitoblar röyxatini köriş"
            >
              <BookOpen className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              <span>{order.order_items.length} xil</span>
              <span className="text-slate-400 tabular-nums">
                {order.quantity ? `${order.quantity} ta` : `${order.order_items.reduce((s, it) => s + (it.quantity || 1), 0)} ta`}
              </span>
              <ChevronDown className="w-3 h-3 text-slate-400 group-hover:translate-y-0.5 transition-transform" aria-hidden="true" />
            </button>
          ) : order.order_name ? (
            <span className="text-sm text-slate-700">— {order.order_name}</span>
          ) : null}
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
            <span className={cn('w-2 h-2 rounded-full', isCancelled ? 'bg-rose-500' : 'bg-emerald-500')} aria-hidden="true" />
            {isCancelled ? 'Bekor qilingan' : 'Yetkazildi'}
          </span>
        </div>
        <div className="flex items-center gap-2 mt-0.5">
          <span className="text-xs text-slate-700 font-medium">{clientName}</span>
          {order.description && (
            <span className="text-xs text-slate-400 truncate" title={order.description}>
              • {order.description}
            </span>
          )}
        </div>
      </div>
      <div className="text-sm font-medium text-slate-900 shrink-0 w-28 text-right tabular-nums">
        {formatCurrency(order.total_amount || 0)}
      </div>
      <div className="text-sm text-slate-500 shrink-0 w-28 text-right tabular-nums">
        {formatDate(order.updated_at)}
      </div>
      <div className="flex items-center justify-end gap-1 shrink-0 w-36">
        <button
          type="button"
          onClick={() => onViewDetails?.(order)}
          className="inline-flex items-center gap-1 h-8 px-2.5 text-slate-700 hover:bg-slate-100 rounded-lg text-xs font-medium transition-colors cursor-pointer"
          title="Buyurtma tafsilotlari va fayllarini köriş"
        >
          <Eye className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" /> Köriş
        </button>
        {onRestore && (
          <button
            type="button"
            onClick={() => onRestore(order)}
            title={isCancelled ? 'Bekor qiliniş oldidagi bosqiçiga qaytariş' : "«Tayyor» ustuniga qaytariş"}
            aria-label="Taxtaga qaytariş"
            className="p-1.5 hover:bg-blue-50 text-slate-400 hover:text-blue-600 rounded-lg transition-colors cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
        )}
        {/* Öçiriş — faqat admin (onDelete faqat adminga beriladi); bekor qilingan ham, yetkazilgan ham */}
        {onDelete && (
          <button
            type="button"
            onClick={() => onDelete(order)}
            title="Buyurtmani butunlay öçiriş"
            aria-label="Buyurtmani öçiriş"
            className="p-1.5 hover:bg-rose-50 text-slate-400 hover:text-rose-600 rounded-lg transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  )
}

export interface ArchiveViewProps {
  search?: string
  statusFilter?: 'archived' | 'cancelled' | 'all'
  onCountsChange?: (counts: { archived: number; cancelled: number; total: number }) => void
  onTabChange?: (tab: 'orders' | 'production' | 'archive') => void
  hideHeader?: boolean
  /** Arxiv tabi ko'rinib turibdimi (yashirin bo'lsa realtime o'zgarishda qayta yuklanmaydi) */
  active?: boolean
}

export function ArchiveView({
  search: propSearch,
  statusFilter: propStatusFilter,
  onCountsChange,
  onTabChange,
  hideHeader = true,
  active = true,
}: ArchiveViewProps) {
  const [orders, setOrders] = useState<ArchiveOrder[]>([])
  const [loading, setLoading] = useState(true)
  // Yuklash xatosi — "buyurtmalar yo'q" o'rniga aniq xabar (HOLAT.md I2)
  const [loadErr, setLoadErr] = useState(false)
  const [internalSearch, setInternalSearch] = useState('')
  const [internalStatusFilter, setInternalStatusFilter] = useState<'archived' | 'cancelled' | 'all'>('archived')
  const [collapsedMonths, setCollapsedMonths] = useState<Record<string, boolean>>({})
  const [selectedBooksOrder, setSelectedBooksOrder] = useState<Order | null>(null)
  const [selectedDetailOrder, setSelectedDetailOrder] = useState<ArchiveOrder | null>(null)
  const supabase = createClient()

  const search = propSearch !== undefined ? propSearch : internalSearch
  const statusFilter = propStatusFilter !== undefined ? propStatusFilter : internalStatusFilter

  // Birinchi yuklashda spinner; keyingi yangilanishlar — jimgina (ro'yxat miltillamaydi)
  const firstLoadRef = useRef(true)
  async function load() {
    if (firstLoadRef.current) setLoading(true)
    const { data, error } = await selectAll<any>((a, b) => supabase
      .from('orders')
      .select('*, client:clients(*), manager:employees!orders_manager_id_fkey(*), designer:employees!orders_designer_id_fkey(*), order_items(*)')
      .in('status', ['archived', 'cancelled'])
      .order('updated_at', { ascending: false }).order('id').range(a, b))
    if (!error) setOrders(data || [])
    setLoadErr(Boolean(error))
    firstLoadRef.current = false
    setLoading(false)
  }

  // Arxiv tabi yashirin turganda (Kanban ochiq) qayta yuklanmaydi — faqat "eskirdi" deb belgilanadi
  // va tab ochilganda bir marta yangilanadi. Oldin Kanbandagi HAR o'zgarishda butun arxiv qayta yuklanardi.
  const activeRef = useRef(active)
  const staleRef = useRef(false)
  const reloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const idsRef = useRef<Set<string>>(new Set())
  useEffect(() => { idsRef.current = new Set(orders.map(o => o.id)) }, [orders])

  useEffect(() => {
    activeRef.current = active
    if (active && staleRef.current) { staleRef.current = false; load() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active])

  useEffect(() => {
    load()

    const channel = supabase
      .channel('archive-realtime-changes')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        (payload: any) => {
          // Faqat arxivga tegishli o'zgarish: arxivga/bekorga o'tgan yoki ro'yxatdagi buyurtma o'zgargan
          const rec = payload.new || {}
          const id = rec.id || payload.old?.id
          const relevant = rec.status === 'archived' || rec.status === 'cancelled' || (id && idsRef.current.has(id))
          if (!relevant) return
          if (!activeRef.current) { staleRef.current = true; return }
          if (reloadTimer.current) clearTimeout(reloadTimer.current)
          reloadTimer.current = setTimeout(load, 800)
        }
      )
      .subscribe()

    return () => {
      if (reloadTimer.current) clearTimeout(reloadTimer.current)
      supabase.removeChannel(channel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Sonlar faqat o'zgarganda yuboriladi (aks holda har yuklash Kanban sahifasini qayta chizardi)
  const lastCountsRef = useRef('')
  useEffect(() => {
    if (onCountsChange) {
      const archived = orders.filter(o => o.status === 'archived').length
      const cancelled = orders.filter(o => o.status === 'cancelled').length
      const key = `${archived}/${cancelled}/${orders.length}`
      if (key === lastCountsRef.current) return
      lastCountsRef.current = key
      onCountsChange({ archived, cancelled, total: orders.length })
    }
  }, [orders, onCountsChange])

  // Öçiriş — faqat admin. Tasdiqdan keyin qator DARHOL yöqoladi (server javobini kutmaydi);
  // server rad etsa — qator joyiga qaytadi va xato körsatiladi
  const viewerRole = (useDashboardUser()?.role || '').toLowerCase()
  const isAdmin = viewerRole === 'admin'
  const canRestore = viewerRole === 'admin' || viewerRole === 'manager'

  // Taxtaga qaytariş: yetkazilgan → Tayyor; bekor qilingan → bekor qilinişdan oldingi bosqiç (server aniqlaydi).
  // Xato arxivlangan buyurtmalar uçun (masalan 2026-11-25 dagi ORD-041)
  async function handleRestoreOrder(order: ArchiveOrder) {
    const label = order.telegram_card_no || order.order_number
    const cancelled = order.status === 'cancelled'
    const confirmed = await confirmDialog({
      title: `"${label}" taxtaga qaytarilsinmi?`,
      message: cancelled
        ? "Buyurtma bekor qilinişdan oldingi bosqiçiga qaytadi. Brak tufayli bekor qilingan bölsa, qaytarib olingan ballar tiklanmaydi."
        : "Buyurtma «Tayyor» ustuniga qaytadi. Bosmaga qaytariş kerak bölsa, keyin kartani taxtada köçiring.",
      tone: 'question',
      confirmLabel: 'Ha, qaytariş',
      cancelLabel: "Yöq",
    })
    if (!confirmed) return
    const snapshot = orders
    setOrders(prev => prev.filter(o => o.id !== order.id))
    try {
      const r = await fetch('/api/orders/advance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: order.id, restore: true }),
      })
      const res = await r.json().catch(() => ({}))
      if (!res.success) throw new Error(res.error || 'Qaytarib bölmadi')
    } catch (e: any) {
      setOrders(snapshot)
      void alertDialog({ title: 'Taxtaga qaytarib bölmadi', message: e?.message, tone: 'error' })
    }
  }

  async function handleDeleteOrder(order: ArchiveOrder) {
    const label = order.telegram_card_no || order.order_number
    const confirmed = await confirmDialog({
      title: `"${label}" butunlay öçirilsinmi?`,
      message: "Buyurtma va uning fayllari öçiriladi. Bu amalni ortga qaytarib bölmaydi.",
      tone: 'danger',
      confirmLabel: 'Butunlay öçiriş',
      cancelLabel: 'Bekor qiliş',
    })
    if (!confirmed) return

    const snapshot = orders
    setOrders(prev => prev.filter(o => o.id !== order.id))
    const res = await deleteOrderAction(order.id).catch((e: any) => ({ success: false as const, error: e?.message }))
    if (!res.success) {
      setOrders(snapshot)
      void alertDialog({ title: 'Öçirib bölmadi', message: res.error, tone: 'error' })
    }
  }

  const archivedCount = orders.filter(o => o.status === 'archived').length
  const cancelledCount = orders.filter(o => o.status === 'cancelled').length

  // Qidiruv kechiktiriladi va natija eslab qolinadi (HOLAT.md T9): har harfda butun arxiv qayta filtrlanib, guruhlanmaydi —
  // arxiv har kuni o'sadi
  const deferredSearch = useDeferredValue(search)
  const filtered = useMemo(() => orders.filter(o => {
    if (statusFilter === 'archived' && o.status !== 'archived') return false
    if (statusFilter === 'cancelled' && o.status !== 'cancelled') return false

    if (!deferredSearch) return true
    const s = deferredSearch.toLowerCase().replace(/^#/, '')
    return o.order_number.toLowerCase().includes(s) ||
      (o.telegram_card_no || '').toLowerCase().includes(s) ||
      (o.order_name || '').toLowerCase().includes(s) ||
      (o.order_items || []).some((i: { name?: string | null }) => (i.name || '').toLowerCase().includes(s)) ||
      (o.hashtags || []).some(t => t.toLowerCase().includes(s)) ||
      (o.description || '').toLowerCase().includes(s) ||
      (o.client?.client_code || '').toLowerCase().includes(s) ||
      (o.client?.company_name || '').toLowerCase().includes(s) ||
      `${o.client?.first_name || ''} ${o.client?.last_name || ''}`.toLowerCase().includes(s)
  }), [orders, statusFilter, deferredSearch])

  const grouped = useMemo(() => filtered.reduce<Record<string, ArchiveOrder[]>>((acc, order) => {
    const key = monthLabel(order.updated_at)
    if (!acc[key]) acc[key] = []
    acc[key].push(order)
    return acc
  }, {}), [filtered])

  const monthKeys = Object.keys(grouped)

  function toggleMonth(key: string) {
    setCollapsedMonths(prev => ({ ...prev, [key]: !prev[key] }))
  }

  return (
    <div className="space-y-4">
      {!hideHeader && (
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 min-h-[calc(40*var(--px))]">
          <OrdersTabSwitcher activeTab="archive" onTabChange={onTabChange} />

          <div className="flex items-center gap-2 flex-wrap">
            {/* Status filter toggle chips */}
            <div className="flex items-center bg-gray-100 p-1 rounded-xl border border-gray-200/70 shadow-xs h-[calc(38*var(--px))]">
              <button
                type="button"
                onClick={() => setInternalStatusFilter('archived')}
                className={cn(
                  "px-3 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer h-full flex items-center",
                  statusFilter === 'archived'
                    ? "bg-white text-emerald-700 shadow-xs"
                    : "text-gray-600 hover:text-gray-900"
                )}
              >
                Yakunlangan ({archivedCount})
              </button>
              <button
                type="button"
                onClick={() => setInternalStatusFilter('cancelled')}
                className={cn(
                  "px-3 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer h-full flex items-center",
                  statusFilter === 'cancelled'
                    ? "bg-white text-red-700 shadow-xs"
                    : "text-gray-600 hover:text-gray-900"
                )}
              >
                Bekor qilingan ({cancelledCount})
              </button>
              <button
                type="button"
                onClick={() => setInternalStatusFilter('all')}
                className={cn(
                  "px-3 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer h-full flex items-center",
                  statusFilter === 'all'
                    ? "bg-white text-blue-700 shadow-xs"
                    : "text-gray-600 hover:text-gray-900"
                )}
              >
                Barçasi ({orders.length})
              </button>
            </div>

            {/* Search box */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                placeholder="Qidiriş: 8-BUYURTMA, #Asilbek0043, #A..."
                value={search}
                onChange={(e) => setInternalSearch(e.target.value)}
                className="pl-9 pr-4 py-2 border border-gray-300 rounded-lg text-sm w-64 lg:w-72 focus:ring-2 focus:ring-blue-500 focus:outline-hidden h-[calc(38*var(--px))]"
              />
            </div>
          </div>
        </div>
      )}

      {loadErr && <LoadError className="mb-3" message="Arxiv yuklanmadi" stale={orders.length > 0} onRetry={() => { firstLoadRef.current = orders.length === 0; void load() }} />}
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-16 bg-slate-100 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 && loadErr ? null : filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <Archive className="w-9 h-9 text-slate-300 mx-auto" aria-hidden="true" />
          <p className="mt-3 font-medium text-slate-900">
            {search ? 'Natija topilmadi' : 'Bu bölimda hozirça buyurtmalar yöq'}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {search ? 'Boşqa raqam yoki #hashtag bilan qidirib köring' : 'Yakunlangan va bekor qilingan buyurtmalar şu yerda turadi'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {monthKeys.map(key => {
            const isCollapsed = !!collapsedMonths[key]
            const monthOrders = grouped[key]
            return (
              <div key={key} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <button
                  onClick={() => toggleMonth(key)}
                  aria-expanded={!isCollapsed}
                  className="w-full flex items-center justify-between px-5 py-3.5 bg-slate-50/80 hover:bg-slate-100/80 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <ChevronRight className={cn('w-4 h-4 text-slate-400 transition-transform duration-200', !isCollapsed && 'rotate-90')} aria-hidden="true" />
                    <span className="text-base font-semibold text-slate-900">{key}</span>
                  </div>
                  <span className="text-sm text-slate-500 tabular-nums">
                    {monthOrders.length} ta
                  </span>
                </button>
                {!isCollapsed && (
                  <div>
                    <div className="flex items-center gap-4 px-5 h-10 bg-slate-50/80 text-xs font-medium text-slate-500 border-y border-slate-200">
                      <div className="flex-1">Buyurtma</div>
                      <div className="shrink-0 w-28 text-right">Summa</div>
                      <div className="shrink-0 w-28 text-right">Sana</div>
                      <div className="shrink-0 w-36 text-right">Amallar</div>
                    </div>
                    {monthOrders.map(order => (
                      <OrderRow
                        key={order.id}
                        order={order}
                        onDelete={isAdmin ? handleDeleteOrder : undefined}
                        onRestore={canRestore ? handleRestoreOrder : undefined}
                        onViewBooks={(o) => setSelectedBooksOrder(o as any)}
                        onViewDetails={(o) => setSelectedDetailOrder(o)}
                      />
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      <OrderBooksModal
        isOpen={!!selectedBooksOrder}
        onClose={() => setSelectedBooksOrder(null)}
        order={selectedBooksOrder}
      />

      <ArchiveOrderDetailModal
        order={selectedDetailOrder}
        isOpen={!!selectedDetailOrder}
        onClose={() => setSelectedDetailOrder(null)}
      />
    </div>
  )
}
