export type UserRole = 'admin' | 'manager' | 'sales' | 'designer' | 'printer' | 'worker' | 'accountant' | 'uv'
export type OrderStage = 'reception' | 'design' | 'design_ready' | 'print' | 'cutting' | 'ready' | 'delivered' | 'cancelled'
export type OrderStatus = 'new' | 'design' | 'approval' | 'printing' | 'finishing' | 'ready' | 'delivering' | 'archived' | 'cancelled'
export type PaymentMethod = 'cash' | 'click' | 'payme' | 'transfer' | 'card' | 'mixed'
export type AttendanceStatus = 'present' | 'absent' | 'sick' | 'vacation' | 'holiday'
export type ClientStatus = 'active' | 'inactive' | 'vip' | 'blacklist'

export interface User {
  id: string
  full_name: string
  phone: string
  email: string
  role: UserRole
  monthly_salary: number
  hire_date: string
  is_active: boolean
}

export interface Client {
  id: string
  /** Hisoblangan (bazada emas): to'lanmagan qarz va avans — /api/finance/clients-summary */
  debt?: number
  credit?: number
  /** Hisoblangan: bekor qilinmagan buyurtmalar narxi jami (VIP bo'limi tartibi) */
  orders_sum?: number
  client_code?: string
  type: 'individual' | 'company'
  first_name?: string
  last_name?: string
  company_name?: string
  position?: string
  phone_primary: string
  phone_secondary?: string
  email?: string
  telegram_username?: string
  address?: string
  birthday?: string
  source?: string
  notes?: string
  total_orders: number
  total_spent: number
  last_order_date?: string
  status: ClientStatus
  assigned_manager_id?: string
  /** B2B (taşkilot, dökon) yoki B2C (şaxsiy xaridor) — buyurtma formasida avtomatik qo'yiladi */
  customer_segment?: 'b2b' | 'b2c' | null
  created_at: string
  updated_at?: string
}

export interface Order {
  id: string
  order_number: string
  tracking_code?: string
  stage?: OrderStage
  order_name?: string
  hashtags?: string[]
  client_id: string
  client?: Client
  manager_id: string
  designer_id?: string
  status: OrderStatus
  description?: string
  quantity?: number
  deadline?: string
  /** Shoshilinch buyurtmada aniq soat ("HH:MM:SS", Toshkent vaqti) */
  deadline_time?: string | null
  is_urgent: boolean
  delivery_type?: string
  delivery_address?: string
  delivery_cost?: number
  total_amount: number
  prepayment_amount: number
  prepayment_paid: boolean
  remaining_amount: number
  remaining_paid: boolean
  payment_method?: PaymentMethod
  internal_notes?: string
  created_at: string
  updated_at: string

  // BookFactory Telegram integration fields
  telegram_card_no?: string | null
  source_chat_id?: number | null
  source_message_id?: number | null
  tracks_expected?: string[]
  tracks_done?: string[]
  link_status?: 'waiting_link' | 'linked' | 'link_timeout' | null
  link_requested_at?: string | null
  linked_at?: string | null
  has_issue?: boolean
  issue_topic?: string | null

  // Kanban v2 (lib/orders/workflow.ts)
  intake_type?: 'pdf' | 'design' | null
  /** 'main' (asosiy yönaliş; 2026-12-10 gacha 'factory') | 'uv' (UV pechat, 2026-12-07) */
  line?: 'main' | 'uv' | null
  customer_segment?: 'b2b' | 'b2c' | null
  postpress_expected?: string[]
  postpress_done?: string[]

  // Printing workflow fields
  cover_printed_by?: string
  inner_printed_by?: string
  cover_printed_at?: string
  inner_printed_at?: string
  finishing_type?: string
  is_cut?: boolean
  is_bound?: boolean
  client_approval_status?: string
  client_revision_note?: string
  approval_files?: { name: string; url: string; type: string }[]
  order_items?: OrderItem[]
}

export interface OrderItem {
  id?: string
  order_id?: string
  name: string
  quantity: number
  unit_price?: number
  total_price?: number
  notes?: string | null
  /** Kitob texnik ko'rsatkichi (lib/orders/bookSpec.ts) — har bir kitob uchun */
  spec?: Record<string, unknown> | null
}


export interface Employee {
  id: string
  full_name: string
  position?: string
  role: string
  phone?: string
  email?: string
  base_salary?: number
  hire_date?: string
  status: string
  notes?: string
  created_at?: string
  auth_user_id?: string
}

export type Attendance = AttendanceRecord

export interface AttendanceRecord {
  id: string
  employee_id: string
  employee?: Employee
  date: string
  status: AttendanceStatus
  check_in?: string
  check_out?: string
  note?: string
}

export interface OrderHistory {
  id: string
  order_id: string
  from_status: string | null
  to_status: string
  changed_by?: string | null
  comment?: string | null
  created_at: string
  employee?: { full_name: string } | null
}


export interface DailyBilling {
  id: string
  date: string
  client_code: string | null
  client_id: string | null
  book_name: string
  quantity: number
  unit_price: number
  total_price: number
  notes?: string | null
  created_at?: string
  updated_at?: string
}
