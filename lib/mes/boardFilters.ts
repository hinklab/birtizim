// Ishlab chiqarish taxtasining qo'shimcha filtrlari (2026-12-11): muddat, menejer, to'lov, muammo.
// Qaysi filtrlar taxtada ko'rinishini admin tanlaydi (crm_settings, kalit 'mes_filters');
// xodimning tanlovi brauzerida eslab qolinadi (usePersistentState 'kanban.filters').

export const BOARD_FILTER_IDS = ['deadline', 'manager', 'payment', 'issue'] as const
export type BoardFilterId = (typeof BOARD_FILTER_IDS)[number]

export const BOARD_FILTER_NAMES: Record<BoardFilterId, string> = {
  deadline: 'Muddat',
  manager: 'Menejer',
  payment: 'Tölov',
  issue: 'Muammo bor',
}

export const DEADLINE_OPTIONS = [
  ['overdue', 'Kechikkan'],
  ['today', 'Bugun'],
  ['tomorrow', 'Ertaga'],
  ['week', 'Şu hafta (7 kun)'],
  ['urgent', 'Şoşilinç'],
] as const
export type DeadlineFilter = (typeof DEADLINE_OPTIONS)[number][0]

export const PAYMENT_OPTIONS = [
  ['unpaid', 'Hali tölanmagan'],
  ['debt', 'Qarz qoldi'],
  ['paid', 'Töliq tölangan'],
] as const
export type PaymentFilter = (typeof PAYMENT_OPTIONS)[number][0]

export interface BoardFilterValue {
  deadline: DeadlineFilter | null
  /** orders.manager_id */
  manager: string | null
  payment: PaymentFilter | null
  issue: boolean
}
export const EMPTY_BOARD_FILTER: BoardFilterValue = { deadline: null, manager: null, payment: null, issue: false }

const has = <T extends readonly (readonly [string, string])[]>(opts: T, v: unknown) => opts.some(([k]) => k === v)

/** Brauzer xotirasidan o'qilgan qiymat to'g'rimi */
export function isBoardFilterValue(v: unknown): v is BoardFilterValue {
  if (!v || typeof v !== 'object') return false
  const x = v as Record<string, unknown>
  return (x.deadline === null || has(DEADLINE_OPTIONS, x.deadline))
    && (x.manager === null || typeof x.manager === 'string')
    && (x.payment === null || has(PAYMENT_OPTIONS, x.payment))
    && typeof x.issue === 'boolean'
}

/** Admin sozlamasi: taxtada ko'rinadigan filtrlar (yo'q bo'lsa — hammasi) */
export function normalizeEnabledFilters(raw: unknown): BoardFilterId[] {
  const list = (raw && typeof raw === 'object' ? (raw as { enabled?: unknown }).enabled : undefined)
  if (!Array.isArray(list)) return [...BOARD_FILTER_IDS]
  return BOARD_FILTER_IDS.filter((id) => list.includes(id))
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Riso / Epson filtrini ko'radigan bosmachilar (employees.id) — admin tanlaydi; 'mes_filters'.printerUsers */
export function normalizePrinterUsers(raw: unknown): string[] {
  const list = (raw && typeof raw === 'object' ? (raw as { printerUsers?: unknown }).printerUsers : undefined)
  if (!Array.isArray(list)) return []
  return Array.from(new Set(list.filter((x): x is string => typeof x === 'string' && UUID.test(x)))).slice(0, 100)
}

/** Faqat yoqilgan filtrlar hisobga olinadi (admin o'chirgan filtr xodimda eslab qolingan bo'lsa ham ishlamaydi) */
export function activeFilter(v: BoardFilterValue, enabled: readonly BoardFilterId[]): BoardFilterValue {
  const on = (id: BoardFilterId) => enabled.includes(id)
  return {
    deadline: on('deadline') ? v.deadline : null,
    manager: on('manager') ? v.manager : null,
    payment: on('payment') ? v.payment : null,
    issue: on('issue') ? v.issue : false,
  }
}

export const activeCount = (v: BoardFilterValue) =>
  (v.deadline ? 1 : 0) + (v.manager ? 1 : 0) + (v.payment ? 1 : 0) + (v.issue ? 1 : 0)

// Toshkent sanasi 'YYYY-MM-DD' (taxta qaysi soat mintaqasida ochilmasin)
const TZ = 5 * 3600_000
const dayOf = (ms: number) => new Date(ms + TZ).toISOString().slice(0, 10)

type FilterOrder = {
  deadline?: string | null
  is_urgent?: boolean | null
  manager_id?: string | null
  has_issue?: boolean | null
  total_amount?: number | null
  prepayment_paid?: boolean | null
  remaining_amount?: number | null
  remaining_paid?: boolean | null
}

/** Qolgan qarz (lib/finance/clientsSummary.ts debtOf bilan bir xil) */
const debtOf = (o: FilterOrder) => (o.remaining_paid ? 0 : Math.max(0, Number(o.remaining_amount ?? o.total_amount) || 0))

export function matchesBoardFilter(o: FilterOrder, f: BoardFilterValue, now = Date.now()): boolean {
  if (f.issue && !o.has_issue) return false
  if (f.manager && o.manager_id !== f.manager) return false
  if (f.payment) {
    const debt = debtOf(o)
    if (f.payment === 'debt' && debt <= 0) return false
    if (f.payment === 'paid' && !(debt <= 0 && (Number(o.total_amount) || 0) > 0)) return false
    // Hech narsa to'lanmagan: oldindan to'lov ham, qolgani ham
    if (f.payment === 'unpaid' && (o.prepayment_paid || o.remaining_paid)) return false
  }
  if (f.deadline) {
    if (f.deadline === 'urgent') return Boolean(o.is_urgent)
    const d = o.deadline ? String(o.deadline).slice(0, 10) : ''
    if (!d) return false
    const today = dayOf(now)
    if (f.deadline === 'overdue') return d < today
    if (f.deadline === 'today') return d === today
    if (f.deadline === 'tomorrow') return d === dayOf(now + 86_400_000)
    if (f.deadline === 'week') return d >= today && d <= dayOf(now + 6 * 86_400_000)
  }
  return true
}
