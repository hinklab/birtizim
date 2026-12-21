'use client'

import { usePersistentState } from '@/lib/hooks/usePersistentState'
import { selectAll } from '@/lib/supabase/fetchAll'
import { requestIdFor } from '@/lib/utils/requestId'
import { DateInput } from '@/components/ui/date-input'
import { isStaleData } from '@/lib/perf/freshness'
import { useState, useEffect, useRef, useMemo } from 'react'
import { m } from 'motion/react'
import { Wallet, TrendingUp, TrendingDown, X, Loader2, Calendar as CalendarIcon, Coins, ChevronLeft, ChevronRight, Plus, Minus, HandCoins, Landmark, ShoppingBag, Pencil, Trash2, Lock, FileSpreadsheet, AlertCircle, CheckCircle2, Building, CreditCard, Banknote } from 'lucide-react'
import { MotionProvider } from '@/components/motion/MotionProvider'
import { LoadError } from '@/components/ui/load-error'
import { sectionParent, sectionItem } from '@/lib/motion/variants'
import { createClient } from '@/lib/supabase/client'
import { BillingCalendarView, MONTH_NAMES_UZ } from '@/components/finance/BillingCalendarView'
import { Modal } from '@/components/ui/modal'
import { cn } from '@/lib/utils'
import { IncomeAllocations, type Allocation } from '@/components/finance/IncomeAllocations'
import { DailySalesView, DebtsView, type MoneyOrder } from '@/components/finance/OrdersMoneyViews'
import { OurDebtsView } from '@/components/finance/OurDebtsView'
import { createOrderMoneyFilter } from '@/lib/realtime/orderMoneyFilter'
import { formatCurrency } from '@/lib/utils/format'
import { EXPENSE_CATEGORIES, categoryName, expenseCategoryLabel, guessExpenseCategory, type ExpenseCategoryKey } from '@/lib/finance/expenseCategories'
import { CashClosingPanel, MonthLockControl, useMonthLocks } from '@/components/finance/AccountantTools'
import { BalancePanel } from '@/components/finance/BalancePanel'
import { exportFinanceMonth } from '@/lib/finance/monthReport'
import { TransfersPanel, fetchTransfers } from '@/components/finance/TransfersPanel'


function formatDisplayDate(dateStr: string): string {
  if (!dateStr) return '—'
  const isoMatch = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (isoMatch) {
    return `${isoMatch[3]}.${isoMatch[2]}.${isoMatch[1]}`
  }
  return dateStr
}

function toInputDate(dateStr?: string): string {
  if (!dateStr) return new Date().toISOString().split('T')[0]
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr
  const match = dateStr.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/)
  if (match) {
    return `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`
  }
  return new Date().toISOString().split('T')[0]
}

interface FinanceItem {
  id: string
  type: 'income' | 'expense'
  category?: string
  payment_method?: 'card' | 'cash'
  amount: number
  description: string
  date: string
  created_at?: string
  /** Kirimga biriktirilgan mijoz (bo'lsa — to'lov uning buyurtmalariga taqsimlanadi) */
  client_id?: string | null
  /** Chiqim kategoriyasi (lib/finance/expenseCategories.ts); eski yozuvlarda bo'lmasligi mumkin */
  expense_category?: string | null
}

interface ClientOption {
  id: string
  client_code?: string
  first_name?: string
  last_name?: string
  company_name?: string
  notes?: string
}


// Dizayn tokenlari (docs/DESIGN_STYLE.md)
/** 2000000 → "2 000 000" (summa maydonlari uchun) */
const groupDigits = (n: number | '') => (n === '' || !n ? '' : String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '))
/** Kiritilgan matndan faqat raqamlar → son (bo'sh bo'lsa '') */
const parseDigits = (v: string): number | '' => {
  const d = v.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 13)
  return d ? Number(d) : ''
}

const INPUT = 'w-full h-11 px-3.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none transition-colors'
const LABEL = 'block text-sm font-medium text-slate-800 mb-1.5'
const BTN_PRIMARY = 'h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed outline-none focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:ring-offset-2'
const BTN_SECONDARY = 'h-10 px-4 rounded-lg ring-1 ring-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 outline-none focus-visible:ring-2 focus-visible:ring-blue-300'
const BTN_GHOST = 'h-10 px-4 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 outline-none focus-visible:ring-2 focus-visible:ring-blue-300'
const BTN_DANGER = 'h-10 px-4 rounded-lg ring-1 ring-rose-200 bg-white text-sm font-medium text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 outline-none focus-visible:ring-2 focus-visible:ring-blue-300'
const ICON_BTN_RING = 'w-8 h-8 rounded-lg ring-1 ring-slate-200 bg-white hover:bg-slate-50 text-slate-500 hover:text-slate-900 inline-flex items-center justify-center shrink-0 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-300'
const ROW_ACTION = 'p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-300'
const ROW_ACTION_DANGER = 'p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-300'
const BLOCK = 'rounded-xl border border-slate-200 bg-white'
const BLOCK_HEAD = 'px-5 py-3 bg-slate-50/80 border-b border-slate-200'
const BLOCK_TITLE = 'text-base font-semibold text-slate-900'
// Sticky sarlavha: to'liq slate-50 (shaffof bo'lsa ostidagi qatorlar ko'rinib qoladi)
const THEAD = 'sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500'

/** Bazadagi vaqt (UTC; zona ko'rsatilmagan bo'lishi mumkin) → Toshkent (UTC+5) bo'yicha "YYYY-MM-DD" */
function tashkentDay(ts?: string | null): string {
  if (!ts) return ''
  const iso = /Z$|[+-]\d\d:?\d\d$/.test(ts) ? ts : `${ts}Z`
  const t = new Date(iso).getTime()
  return Number.isFinite(t) ? new Date(t + 5 * 3600 * 1000).toISOString().slice(0, 10) : ''
}

// ── Kirim / Chiqim kunlar bo'yicha ──────────────────────────────────────────────────────────────
const DAY_MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr']
const WEEKDAYS_FULL = ['Yakşanba', 'Duşanba', 'Seşanba', 'Çorşanba', 'Payşanba', 'Juma', 'Şanba']
const todayTashkent = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' })
/** "Bugun, 24-noyabr" · "Keça, 23-noyabr" · "Juma, 21-noyabr" */
function dayLabel(iso: string, today: string) {
  const [y, mo, d] = iso.split('-').map(Number)
  const date = `${d}-${DAY_MONTHS[mo - 1]}`
  if (iso === today) return `Bugun, ${date}`
  const yd = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10) - 1)).toISOString().slice(0, 10)
  if (iso === yd) return `Keça, ${date}`
  return `${WEEKDAYS_FULL[new Date(Date.UTC(y, mo - 1, d)).getUTCDay()]}, ${date}`
}
/** Amal qo'shilgan vaqt (Toshkent) — faqat aniq vaqt bo'lsa ("2026-11-24" kabi sanadan vaqt chiqmaydi) */
function timeOfEntry(ts?: string) {
  if (!ts || !ts.includes('T')) return '—'
  const iso = /Z$|[+-]\d\d:?\d\d$/.test(ts) ? ts : `${ts}Z`
  const t = new Date(iso)
  return Number.isFinite(t.getTime()) ? t.toLocaleTimeString('uz-UZ', { timeZone: 'Asia/Tashkent', hour: '2-digit', minute: '2-digit', hour12: false }) : '—'
}

/**
 * Kirim yoki Chiqim jadvali tanasi — kunlarga bo'lingan. Har kun sarlavhasida: sana, nechta amal, kunlik jami.
 * O'tgan kunlar yopiq turadi (sarlavhani bosib ochiladi/yopiladi); BUGUN doim ochiq — yopilmaydi.
 * Kun ichidagi tartib — tanlangan saralash bo'yicha; kunlar — yangisi tepada.
 */
function DayGroupedBody({ items, kind, renderRow, empty, showSums }: {
  items: FinanceItem[]
  kind: 'income' | 'expense'
  renderRow: (item: FinanceItem, index: number) => React.ReactNode
  empty: React.ReactNode
  /** Kunlik jami summa — faqat admin (menejer faqat amallar sonini ko'radi) */
  showSums: boolean
}) {
  const today = todayTashkent()
  const [open, setOpen] = useState<Set<string>>(() => new Set())
  const days = useMemo(() => {
    const map = new Map<string, FinanceItem[]>()
    for (const it of items) {
      const d = (it.date || '').slice(0, 10)
      const list = map.get(d)
      if (list) list.push(it)
      else map.set(d, [it])
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]))
  }, [items])

  if (items.length === 0) return <tbody>{empty}</tbody>
  const sign = kind === 'income' ? '+' : '-'
  const tone = kind === 'income' ? 'text-emerald-600' : 'text-rose-600'
  return (
    <>
      {days.map(([day, list]) => {
        const isToday = day === today
        const isOpen = isToday || open.has(day)
        const sum = list.reduce((s, it) => s + it.amount, 0)
        const toggle = () => setOpen((prev) => {
          const next = new Set(prev)
          if (next.has(day)) next.delete(day)
          else next.add(day)
          return next
        })
        return (
          <tbody key={day} className="border-b border-slate-200 last:border-b-0">
            <tr className={cn(isToday ? 'bg-slate-50/80' : 'bg-white')}>
              <td colSpan={5} className="p-0">
                {/* Bugun — oddiy sarlavha (yopilmaydi); boshqa kunlar — ochib-yopiladigan tugma */}
                {isToday ? (
                  <div className="flex items-center gap-2.5 px-4 h-11">
                    <span className="w-4" aria-hidden="true" />
                    <span className="text-sm font-semibold text-slate-900">{dayLabel(day, today)}</span>
                    <span className="text-xs text-slate-500 tabular-nums">{list.length} ta</span>
                    {showSums && <span className={cn('ml-auto text-sm font-semibold tabular-nums', tone)}>{sign}{formatCurrency(sum)}</span>}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={toggle}
                    aria-expanded={isOpen}
                    className="w-full flex items-center gap-2.5 px-4 h-11 text-left hover:bg-slate-50 outline-none focus-visible:bg-slate-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-300"
                  >
                    <ChevronRight className={cn('w-4 h-4 text-slate-400 transition-transform duration-200', isOpen && 'rotate-90')} aria-hidden="true" />
                    <span className="text-sm font-medium text-slate-800">{dayLabel(day, today)}</span>
                    <span className="text-xs text-slate-500 tabular-nums">{list.length} ta</span>
                    {showSums && <span className={cn('ml-auto text-sm font-medium tabular-nums', tone)}>{sign}{formatCurrency(sum)}</span>}
                  </button>
                )}
              </td>
            </tr>
            {isOpen && list.map((it, i) => renderRow(it, i))}
          </tbody>
        )
      })}
    </>
  )
}

/**
 * canSeeTotals — umumiy tushum va savdo (kunlik/oylik jami, Kunlik savdo, kalendar, xarajatlar tarkibi):
 * faqat admin (Asoschi ham admin) va hisobçi. Menejer kirim/chiqimni kiritadi va ro'yxatni ko'radi, jamlarni emas.
 */
/** Server tayyorlab bergan boşlanğiç ma'lumot (page.tsx): sahifa oçilgaç brauzer bazaga 4 ta sörov yubormaydi (2026-12-14, tezlik 3-bosqiç) */
export type FinanceInitial = { clients: any[]; orders: any[]; expenses: any[]; openings: any[]; generatedAt: number }

export default function FinanceClient({ canSeeTotals, role = '', initial }: { canSeeTotals: boolean; role?: string; initial?: FinanceInitial }) {
  // Yopilgan oylar (finance_month_locks): yozuvlarni faqat admin özgartiradi — boşqalarga tahrir/öçiriş tugmalari körinmaydi
  const { locks: monthLocks, reload: reloadLocks } = useMonthLocks()
  const lockedSet = useMemo(() => new Set(monthLocks.map((l) => l.month)), [monthLocks])
  const canChangeRow = (date: string) => role === 'admin' || !lockedSet.has((date || '').slice(0, 7))
  // Birinçi yuklaniş tugaguncha — skelet (oldin nol summalar körinib, "pul yöq" degan notöğri taassurot berardi)
  const [loading, setLoading] = useState(true)
  const [sortBy, setSortBy] = useState<'latest_created' | 'date_desc' | 'amount_desc'>('latest_created')

  // Tabs & Calendar
  const [storedTab, setActiveTab] = usePersistentState<'kassa' | 'savdo' | 'qarzlar' | 'qarzlarimiz' | 'kalendar'>('finance.tab', 'kassa')
  // Menejerda "Kunlik savdo" va kalendar yo'q — saqlangan tab shulardan biri bo'lsa, Kassa ochiladi
  const activeTab = !canSeeTotals && (storedTab === 'savdo' || storedTab === 'kalendar') ? 'kassa' : storedTab
  // Chiqim jadvali filtri: barchasi / kategoriya / kategoriyasiz
  const [expenseFilter, setExpenseFilter] = useState<'all' | 'none' | ExpenseCategoryKey>('all')
  // O'tkazma (naqd ↔ karta) o'zgarganda oshadi — qoldiq va naqd kassa paneli qayta hisoblanadi
  const [transferVersion, setTransferVersion] = useState(0)
  const now = new Date()
  const [currentYear, setCurrentYear] = useState(now.getFullYear())
  const [currentMonth, setCurrentMonth] = useState(now.getMonth())
  const monthKey = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}`

  const handlePrevMonth = () => {
    if (currentMonth === 0) {
      setCurrentMonth(11)
      setCurrentYear(prev => prev - 1)
    } else {
      setCurrentMonth(prev => prev - 1)
    }
  }

  const handleNextMonth = () => {
    if (currentMonth === 11) {
      setCurrentMonth(0)
      setCurrentYear(prev => prev + 1)
    } else {
      setCurrentMonth(prev => prev + 1)
    }
  }

  // Data states
  const [transactions, setTransactions] = useState<FinanceItem[]>([])
  const [clients, setClients] = useState<ClientOption[]>([])
  const [ordersDebt, setOrdersDebt] = useState<number>(0)
  // "Kunlik savdo" va "Qarzlar" bo'limlari uchun — barcha faol buyurtmalar (mijozi bilan)
  const [moneyOrders, setMoneyOrders] = useState<MoneyOrder[]>([])
  const [debtOrdersCount, setDebtOrdersCount] = useState<number>(0)
  // Boshlang'ich qoldiq (oldingi oylardan qolgan qarz) — Qarzlar bo'limi va Excel uchun buyurtma ko'rinishida
  const [openingDebts, setOpeningDebts] = useState<MoneyOrder[]>([])
  const debtItems = useMemo(() => (openingDebts.length ? [...moneyOrders, ...openingDebts] : moneyOrders), [moneyOrders, openingDebts])

  // CRUD Modal states
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create')
  const [modalType, setModalType] = useState<'income' | 'expense'>('income')
  const [editingItem, setEditingItem] = useState<FinanceItem | null>(null)

  // Delete Confirm Modal states
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false)
  // Oyna ichidagi xato (HOLAT.md I3): oldin xato sahifa tepasidagi bannerga — oyna orqasiga — chiqardi va ko'rinmasdi
  const [modalError, setModalError] = useState('')
  const [deleteError, setDeleteError] = useState('')
  useEffect(() => { if (!isModalOpen) setModalError('') }, [isModalOpen])
  useEffect(() => { if (!isDeleteModalOpen) setDeleteError('') }, [isDeleteModalOpen])
  const [deletingItem, setDeletingItem] = useState<FinanceItem | null>(null)

  // Form states inside modal
  const [formDate, setFormDate] = useState(toInputDate())
  const [formDescription, setFormDescription] = useState('')
  const [formAmount, setFormAmount] = useState<number | ''>('')
  // Chiqim kategoriyasi (majburiy). Qo'lda tanlanmaguncha — tavsifdan taxmin qilinadi
  const [formCategory, setFormCategory] = useState<ExpenseCategoryKey | null>(null)
  const categoryTouchedRef = useRef(false)
  const requestRef = useRef<{ key: string; id: string } | null>(null) // takroriy yuborişdan himoya (Tizim 4)
  // 'mixed' — karta + naqd birga (faqat yangi kirimda): ikki qism alohida kiritiladi
  const [paymentMethod, setPaymentMethod] = useState<'card' | 'cash' | 'mixed'>('card')
  const [cardPart, setCardPart] = useState<number | ''>('')
  const [cashPart, setCashPart] = useState<number | ''>('')
  const [clientSearchOpen, setClientSearchOpen] = useState(false)
  // Kirim: ro'yxatdan tanlangan mijoz (matn qo'lda o'zgartirilsa — uziladi) va buyurtmalarga taqsimot
  const [formClientId, setFormClientId] = useState<string | null>(null)
  const allocRef = useRef<{ list: Allocation[]; valid: boolean }>({ list: [], valid: true })
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'warning'; message: string } | null>(null)

  const dropdownRef = useRef<HTMLDivElement>(null)
  const supabase = createClient()
  // Kanbandagi pulga aloqasi yöq özgarişlar (Bajarildi, sudraş, "Bosilmoqda") qarzni qayta yuklatmasin
  const orderMoneyRef = useRef(createOrderMoneyFilter())

  useEffect(() => {
    if (initial) {
      // Server ma'lumoti darhol qöyiladi; u eskirgan bölsa (router keşidan oçilgan sahifa) — fonda yangilanadi
      setClients(initial.clients as ClientOption[])
      applyOrders(initial.orders, initial.openings)
      applyTransactions(initial.expenses)
      txLoadedRef.current = true
      setLoading(false)
      if (isStaleData(initial.generatedAt)) { fetchTransactions(); fetchClients(); fetchOrdersDebt() }
    } else {
      fetchTransactions()
      fetchClients()
      fetchOrdersDebt()
    }

    // Realtime: ketma-ket kelgan o'zgarishlar bitta yuklashga yig'iladi (0.8 s kutib). Ayniqsa `orders` —
    // Kanbanda har sudrashda hodisa keladi, oldin har biri qarzni qayta so'rardi.
    const timers: Record<string, ReturnType<typeof setTimeout>> = {}
    const debounced = (key: string, fn: () => void) => () => {
      clearTimeout(timers[key])
      timers[key] = setTimeout(fn, 800)
    }
    const channel = supabase
      .channel('realtime_finance_channel')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'expenses' },
        debounced('tx', fetchTransactions)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        (payload: any) => { if (orderMoneyRef.current.changed(payload)) debounced('debt', fetchOrdersDebt)() }
      )
      .subscribe()

    // Har 60 soniyadagi doimiy so'rov olib tashlandi (realtime bilan takrorlanardi). O'rniga: vkladka 30 soniyadan
    // ko'p yashirin turib qaytilsa (realtime uzilgan bo'lishi mumkin) — bir marta yangilanadi
    let hiddenAt = 0
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return }
      if (hiddenAt && Date.now() - hiddenAt > 30_000) {
        fetchTransactions()
        fetchOrdersDebt()
      }
      hiddenAt = 0
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      Object.values(timers).forEach(clearTimeout)
      document.removeEventListener('visibilitychange', onVisibility)
      supabase.removeChannel(channel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Auto-hide feedback after delay (longer for errors/warnings)
  useEffect(() => {
    if (feedback) {
      const timeoutMs = feedback.type === 'success' ? 4000 : 8000
      const timer = setTimeout(() => setFeedback(null), timeoutMs)
      return () => clearTimeout(timer)
    }
  }, [feedback])

  // Close client dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setClientSearchOpen(false)
      }
    }
    if (clientSearchOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [clientSearchOpen])

  // Yuklash xatolari (HOLAT.md I2): Supabase xatoni qaytaradi (tashlamaydi) — oldin jamlar jimgina 0 bo'lib qolardi
  const [loadErrs, setLoadErrs] = useState<Record<string, string>>({})
  const markLoad = (key: string, what: string) =>
    setLoadErrs((prev) => (prev[key] === what || (!what && !prev[key]) ? prev : { ...prev, [key]: what }))
  const loadErrText = Object.values(loadErrs).filter(Boolean)

  async function fetchClients() {
    try {
      const { data, error } = await selectAll<any>((a, b) => supabase
        .from('clients')
        .select('id, client_code, first_name, last_name, company_name, notes')
        .order('created_at', { ascending: false }).order('id').range(a, b))
      if (error) throw error
      setClients((data || []) as ClientOption[])
      markLoad('clients', '')
    } catch (e) {
      console.warn('Clients fetch error:', e)
      markLoad('clients', 'Mijozlar röyxati')
    }
  }

  /** Buyurtmalar va boşlanğiç qoldiqlardan qarzlarni hisoblab qöyadi (server ma'lumoti va qayta yuklaş uçun umumiy) */
  function applyOrders(activeOrders: any[], openings: any[]) {
    orderMoneyRef.current.seed(activeOrders)
    setMoneyOrders(activeOrders.map((o) => ({ ...o, client: Array.isArray(o.client) ? o.client[0] ?? null : o.client ?? null })) as MoneyOrder[])
    const debtOrders = activeOrders.filter((o) => o.remaining_paid === false)
    const total = debtOrders.reduce((sum, o) => sum + (Number(o.remaining_amount) || 0), 0)
    // Boshlang'ich qoldiqning to'lanmagan qismi ham mijozlar qarziga qo'shiladi
    const ob = openings as { id: string; client_id: string; amount: number; as_of: string; note: string; remaining: number; client: MoneyOrder['client'] }[]
    const obDebts: MoneyOrder[] = ob.filter((b) => b.remaining > 0).map((b) => ({
      id: b.id, order_number: 'Qoldiq', telegram_card_no: null, order_name: b.note, quantity: null,
      total_amount: b.amount, remaining_amount: b.remaining, remaining_paid: false,
      created_at: `${b.as_of}T07:00:00Z`, client_id: b.client_id, client: b.client, order_items: null,
    }))
    setOpeningDebts(obDebts)
    setOrdersDebt(total + obDebts.reduce((s, o) => s + (Number(o.remaining_amount) || 0), 0))
    setDebtOrdersCount(debtOrders.length + obDebts.length)
  }

  async function fetchOrdersDebt() {
    try {
      // Bitta so'rov: qarz (to'lanmaganlar) va buyurtmalar summasi (hammasi) shu ro'yxatdan hisoblanadi
      const openingsP = fetch('/api/finance/opening-balances', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null)).catch(() => null)
      const { data: activeOrders, error } = await selectAll<any>((a, b) => supabase
        .from('orders')
        .select('id, order_number, telegram_card_no, order_name, quantity, total_amount, remaining_amount, remaining_paid, created_at, client_id, stage, status, order_items(quantity, unit_price), client:clients(id, client_code, first_name, last_name, company_name, phone_primary)')
        .not('status', 'eq', 'cancelled')
        .neq('stage', 'cancelled')
        .order('created_at', { ascending: false }).order('id').range(a, b))

      if (error) throw error
      markLoad('orders', '')
      if (activeOrders) applyOrders(activeOrders as any[], ((await openingsP)?.balances || []) as any[])
    } catch (e) {
      console.warn('Orders debt fetch error:', e)
      markLoad('orders', 'Buyurtmalar va qarzlar')
    }
  }

  function applyTransactions(data: any[]) {
    setTransactions(data.map(d => ({
      id: d.id,
      type: d.category === 'income' || d.category === 'income_cash' || d.amount > 0 ? 'income' : 'expense',
      category: d.category,
      payment_method: d.category === 'income_cash' || d.category === 'expense_cash' ? 'cash' : 'card',
      amount: Math.abs(d.amount),
      description: d.description || 'Amal',
      date: d.date || '2026-10-01',
      created_at: d.created_at || d.date,
      client_id: d.client_id ?? null,
      expense_category: d.expense_category ?? null
    })))
  }

  // Spinner faqat birinchi yuklashda — keyingi yangilanishlarda jadval almashib miltillamaydi
  const txLoadedRef = useRef(false)
  async function fetchTransactions() {
    if (!txLoadedRef.current) setLoading(true)
    try {
      const { data, error } = await selectAll<any>((a, b) => supabase
        .from('expenses')
        .select('*')
        .order('created_at', { ascending: false }).order('id').range(a, b))
      if (error) throw error
      markLoad('tx', '')
      if (data) applyTransactions(data)
    } catch (e) {
      console.warn('Finance fetch error:', e)
      markLoad('tx', 'Kirim va çiqimlar')
    } finally {
      txLoadedRef.current = true
      setLoading(false)
    }
  }

  // Ro'yxatlar, saralash va jamlar — faqat amallar yoki saralash o'zgarganda qayta hisoblanadi
  // (oldin oynadagi har harf yozilganda barcha amallar qayta saralanardi)
  const { incomeItems, expenseItems, expenseByCategory, totalIncome, totalCardIncome, totalCashIncome, totalExpense, totalCardExpense, totalCashExpense, netProfit } = useMemo(() => {
  // Ro'yxat: tanlangan oyning kassa amallari (sana bo'yicha)
  const monthPrefix = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-`
  const filteredTransactions = transactions.filter((t) => (t.date || '').startsWith(monthPrefix))

  // Tartiblash: eng oxirgi qo'shilganlar eng yuqoriga chiqadi
  const sortComparator = (a: FinanceItem, b: FinanceItem) => {
    if (sortBy === 'latest_created') {
      const timeA = a.created_at ? new Date(a.created_at).getTime() : 0
      const timeB = b.created_at ? new Date(b.created_at).getTime() : 0
      if (timeB !== timeA) return timeB - timeA
      return b.date.localeCompare(a.date)
    }
    if (sortBy === 'date_desc') {
      const cmp = b.date.localeCompare(a.date)
      if (cmp !== 0) return cmp
      const timeA = a.created_at ? new Date(a.created_at).getTime() : 0
      const timeB = b.created_at ? new Date(b.created_at).getTime() : 0
      return timeB - timeA
    }
    if (sortBy === 'amount_desc') {
      return b.amount - a.amount
    }
    return 0
  }

  const incomeItems = filteredTransactions
    .filter(t => t.type === 'income')
    .sort(sortComparator)

  const expenseItems = filteredTransactions
    .filter(t => t.type === 'expense')
    .sort(sortComparator)

  // Xarajatlar tarkibi: oy chiqimlari kategoriya bo'yicha (katta summa tepada)
  const byCat = new Map<string, { sum: number; count: number }>()
  for (const it of expenseItems) {
    const k = it.expense_category || 'none'
    const v = byCat.get(k) || { sum: 0, count: 0 }
    v.sum += it.amount
    v.count += 1
    byCat.set(k, v)
  }
  const expenseByCategory = Array.from(byCat.entries()).map(([key, v]) => ({ key, ...v })).sort((a, b) => b.sum - a.sum)

  const totalIncome = incomeItems.reduce((sum, item) => sum + item.amount, 0)
  const totalCardIncome = incomeItems.filter(item => item.payment_method !== 'cash').reduce((sum, item) => sum + item.amount, 0)
  const totalCashIncome = incomeItems.filter(item => item.payment_method === 'cash').reduce((sum, item) => sum + item.amount, 0)
  const totalExpense = expenseItems.reduce((sum, item) => sum + item.amount, 0)
  const totalCardExpense = expenseItems.filter(item => item.payment_method !== 'cash').reduce((sum, item) => sum + item.amount, 0)
  const totalCashExpense = expenseItems.filter(item => item.payment_method === 'cash').reduce((sum, item) => sum + item.amount, 0)
  const netProfit = totalIncome - totalExpense
  return { incomeItems, expenseItems, expenseByCategory, totalIncome, totalCardIncome, totalCashIncome, totalExpense, totalCardExpense, totalCashExpense, netProfit }
  }, [transactions, sortBy, currentYear, currentMonth])

  // O'tgan oy chiqimlari kategoriya bo'yicha — tarkib blokida farqni ko'rsatish uchun
  const prevMonthByCategory = useMemo(() => {
    const py = currentMonth === 0 ? currentYear - 1 : currentYear
    const pm = currentMonth === 0 ? 12 : currentMonth
    const prefix = `${py}-${String(pm).padStart(2, '0')}-`
    const map = new Map<string, number>()
    for (const t of transactions) {
      if (t.type !== 'expense' || !(t.date || '').startsWith(prefix)) continue
      const k = t.expense_category || 'none'
      map.set(k, (map.get(k) || 0) + t.amount)
    }
    return map
  }, [transactions, currentYear, currentMonth])

  // Chiqim jadvali — tanlangan kategoriya bo'yicha
  const uncategorizedCount = useMemo(() => expenseItems.filter((t) => !t.expense_category).length, [expenseItems])
  // Naqd yozuvlar özgarsa — kassa paneli kutilayotgan qoldiqni qayta oladi
  const cashSignature = useMemo(() => transactions.reduce((s, t) => (t.payment_method === 'cash' ? s + (t.type === 'income' ? t.amount : -t.amount) : s), 0) + transactions.length, [transactions])
  const shownExpenseItems = useMemo(() => (
    expenseFilter === 'all' ? expenseItems
      : expenseItems.filter((t) => (expenseFilter === 'none' ? !t.expense_category : t.expense_category === expenseFilter))
  ), [expenseItems, expenseFilter])
  const shownExpenseTotal = shownExpenseItems.reduce((s, t) => s + t.amount, 0)

  // Client suggestions for Kirim autocomplete
  const filteredClients = formDescription.trim()
    ? clients.filter(c => {
        const q = formDescription.toLowerCase().replace(/^#/, '')
        const code = (c.client_code || '').toLowerCase()
        const name = `${c.first_name || ''} ${c.last_name || ''}`.toLowerCase()
        const comp = (c.company_name || '').toLowerCase()
        const notes = (c.notes || '').toLowerCase()
        return code.includes(q) || name.includes(q) || comp.includes(q) || notes.includes(q)
      }).slice(0, 7)
    : clients.slice(0, 7)

  // Open Modal Helpers
  const handleOpenAddModal = (type: 'income' | 'expense') => {
    setModalMode('create')
    setModalType(type)
    setEditingItem(null)
    setFormClientId(null)
    allocRef.current = { list: [], valid: true }
    setFormDate(toInputDate())
    setFormDescription('')
    setFormAmount('')
    setFormCategory(null)
    categoryTouchedRef.current = false
    setPaymentMethod('card')
    setCardPart('')
    setCashPart('')
    setClientSearchOpen(false)
    setIsModalOpen(true)
  }

  // Klaviatura: "+" — yangi kirim, "-" — yangi chiqim (asosiy qator yoki raqamlar paneli).
  // Matn yozilayotganda, oyna/menyu ochiq bo'lsa yoki Ctrl/Alt bilan (masshtab) bosilsa — ishlamaydi.
  const openAddRef = useRef(handleOpenAddModal)
  openAddRef.current = handleOpenAddModal
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== '+' && e.key !== '-') || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.defaultPrevented) return
      const t = e.target instanceof HTMLElement ? e.target : null
      if (t?.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return
      e.preventDefault()
      openAddRef.current(e.key === '+' ? 'income' : 'expense')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const openIncomeForClient = (clientId: string, code: string) => {
    handleOpenAddModal('income')
    setFormDescription(code)
    setFormClientId(clientId)
  }

  const handleOpenEditModal = (item: FinanceItem) => {
    setModalMode('edit')
    setModalType(item.type)
    setEditingItem(item)
    setFormClientId(item.type === 'income' ? item.client_id || null : null)
    allocRef.current = { list: [], valid: true }
    setFormDate(toInputDate(item.date))
    setFormDescription(item.description)
    setFormAmount(item.amount)
    // Eski (kategoriyasiz) chiqim tahrirlansa — tavsifdan taxmin taklif qilinadi
    const known = EXPENSE_CATEGORIES.some((c) => c.key === item.expense_category)
    setFormCategory(known ? (item.expense_category as ExpenseCategoryKey) : guessExpenseCategory(item.description))
    categoryTouchedRef.current = known
    setPaymentMethod(item.payment_method === 'cash' || item.category === 'income_cash' || item.category === 'expense_cash' ? 'cash' : 'card')
    setClientSearchOpen(false)
    setIsModalOpen(true)
  }

  const handleOpenDeleteModal = (item: FinanceItem) => {
    setDeletingItem(item)
    setIsDeleteModalOpen(true)
  }

  // "Buyurtmalar summasi" kartasi — tanlangan oyda qabul qilingan buyurtmalar (Toshkent kuni bo'yicha)
  const ordersTotal = useMemo(() => {
    const prefix = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-`
    const priced = moneyOrders.filter((o) => (Number(o.total_amount) || 0) > 0 && tashkentDay(o.created_at).startsWith(prefix))
    const sum = priced.reduce((a, o) => a + (Number(o.total_amount) || 0), 0)
    const left = priced.reduce((a, o) => a + (o.remaining_paid ? 0 : Math.max(0, Number(o.remaining_amount ?? o.total_amount) || 0)), 0)
    return { sum, count: priced.length, paid: Math.max(0, sum - left) }
  }, [moneyOrders, currentYear, currentMonth])

  // Chiqimda aralash to'lov yo'q — Kirim → Chiqim almashtirilganda kartaga qaytadi
  useEffect(() => {
    if (modalType === 'expense' && paymentMethod === 'mixed') setPaymentMethod('card')
  }, [modalType, paymentMethod])

  // Oynadagi jami summa: aralash to'lovda karta + naqd, aks holda bitta maydon
  const isMixed = modalType === 'income' && paymentMethod === 'mixed'
  const effectiveAmount = isMixed
    ? (Number(cardPart) || 0) + (Number(cashPart) || 0)
    : (typeof formAmount === 'number' ? formAmount : 0)

  // Handle Save (Create / Edit)
  const handleSubmitTransaction = async (e: React.FormEvent) => {
    e.preventDefault()

    const cleanDesc = formDescription.trim()
    const mixed = modalType === 'income' && paymentMethod === 'mixed'
    const numAmount = mixed ? (Number(cardPart) || 0) + (Number(cashPart) || 0) : (typeof formAmount === 'number' ? formAmount : Number(formAmount))
    if (mixed && (!(Number(cardPart) > 0) || !(Number(cashPart) > 0))) {
      setModalError('Karta va naqd summalarini kiriting (biri böş bölsa — bitta tölov turini tanlang)')
      return
    }

    if (!cleanDesc) {
      setModalError(modalType === 'income' ? 'Mijoz heştegi yoki nomini kiriting' : 'Xarajat nomini kiriting')
      return
    }

    if (modalType === 'expense' && !formCategory) {
      setModalError('Xarajat kategoriyasini tanlang')
      return
    }

    if (!numAmount || isNaN(numAmount) || numAmount <= 0) {
      setModalError('Noldan katta töğri summa kiriting')
      return
    }

    if (!formDate) {
      setModalError('Sanani tanlang')
      return
    }

    if (modalType === 'income' && formClientId && !allocRef.current.valid) {
      setModalError('Buyurtmalarga taqsimlangan summani tekşiring (qarzdan yoki kirimdan köp)')
      return
    }

    setModalError('')
    setIsSubmitting(true)

    try {
      // Kirim: mijoz va buyurtmalarga taqsimot bilan birga saqlanadi; buyurtma qarzi bazada o'zi yangilanadi
      if (modalType === 'income') {
        const income = {
          id: modalMode === 'edit' && editingItem ? editingItem.id : null,
          clientId: formClientId,
          amount: Math.abs(numAmount),
          method: paymentMethod === 'cash' ? 'cash' : 'card',
          split: mixed ? { card: Number(cardPart), cash: Number(cashPart) } : undefined,
          date: formDate,
          description: cleanDesc,
          allocations: formClientId ? allocRef.current.list : [],
        }
        const res = await fetch('/api/finance/income', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...income, requestId: requestIdFor(requestRef, income) }),
        })
        const json = await res.json().catch(() => ({}))
        // Baza hali yangilanmagan bo'lsa — pastdagi eski (bog'lanmagan) yo'l bilan saqlanadi (aralash to'lovda emas)
        if (!(res.status === 409 && json?.needsMigration) || mixed) {
          if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`)
          requestRef.current = null
          setFeedback({
            type: 'success',
            message: modalMode === 'edit' ? 'Kirim amali muvaffaqiyatli tahrirlandi!' : 'Yangi Kirim muvaffaqiyatli qöşildi!'
          })
          setIsModalOpen(false)
          await fetchTransactions()
          fetchOrdersDebt()
          return
        }
      }

      const categoryVal = modalType === 'income'
        ? (paymentMethod === 'cash' ? 'income_cash' : 'income')
        : (paymentMethod === 'cash' ? 'expense_cash' : 'expense')

      const payload = {
        category: categoryVal,
        amount: modalType === 'income' ? Math.abs(numAmount) : -Math.abs(numAmount),
        description: cleanDesc,
        date: formDate,
      }

      // Server orqali: har amal Tarixga yoziladi (oldin brauzer bazaga to'g'ridan-to'g'ri yozardi, iz qolmasdi)
      const saveRes = await fetch('/api/finance/expense', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: modalMode === 'edit' && editingItem ? editingItem.id : null,
          type: modalType === 'income' ? 'income' : 'expense',
          method: paymentMethod === 'cash' ? 'cash' : 'card',
          amount: Math.abs(payload.amount),
          date: payload.date,
          description: payload.description,
          expenseCategory: modalType === 'expense' ? formCategory : undefined,
        }),
      })
      const saveJson = await saveRes.json().catch(() => ({}))
      if (!saveRes.ok) throw new Error(saveJson?.error || `HTTP ${saveRes.status}`)

      if (modalMode === 'edit' && editingItem) {
        setFeedback({
          type: 'success',
          message: `${modalType === 'income' ? 'Kirim' : 'Çiqim'} amali muvaffaqiyatli tahrirlandi!`
        })
      } else {
        setFeedback({
          type: 'success',
          message: `Yangi ${modalType === 'income' ? 'Kirim' : 'Çiqim'} muvaffaqiyatli qöşildi!`
        })
      }

      setIsModalOpen(false)
      await fetchTransactions()

      // Recalculate client spent & orders stats if Kirim
      if (modalType === 'income') {
      }
    } catch (err: any) {
      console.error('Save transaction error:', err)
      setModalError(err?.message ? `Saqlanmadi: ${err.message}` : 'Saqlanmadi. Internetni tekşirib, qayta bosing.')
    } finally {
      setIsSubmitting(false)
    }
  }

  // Handle Delete
  const handleConfirmDelete = async () => {
    if (!deletingItem) return
    setIsDeleting(true)

    try {
      // Server orqali: öçirilgan yozuvning töliq nusxasi Tarixda qoladi
      const delRes = await fetch(`/api/finance/expense?id=${encodeURIComponent(deletingItem.id)}`, { method: 'DELETE' })
      const delJson = await delRes.json().catch(() => ({}))
      if (!delRes.ok) throw new Error(delJson?.error || `HTTP ${delRes.status}`)

      setFeedback({
        type: 'success',
        message: `${deletingItem.type === 'income' ? 'Kirim' : 'Çiqim'} amali muvaffaqiyatli öçirildi!`
      })

      setIsDeleteModalOpen(false)
      setDeletingItem(null)
      await fetchTransactions()
      fetchOrdersDebt()

      if (deletingItem.type === 'income') {
      }
    } catch (err: any) {
      console.error('Delete transaction error:', err)
      setDeleteError(err?.message ? `Öçirilmadi: ${err.message}` : 'Öçirilmadi. Internetni tekşirib, qayta bosing.')
    } finally {
      setIsDeleting(false)
    }
  }

  // Jadval qatorlari faqat ro'yxat o'zgarganda qayta yaratiladi — oynadagi har harf ularni qayta chizmaydi.
  // (Tahrirlash/o'chirish tugmalari faqat holat o'rnatuvchilarni chaqiradi — eski funksiya ham to'g'ri ishlaydi)
  // Kunlarga bo'lingan: bugun doim ochiq, o'tgan kunlar yopiq (bosib ochiladi)
  const incomeRows = useMemo(() => (
                  <DayGroupedBody
                    items={incomeItems}
                    kind="income"
                    showSums={canSeeTotals}
                    empty={
                      <tr>
                        <td colSpan={5} className="px-4 py-12 text-center">
                          <TrendingUp className="w-9 h-9 text-slate-300 mx-auto" aria-hidden="true" />
                          <p className="mt-3 font-medium text-slate-900">Kirimlar hali yöq</p>
                          <p className="mt-1 text-sm text-slate-500">Yangi kirimni yuqoridagi tugma orqali qöşing.</p>
                        </td>
                      </tr>
                    }
                    renderRow={(item, index) => (
                        <tr key={item.id} className="border-t border-slate-100 hover:bg-slate-50 transition-colors">
                          <td className="px-4 py-2.5 text-xs text-slate-400 text-center tabular-nums">{index + 1}</td>
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-x-2.5 gap-y-0.5 flex-wrap">
                              <span className="font-medium text-slate-900">
                                {item.description}
                              </span>
                              {item.payment_method === 'cash' ? (
                                <span className="inline-flex items-center gap-1 text-xs text-slate-500 shrink-0">
                                  <Banknote className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                                  <span>Naqd</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-xs text-slate-500 shrink-0">
                                  <CreditCard className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                                  <span>Karta</span>
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-right font-medium text-emerald-600 tabular-nums whitespace-nowrap">
                            +{formatCurrency(item.amount)}
                          </td>
                          <td className="px-4 py-2.5 text-center text-slate-500 tabular-nums whitespace-nowrap" title={formatDisplayDate(item.date)}>
                            {timeOfEntry(item.created_at)}
                          </td>
                          <td className="px-4 py-2.5 text-center whitespace-nowrap">
                            {!canChangeRow(item.date) ? (
                              <span className="inline-flex p-1.5 text-slate-300" title="Oy yopilgan — faqat admin özgartiradi"><Lock className="w-3.5 h-3.5" aria-label="Oy yopilgan" /></span>
                            ) : (
                            <div className="flex items-center justify-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => handleOpenEditModal(item)}
                                className={ROW_ACTION}
                                title="Tahrirlaş"
                                aria-label="Tahrirlaş"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenDeleteModal(item)}
                                className={ROW_ACTION_DANGER}
                                title="Öçiriş"
                                aria-label="Öçiriş"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            )}
                          </td>
                        </tr>
                    )}
                  />
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [incomeItems, canSeeTotals, lockedSet])
  const expenseRows = useMemo(() => (
                  <DayGroupedBody
                    items={shownExpenseItems}
                    kind="expense"
                    showSums={canSeeTotals}
                    empty={
                      <tr>
                        <td colSpan={5} className="px-4 py-12 text-center">
                          <TrendingDown className="w-9 h-9 text-slate-300 mx-auto" aria-hidden="true" />
                          <p className="mt-3 font-medium text-slate-900">{expenseFilter === 'all' ? 'Çiqimlar hali yöq' : 'Bu kategoriyada çiqim yöq'}</p>
                          <p className="mt-1 text-sm text-slate-500">{expenseFilter === 'all' ? 'Yangi çiqimni yuqoridagi tugma orqali qöşing.' : 'Boşqa kategoriyani tanlang yoki filtrni olib taşlang.'}</p>
                        </td>
                      </tr>
                    }
                    renderRow={(item, index) => (
                        <tr key={item.id} className="border-t border-slate-100 hover:bg-slate-50 transition-colors">
                          <td className="px-4 py-2.5 text-xs text-slate-400 text-center tabular-nums">{index + 1}</td>
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-x-2.5 gap-y-0.5 flex-wrap">
                              <span className="font-medium text-slate-900">
                                {item.description}
                              </span>
                              <span className={cn('text-xs shrink-0 rounded-md px-1.5 py-0.5', item.expense_category ? 'bg-slate-100 text-slate-600' : 'bg-amber-50 text-amber-700')}>
                                {expenseCategoryLabel(item.expense_category)}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-right font-medium text-rose-600 tabular-nums whitespace-nowrap">
                            -{formatCurrency(item.amount)}
                          </td>
                          <td className="px-4 py-2.5 text-center text-slate-500 tabular-nums whitespace-nowrap" title={formatDisplayDate(item.date)}>
                            {timeOfEntry(item.created_at)}
                          </td>
                          <td className="px-4 py-2.5 text-center whitespace-nowrap">
                            {!canChangeRow(item.date) ? (
                              <span className="inline-flex p-1.5 text-slate-300" title="Oy yopilgan — faqat admin özgartiradi"><Lock className="w-3.5 h-3.5" aria-label="Oy yopilgan" /></span>
                            ) : (
                            <div className="flex items-center justify-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => handleOpenEditModal(item)}
                                className={ROW_ACTION}
                                title="Tahrirlaş"
                                aria-label="Tahrirlaş"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenDeleteModal(item)}
                                className={ROW_ACTION_DANGER}
                                title="Öçiriş"
                                aria-label="Öçiriş"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            )}
                          </td>
                        </tr>
                    )}
                  />
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [shownExpenseItems, expenseFilter, canSeeTotals, lockedSet])

  return (
    <MotionProvider>
    <m.div className="px-4 sm:px-6 py-5" variants={sectionParent} initial="hidden" animate="show">
      {loadErrText.length > 0 && (
        <LoadError className="mb-6" message={`${loadErrText.join(', ')} yuklanmadi — jamlar notöğri bölişi mumkin`}
          onRetry={() => { fetchClients(); fetchOrdersDebt(); fetchTransactions() }} />
      )}
      {/* Feedback Toast Banner */}
      {feedback && (
        <div
          role="status"
          className="mb-6 px-4 py-3 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
            ) : feedback.type === 'warning' ? (
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
            )}
            <span className="text-sm text-slate-700">{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            aria-label="Yopiş"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Page header */}
      <m.header variants={sectionItem} className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <span className="max-lg:hidden w-11 h-11 rounded-xl bg-slate-900 text-white flex items-center justify-center" aria-hidden="true">
            <Wallet className="w-5 h-5" />
          </span>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Moliya</h1>
            <p className="mt-0.5 text-sm text-slate-500">Kassa, kirim-çiqim va kunlik daromad</p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap justify-end">
          {/* Oy tanlovi — Kassa va kalendar shu oy bo'yicha (Qarzlar va Kunlik savdo — butun davr; savdo yil/oy/kun böyiça yig'ilgan) */}
          {activeTab !== 'qarzlar' && activeTab !== 'qarzlarimiz' && activeTab !== 'savdo' && (
            <div className="flex items-center gap-2 flex-wrap">
              <div className="h-10 inline-flex items-center gap-0.5 px-1 rounded-lg ring-1 ring-slate-200 bg-white">
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                  title="Oldingi oy"
                  aria-label="Oldingi oy"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="px-2 text-sm font-medium text-slate-900 min-w-[calc(110*var(--px))] text-center select-none tabular-nums">
                  {MONTH_NAMES_UZ[currentMonth]} {currentYear}
                </span>
                <button
                  type="button"
                  onClick={handleNextMonth}
                  className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                  title="Keyingi oy"
                  aria-label="Keyingi oy"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
  
              <button
                type="button"
                onClick={() => {
                  const d = new Date()
                  setCurrentYear(d.getFullYear())
                  setCurrentMonth(d.getMonth())
                }}
                className={BTN_GHOST}
              >
                Bugun<span className="max-sm:hidden"> ({MONTH_NAMES_UZ[new Date().getMonth()]})</span>
              </button>
            </div>
          )}
          {activeTab === 'kassa' && (
            <div className="flex items-center gap-2 flex-wrap">
              <MonthLockControl month={monthKey} locks={monthLocks} role={role} onChange={reloadLocks} />
              {canSeeTotals && (
                <button type="button" className={BTN_SECONDARY} title="Tanlangan oy: xulosa, kunlik, kirim, çiqim, kategoriyalar, qarzdorlar"
                  onClick={async () => exportFinanceMonth(currentYear, currentMonth, transactions, debtItems, await fetchTransfers(monthKey).catch(() => []))}>
                  <FileSpreadsheet className="w-4 h-4 text-slate-400" aria-hidden="true" />
                  <span className="max-sm:sr-only">Excel</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleOpenAddModal('expense')}
                className={BTN_SECONDARY}
              >
                <Minus className="w-4 h-4 text-slate-400" aria-hidden="true" />
                <span>Yangi çiqim</span>
              </button>
              <button
                type="button"
                onClick={() => handleOpenAddModal('income')}
                className={BTN_PRIMARY}
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Yangi kirim</span>
              </button>
            </div>
          )}
        </div>
      </m.header>

      {/* Hisob qoldig'i (karta, naqd, $) — faqat Asoschi/admin va hisobçi */}
      {canSeeTotals && <BalancePanel refreshKey={txLoadedRef.current ? transactions.length + transactions.reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0) + transferVersion / 1000 : -1} />}

      {/* Tabs */}
      <m.div variants={sectionItem} className="mt-3 border-b border-slate-200">
        <div role="tablist" aria-label="Moliya bölimlari" data-hotkey-tabs="" className="flex flex-wrap gap-x-6 -mb-px">
          {([
            { key: 'kassa', label: 'Kassa', icon: Coins },
            { key: 'savdo', label: 'Kunlik savdo', icon: ShoppingBag },
            { key: 'qarzlar', label: 'Qarzdorlar', icon: HandCoins },
            { key: 'qarzlarimiz', label: 'Qarzlarimiz', icon: Landmark },
            { key: 'kalendar', label: 'Kunlik daromad kalendari', icon: CalendarIcon },
          ] as const).filter((tab) => canSeeTotals || (tab.key !== 'savdo' && tab.key !== 'kalendar')).map(tab => {
            const Icon = tab.icon
            const on = activeTab === tab.key
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setActiveTab(tab.key)}
                className={cn(
                  'relative h-10 inline-flex items-center gap-2 text-sm whitespace-nowrap transition-colors outline-none focus-visible:text-slate-900',
                  on ? 'text-slate-900 font-medium' : 'text-slate-500 hover:text-slate-800'
                )}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
                {tab.label}
                {on && <m.span layoutId="finance-tab-underline" className="absolute inset-x-0 -bottom-px h-0.5 bg-slate-900 rounded-full" />}
              </button>
            )
          })}
        </div>
      </m.div>

      <m.div variants={sectionItem} className="mt-3">
      {activeTab === 'savdo' && canSeeTotals ? (
        <DailySalesView orders={moneyOrders} />
      ) : activeTab === 'qarzlarimiz' ? (
        <OurDebtsView />
      ) : activeTab === 'qarzlar' ? (
        <DebtsView orders={debtItems} onPay={openIncomeForClient} />
      ) : activeTab === 'kalendar' && canSeeTotals ? (
        <BillingCalendarView
          incomes={transactions.filter((t) => t.type === 'income')}
          currentYear={currentYear}
          currentMonth={currentMonth}
        />
      ) : loading ? (
        <div className="space-y-6" aria-busy="true" aria-label="Yuklanmoqda">
          <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-4 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={cn(BLOCK, 'p-5 space-y-3')}>
                <div className="h-3.5 w-32 rounded bg-slate-200/70 animate-pulse" />
                <div className="h-7 w-44 rounded bg-slate-200/70 animate-pulse" />
                <div className="h-3 w-24 rounded bg-slate-200/60 animate-pulse" />
              </div>
            ))}
          </div>
          <div className="grid lg:grid-cols-2 gap-3">
            {[0, 1].map((i) => (
              <div key={i} className={cn(BLOCK, 'p-5 space-y-3')}>
                <div className="h-4 w-24 rounded bg-slate-200/70 animate-pulse" />
                {[0, 1, 2, 3].map((r) => <div key={r} className="h-9 rounded-lg bg-slate-200/50 animate-pulse" />)}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {/* KPI tiles — oylik umumiy tushum, chiqim, foyda: faqat admin (Asoschi ham) */}
          {canSeeTotals && (
          <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-4 gap-3">
            {/* Buyurtmalar summasi — buyurtmalardan tushishi kerak bo'lgan pul (kirim emas) */}
            <div className={cn(BLOCK, 'p-5')}>
              <p className="flex items-center gap-2 text-sm text-slate-500">
                <span className="w-2 h-2 rounded-full bg-blue-500" aria-hidden="true" />
                Buyurtmalar summasi
              </p>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
                {formatCurrency(ordersTotal.sum)}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {ordersTotal.count} ta buyurtma · {MONTH_NAMES_UZ[currentMonth]}
              </p>
              <div className="mt-3 pt-3 border-t border-slate-100 flex items-center gap-x-4 gap-y-1 flex-wrap text-xs text-slate-500">
                <span>Tölangan: <span className="text-slate-700 tabular-nums">{formatCurrency(ordersTotal.paid)}</span></span>
                <span>Qarz: <span className={cn('tabular-nums', ordersTotal.sum - ordersTotal.paid > 0 ? 'text-rose-600' : 'text-slate-700')}>{formatCurrency(Math.max(0, ordersTotal.sum - ordersTotal.paid))}</span></span>
              </div>
            </div>

            {/* Jami Kirim */}
            <div className={cn(BLOCK, 'p-5')}>
              <p className="flex items-center gap-2 text-sm text-slate-500">
                <span className="w-2 h-2 rounded-full bg-emerald-500" aria-hidden="true" />
                Jami kirim
              </p>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
                {formatCurrency(totalIncome)}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {incomeItems.length} ta tuşum amali
              </p>
              <div className="mt-3 pt-3 border-t border-slate-100 flex items-center gap-x-4 gap-y-1 flex-wrap text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <span>Karta: <span className="text-slate-700 tabular-nums">{formatCurrency(totalCardIncome)}</span></span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Banknote className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <span>Naqd: <span className="text-slate-700 tabular-nums">{formatCurrency(totalCashIncome)}</span></span>
                </span>
              </div>
            </div>

            {/* Jami Chiqim */}
            <div className={cn(BLOCK, 'p-5')}>
              <p className="flex items-center gap-2 text-sm text-slate-500">
                <span className="w-2 h-2 rounded-full bg-rose-500" aria-hidden="true" />
                Jami çiqim
              </p>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
                {formatCurrency(totalExpense)}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {expenseItems.length} ta xarajat amali
              </p>
              <div className="mt-3 pt-3 border-t border-slate-100 flex items-center gap-x-4 gap-y-1 flex-wrap text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <span>Karta: <span className="text-slate-700 tabular-nums">{formatCurrency(totalCardExpense)}</span></span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Banknote className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <span>Naqd: <span className="text-slate-700 tabular-nums">{formatCurrency(totalCashExpense)}</span></span>
                </span>
              </div>
            </div>

            {/* Sof Foyda */}
            <div className={cn(BLOCK, 'p-5')}>
              <p className="flex items-center gap-2 text-sm text-slate-500">
                <span className="w-2 h-2 rounded-full bg-slate-400" aria-hidden="true" />
                Sof foyda
              </p>
              <p className={cn('mt-2 text-2xl font-semibold tracking-tight tabular-nums', netProfit >= 0 ? 'text-slate-900' : 'text-rose-600')}>
                {formatCurrency(netProfit)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Kirim minus çiqim
              </p>
            </div>
          </div>
          )}

          {/* Kategoriyasiz çiqimlar — hisobot to'liq bo'lishi uchun tozalash (bosilsa jadval shularga filtrlanadi) */}
          {uncategorizedCount > 0 && expenseFilter !== 'none' && (
            <div role="status" className="px-4 py-3 rounded-xl border border-amber-200 bg-amber-50 flex flex-wrap items-center justify-between gap-3">
              <span className="flex items-center gap-2.5 text-sm text-amber-800">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                {MONTH_NAMES_UZ[currentMonth]} oyida {uncategorizedCount} ta çiqim kategoriyasiz — Xarajatlar tarkibi va hisobot töliq emas
              </span>
              <button type="button" onClick={() => setExpenseFilter('none')} className="h-9 px-3 rounded-lg bg-white ring-1 ring-amber-200 hover:bg-amber-100 text-sm font-medium text-amber-900 transition-colors">Körsatiş</button>
            </div>
          )}

          {/* Naqd kassa: kunni yopiş (faqat admin va hisobçi) */}
          {canSeeTotals && <CashClosingPanel month={monthKey} refreshKey={cashSignature + transferVersion / 1000} />}

          {/* O'tkazmalar: naqd ↔ karta (kirim/chiqim emas) */}
          <TransfersPanel month={monthKey} canChange={canChangeRow} onChanged={() => setTransferVersion((v) => v + 1)} />

          {/* Xarajatlar tarkibi — oy chiqimlari kategoriya bo'yicha (faqat admin). Bosilsa — jadval shu kategoriyaga filtrlanadi */}
          {canSeeTotals && expenseByCategory.length > 0 && (
            <section className={cn(BLOCK, 'overflow-hidden')} aria-label="Xarajatlar tarkibi">
              <div className={cn(BLOCK_HEAD, 'flex items-center justify-between gap-3')}>
                <div className="min-w-0">
                  <h2 className={BLOCK_TITLE}>Xarajatlar tarkibi</h2>
                  <p className="mt-0.5 text-sm text-slate-500">{MONTH_NAMES_UZ[currentMonth]} · kategoriya böyiça · ötgan oy bilan farqi</p>
                </div>
                {expenseFilter !== 'all' && (
                  <button type="button" onClick={() => setExpenseFilter('all')} className={BTN_GHOST}>Filtrni olib taşlaş</button>
                )}
              </div>
              <ul className="divide-y divide-slate-100">
                {expenseByCategory.map((c) => {
                  const pct = totalExpense > 0 ? Math.round((c.sum / totalExpense) * 100) : 0
                  const prev = prevMonthByCategory.get(c.key) || 0
                  const diff = c.sum - prev
                  const on = expenseFilter === c.key
                  return (
                    <li key={c.key}>
                      <button
                        type="button"
                        onClick={() => setExpenseFilter(on ? 'all' : (c.key as 'none' | ExpenseCategoryKey))}
                        aria-pressed={on}
                        className={cn('w-full grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_8rem_8rem] items-center gap-x-4 gap-y-1 px-6 py-2.5 text-left text-sm transition-colors outline-none focus-visible:bg-slate-50',
                          on ? 'bg-slate-50' : 'hover:bg-slate-50')}
                      >
                        <span className={cn('truncate', on ? 'font-semibold text-slate-900' : 'font-medium text-slate-800', c.key === 'none' && 'text-amber-700')}>
                          {c.key === 'none' ? 'Kategoriyasiz' : expenseCategoryLabel(c.key)}
                          <span className="ml-1.5 text-xs font-normal text-slate-500 tabular-nums">{c.count} ta</span>
                        </span>
                        <span className="hidden sm:block h-1.5 rounded-full bg-slate-100 overflow-hidden" aria-hidden="true">
                          <span className="block h-full rounded-full bg-rose-400" style={{ width: `${pct}%` }} />
                        </span>
                        <span className="text-right font-medium text-slate-900 tabular-nums whitespace-nowrap">
                          {formatCurrency(c.sum)} <span className="text-xs font-normal text-slate-500">{pct}%</span>
                        </span>
                        <span className={cn('hidden sm:block text-right text-xs tabular-nums whitespace-nowrap', diff > 0 ? 'text-rose-600' : diff < 0 ? 'text-emerald-600' : 'text-slate-400')}>
                          {prev === 0 ? 'ötgan oy yöq' : `${diff > 0 ? '+' : diff < 0 ? '−' : ''}${formatCurrency(Math.abs(diff))}`}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}

          {/* Dual Table Layout (Kirim vs Chiqim) — yonma-yon faqat keng ekranda, aks holda "Amallar" ustuni yashirinib qoladi */}
          <div className="grid grid-cols-1 2xl:grid-cols-2 gap-3">
            {/* Kirim (Income) Table */}
            <section className={cn(BLOCK, 'overflow-hidden flex flex-col')}>
              <div className={cn(BLOCK_HEAD, 'flex items-center justify-between gap-3')}>
                <div className="min-w-0">
                  <h2 className={cn(BLOCK_TITLE, 'flex items-center gap-2')}>
                    <span className="w-2 h-2 rounded-full bg-emerald-500" aria-hidden="true" />
                    Kirim
                  </h2>
                  <p className="mt-0.5 text-sm text-slate-500 tabular-nums">
                    {incomeItems.length} ta{canSeeTotals && <> · Jami: <span className="text-emerald-600">{formatCurrency(totalIncome)}</span></>}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleOpenAddModal('income')}
                  aria-keyshortcuts="+"
                  className={ICON_BTN_RING}
                  title="Yangi kirim qöşiş"
                  aria-label="Yangi kirim qöşiş"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <div className="overflow-x-auto flex-1 max-h-[calc(560*var(--px))]">
                <table className="w-full text-sm text-left">
                  <thead className={THEAD}>
                    <tr>
                      <th className="px-4 h-10 w-12 text-center font-medium">№</th>
                      <th className="px-4 h-10 font-medium">Mijoz / ID</th>
                      <th className="px-4 h-10 text-right font-medium">Summa</th>
                      <th className="px-4 h-10 text-center font-medium">Vaqt</th>
                      <th className="px-4 h-10 w-20 text-center font-medium"><span className="sr-only">Amallar</span></th>
                    </tr>
                  </thead>
                  {incomeRows}
                </table>
              </div>
            </section>

            {/* Chiqim (Expense) Table */}
            <section className={cn(BLOCK, 'overflow-hidden flex flex-col')}>
              <div className={cn(BLOCK_HEAD, 'flex items-center justify-between gap-3')}>
                <div className="min-w-0">
                  <h2 className={cn(BLOCK_TITLE, 'flex items-center gap-2')}>
                    <span className="w-2 h-2 rounded-full bg-rose-500" aria-hidden="true" />
                    Çiqim
                  </h2>
                  <p className="mt-0.5 text-sm text-slate-500 tabular-nums">
                    {shownExpenseItems.length} ta{canSeeTotals && <> · Jami: <span className="text-rose-600">{formatCurrency(shownExpenseTotal)}</span></>}
                  </p>
                </div>
                <label className="ml-auto">
                  <span className="sr-only">Kategoriya böyiça filtr</span>
                  <select
                    value={expenseFilter}
                    onChange={(e) => setExpenseFilter(e.target.value as typeof expenseFilter)}
                    className="h-8 max-w-[11rem] pl-2.5 pr-7 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 outline-none focus:border-slate-400"
                  >
                    <option value="all">Barça kategoriyalar</option>
                    {EXPENSE_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{categoryName(c)}</option>)}
                    <option value="none">Kategoriyasiz</option>
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => handleOpenAddModal('expense')}
                  aria-keyshortcuts="-"
                  className={ICON_BTN_RING}
                  title="Yangi çiqim qöşiş"
                  aria-label="Yangi çiqim qöşiş"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <div className="overflow-x-auto flex-1 max-h-[calc(560*var(--px))]">
                <table className="w-full text-sm text-left">
                  <thead className={THEAD}>
                    <tr>
                      <th className="px-4 h-10 w-12 text-center font-medium">№</th>
                      <th className="px-4 h-10 font-medium">Xarajat nomi</th>
                      <th className="px-4 h-10 text-right font-medium">Summa</th>
                      <th className="px-4 h-10 text-center font-medium">Vaqt</th>
                      <th className="px-4 h-10 w-20 text-center font-medium"><span className="sr-only">Amallar</span></th>
                    </tr>
                  </thead>
                  {expenseRows}
                </table>
              </div>
            </section>
          </div>
        </div>
      )}
      </m.div>

      {/* Transaction Modal (Add / Edit) */}
      <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} contentClassName="max-w-lg overflow-hidden">
        {/* Kirim va Chiqim bir xil o'lchamda: almashtirganda oyna sakramaydi */}
        <div className="bg-white rounded-xl max-w-lg w-full overflow-hidden flex flex-col h-[min(760px,calc(90vh-2px))]">
          {/* Header */}
          <div className={cn(BLOCK_HEAD, 'flex items-center justify-between gap-3')}>
            <div className="min-w-0">
              <h3 className={BLOCK_TITLE}>
                {modalMode === 'edit'
                  ? "Amalni tahrirlaş"
                  : modalType === 'income'
                  ? "Yangi kirim qöşiş"
                  : "Yangi çiqim qöşiş"}
              </h3>
              <p className="mt-0.5 text-sm text-slate-500">
                {modalType === 'income'
                  ? "Kassa tuşumi va mijoz tölovi"
                  : "Kassa xarajatlari va çiqimlari"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              aria-label="Yopiş"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* noValidate: brauzerning (boshqa tildagi) pufakchalari o'rniga — oynadagi o'zbekcha xabar */}
          <form noValidate onSubmit={handleSubmitTransaction} className="flex-1 min-h-0 flex flex-col">
            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-5">
            {/* Type selector toggle (only in create mode) */}
            {modalMode === 'create' && (
              <div className="border-b border-slate-200">
                <div role="tablist" aria-label="Amal turi" className="flex gap-x-6 -mb-px">
                  {([
                    { key: 'income', label: 'Kirim', icon: TrendingUp },
                    { key: 'expense', label: 'Çiqim', icon: TrendingDown },
                  ] as const).map(opt => {
                    const Icon = opt.icon
                    const on = modalType === opt.key
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        role="tab"
                        aria-selected={on}
                        onClick={() => setModalType(opt.key)}
                        className={cn(
                          'relative h-10 inline-flex items-center gap-2 text-sm whitespace-nowrap transition-colors outline-none focus-visible:text-slate-900',
                          on ? 'text-slate-900 font-medium' : 'text-slate-500 hover:text-slate-800'
                        )}
                      >
                        <Icon className={cn('w-4 h-4', opt.key === 'income' ? 'text-emerald-600' : 'text-rose-600')} aria-hidden="true" />
                        {opt.label}
                        {on && <m.span layoutId="finance-modal-type-underline" className="absolute inset-x-0 -bottom-px h-0.5 bg-slate-900 rounded-full" />}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Sana (Date) */}
            <div>
              <label htmlFor="finance-form-date" className={LABEL}>
                Sana
              </label>
              <div className="flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <DateInput id="finance-form-date" value={formDate} onChange={setFormDate} required className={cn(INPUT, 'tabular-nums')} />
                </div>
                <button
                  type="button"
                  onClick={() => setFormDate(toInputDate())}
                  className={cn(BTN_SECONDARY, 'h-11 shrink-0')}
                >
                  Bugun
                </button>
              </div>
            </div>

            {/* Description / Client Field */}
            {modalType === 'income' ? (
              <div className="relative" ref={dropdownRef}>
                <label htmlFor="finance-form-client" className={LABEL}>
                  Mijoz (heşteg)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm" aria-hidden="true">
                    #
                  </span>
                  <input
                    id="finance-form-client"
                    type="text"
                    value={formDescription}
                    onFocus={() => setClientSearchOpen(true)}
                    onChange={e => {
                      setFormDescription(e.target.value)
                      setFormClientId(null)
                      setClientSearchOpen(true)
                    }}
                    placeholder="Mijoz nomi yoki heştegni yozing..."
                    required
                    className={cn(INPUT, 'pl-8')}
                  />
                </div>
                <p className="mt-1.5 text-xs text-slate-500">
                  {formClientId ? 'Mijoz biriktirildi — tölov uning buyurtmalariga taqsimlanadi.' : 'Röyxatdan tanlang: şunda tölov mijoz buyurtmalariga bogʻlanadi.'}
                </p>

                {/* Autocomplete Dropdown */}
                {clientSearchOpen && filteredClients.length > 0 && (
                  <div className="absolute left-0 right-0 top-[4.75rem] bg-white border border-slate-200 rounded-lg shadow-lg z-30 max-h-52 overflow-y-auto divide-y divide-slate-100">
                    {filteredClients.map(client => {
                      const displayCode = client.client_code || client.notes || `#${client.first_name || ''}`
                      const cleanCode = displayCode.startsWith('#') ? displayCode : `#${displayCode}`
                      return (
                        <button
                          key={client.id}
                          type="button"
                          onClick={() => {
                            setFormDescription(cleanCode)
                            setFormClientId(client.id)
                            setClientSearchOpen(false)
                          }}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 transition-colors flex items-center justify-between gap-2 text-sm"
                        >
                          <div className="flex items-center gap-2 truncate">
                            <Building className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                            <span className="text-slate-900 truncate">
                              {client.company_name || `${client.first_name || ''} ${client.last_name || ''}`.trim() || cleanCode}
                            </span>
                          </div>
                          <span className="text-xs text-slate-500 tabular-nums shrink-0">
                            {cleanCode}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-5">
                {/* Kategoriya — majburiy (topshiriq 2). Tavsif yozilganda, qo'lda tanlanmagan bo'lsa — taxmin qilinadi */}
                <div>
                  <span id="finance-form-category-label" className={LABEL}>Kategoriya</span>
                  <div role="radiogroup" aria-labelledby="finance-form-category-label" className="flex items-center gap-1.5 flex-wrap">
                    {EXPENSE_CATEGORIES.map((c) => {
                      const on = formCategory === c.key
                      return (
                        <button
                          key={c.key}
                          type="button"
                          role="radio"
                          aria-checked={on}
                          onClick={() => { categoryTouchedRef.current = true; setFormCategory(c.key) }}
                          className={cn(
                            'h-8 px-2.5 text-xs rounded-md transition-colors select-none',
                            on ? 'bg-slate-900 text-white' : 'ring-1 ring-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          )}
                        >
                          {categoryName(c)}
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div>
                  <label htmlFor="finance-form-expense" className={LABEL}>
                    Xarajat nomi / tavsifi
                  </label>
                  <input
                    id="finance-form-expense"
                    type="text"
                    value={formDescription}
                    onChange={e => {
                      const v = e.target.value
                      setFormDescription(v)
                      if (!categoryTouchedRef.current) setFormCategory(guessExpenseCategory(v))
                    }}
                    placeholder="Masalan: Non, Zinnur yandex, Arenda — dekabr..."
                    required
                    className={INPUT}
                  />
                </div>
              </div>
            )}

            {/* To'lov turi — kirim va chiqim uchun (Karta + naqd — faqat yangi kirimda) */}
            {(
              <div>
                <span className={LABEL}>Tölov turi</span>
                <div className="border-b border-slate-200">
                  <div role="tablist" aria-label="Tölov turi" className="flex gap-x-6 -mb-px">
                    {([
                      { key: 'card', label: 'Karta orqali', icon: CreditCard },
                      { key: 'cash', label: 'Naqd pul', icon: Banknote },
                      ...(modalMode === 'create' && modalType === 'income' ? [{ key: 'mixed', label: 'Karta + naqd', icon: Wallet }] as const : []),
                    ] as const).map(opt => {
                      const Icon = opt.icon
                      const on = paymentMethod === opt.key
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          role="tab"
                          aria-selected={on}
                          onClick={() => setPaymentMethod(opt.key)}
                          className={cn(
                            'relative h-10 inline-flex items-center gap-2 text-sm whitespace-nowrap transition-colors outline-none focus-visible:text-slate-900',
                            on ? 'text-slate-900 font-medium' : 'text-slate-500 hover:text-slate-800'
                          )}
                        >
                          <Icon className="w-4 h-4 text-slate-400" aria-hidden="true" />
                          {opt.label}
                          {on && <m.span layoutId="finance-payment-underline" className="absolute inset-x-0 -bottom-px h-0.5 bg-slate-900 rounded-full" />}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Summa (Amount) */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="finance-form-amount" className="block text-sm font-medium text-slate-800">
                  Summa (sömda)
                </label>
                {effectiveAmount > 0 && (
                  <span
                    className={cn(
                      "text-xs font-medium tabular-nums",
                      modalType === 'income' ? "text-emerald-600" : "text-rose-600"
                    )}
                  >
                    {modalType === 'income' ? '+' : '-'}{formatCurrency(effectiveAmount)}{isMixed ? ' jami' : ''}
                  </span>
                )}
              </div>
              {isMixed ? (
                // Aralash to'lov: karta va naqd qismlari — jami ulardan yig'iladi
                <div className="grid grid-cols-2 gap-3">
                  {([
                    { key: 'card', label: 'Karta', icon: CreditCard, value: cardPart, set: setCardPart },
                    { key: 'cash', label: 'Naqd', icon: Banknote, value: cashPart, set: setCashPart },
                  ] as const).map((f, i) => (
                    <div key={f.key}>
                      <label htmlFor={`finance-form-${f.key}`} className="flex items-center gap-1.5 text-xs font-medium text-slate-600 mb-1">
                        <f.icon className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" /> {f.label}
                      </label>
                      <input
                        id={`finance-form-${f.key}`}
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        autoFocus={i === 0}
                        value={groupDigits(f.value)}
                        onChange={e => f.set(parseDigits(e.target.value))}
                        placeholder="0"
                        className={cn(INPUT, 'tabular-nums font-medium')}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <input
                  id="finance-form-amount"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={groupDigits(formAmount)}
                  onChange={e => setFormAmount(parseDigits(e.target.value))}
                  placeholder="Masalan: 150 000"
                  required
                  className={cn(INPUT, 'tabular-nums font-medium')}
                />
              )}
            </div>

            {modalType === 'income' && formClientId && (
              <IncomeAllocations
                clientId={formClientId}
                expenseId={modalMode === 'edit' && editingItem ? editingItem.id : undefined}
                amount={effectiveAmount}
                onChange={(list, valid) => { allocRef.current = { list, valid } }}
              />
            )}

            </div>
            {modalError && (
              <p role="alert" className="shrink-0 mx-6 mt-3 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />{modalError}
              </p>
            )}
            {/* Action buttons — doim pastda */}
            <div className="shrink-0 flex items-center justify-end gap-2 px-6 py-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                disabled={isSubmitting}
                className={BTN_GHOST}
              >
                Bekor qiliş
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className={BTN_PRIMARY}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Saqlanmoqda...</span>
                  </>
                ) : (
                  <span>Saqlaş</span>
                )}
              </button>
            </div>
          </form>
        </div>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal isOpen={isDeleteModalOpen} onClose={() => setIsDeleteModalOpen(false)} contentClassName="max-w-md">
        <div className="bg-white rounded-xl p-6 max-w-md w-full space-y-5">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <h3 className={BLOCK_TITLE}>
                Amalni öçirişni tasdiqlaysizmi?
              </h3>
              <p className="text-sm text-slate-500">
                Uşbu amal öçirilsa, kassa hisob-kitobidan va tegişli statistikadan çiqarib taşlanadi.
              </p>
            </div>
          </div>

          {deletingItem && (
            <dl className="rounded-lg border border-slate-200 divide-y divide-slate-100 text-sm">
              <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                <dt className="text-slate-500">Turi</dt>
                <dd className={cn("font-medium", deletingItem.type === 'income' ? "text-emerald-600" : "text-rose-600")}>
                  {deletingItem.type === 'income' ? 'Kirim' : 'Çiqim'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                <dt className="text-slate-500">Tavsif / mijoz</dt>
                <dd className="font-medium text-slate-900 truncate max-w-[calc(220*var(--px))]">
                  {deletingItem.description}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                <dt className="text-slate-500">Summa</dt>
                <dd className="font-medium text-slate-900 tabular-nums">
                  {formatCurrency(deletingItem.amount)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                <dt className="text-slate-500">Sana</dt>
                <dd className="text-slate-700 tabular-nums">
                  {formatDisplayDate(deletingItem.date)}
                </dd>
              </div>
            </dl>
          )}

          {deleteError && (
            <p role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />{deleteError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsDeleteModalOpen(false)}
              disabled={isDeleting}
              className={BTN_GHOST}
            >
              Bekor qiliş
            </button>
            <button
              type="button"
              onClick={handleConfirmDelete}
              disabled={isDeleting}
              className={BTN_DANGER}
            >
              {isDeleting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Öçirilmoqda...</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                  <span>Öçiriş</span>
                </>
              )}
            </button>
          </div>
        </div>
      </Modal>
    </m.div>
    </MotionProvider>
  )
}
