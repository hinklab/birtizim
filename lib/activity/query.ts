import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { UUID_RE } from '@/lib/storage/access'

// Harakatlar tarixi so'rovi — /api/activity (filtr o'zgarganda) va Tarix sahifasi (birinchi ochilishda, serverda)
// bir xil hisobdan foydalanadi.

const KINDS: Record<string, string[]> = {
  track: ['track_start', 'track_done', 'track_reopen', 'issue', 'issue_clear'],
  stage: ['stage_move', 'design_ready', 'cancel', 'archive'],
  order: ['order_create', 'order_edit', 'spec_edit', 'order_delete'],
  file: ['file_upload', 'file_replace', 'file_copy', 'file_move', 'file_delete', 'file_upload_failed'],
  defect: ['defect'],
  finance: ['finance_create', 'finance_edit', 'finance_delete', 'debt_create', 'debt_pay', 'debt_delete', 'finance_lock', 'finance_unlock', 'cash_close'],
}
const PAGE = 80
const DATE = /^\d{4}-\d{2}-\d{2}$/

export type ActivityStaff = { id: string; name: string; role: string; active: boolean }
export type ActivityResult =
  | { ok: true; rows: any[]; more: boolean; staff?: ActivityStaff[] }
  | { ok: false; error: string; needsMigration: boolean }

/** Toshkent vaqti bo'yicha n kun oldingi sana (YYYY-MM-DD) — Tarixning odatiy oralig'i (oxirgi 7 kun) uchun */
export const tashkentDaysAgo = (n: number) => {
  const d = new Date(); d.setDate(d.getDate() - n)
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' })
}

/** p — from, to, actor, kind, q, before, order, withStaff (URLSearchParams kabi) */
export async function queryActivity(db: SupabaseClient, p: { get(name: string): string | null }): Promise<ActivityResult> {
  let query = db.from('activity_log').select('*').order('created_at', { ascending: false })
  const orderId = p.get('order') || ''
  if (UUID_RE.test(orderId)) {
    query = query.eq('order_id', orderId).limit(300)
  } else {
    const from = p.get('from') || ''
    const to = p.get('to') || ''
    if (DATE.test(from)) query = query.gte('created_at', new Date(`${from}T00:00:00+05:00`).toISOString())
    if (DATE.test(to)) {
      const end = new Date(`${to}T00:00:00+05:00`)
      end.setDate(end.getDate() + 1)
      query = query.lt('created_at', end.toISOString())
    }
    const actor = p.get('actor') || ''
    if (UUID_RE.test(actor)) query = query.eq('actor_id', actor)
    const kind = KINDS[p.get('kind') || '']
    if (kind) query = query.in('action', kind)
    // PostgREST "or" filtri — vergul/qavslar qidiruv matnidan olib tashlanadi
    const q = (p.get('q') || '').replace(/[,()*%]/g, ' ').trim().slice(0, 60)
    if (q) query = query.or(`order_number.ilike.*${q}*,client_label.ilike.*${q}*,book_name.ilike.*${q}*`)
    const before = p.get('before') || ''
    if (before && !isNaN(Date.parse(before))) query = query.lt('created_at', before)
    query = query.limit(PAGE + 1)
  }

  // Filtr uchun xodimlar ro'yxati — tarix bilan PARALLEL olinadi (ketma-ket emas)
  const withStaff = Boolean(p.get('withStaff'))
  const [{ data, error: dbErr }, staffRes] = await Promise.all([
    query,
    withStaff ? db.from('employees').select('id, full_name, role, is_active').order('full_name') : Promise.resolve({ data: null }),
  ])
  if (dbErr) {
    const missing = /activity_log|schema cache/.test(dbErr.message)
    return { ok: false, error: missing ? "Tarix hali ishga tushirilmagan: bazani yangilash kerak" : dbErr.message, needsMigration: missing }
  }
  const rows = (data || []) as any[]
  const more = !UUID_RE.test(orderId) && rows.length > PAGE
  const list = more ? rows.slice(0, PAGE) : rows
  const staffRows = (staffRes as { data: any[] | null }).data

  // "Kim ishladi" va brak ro'yxatidagi xodimlar ismi (yozuvda faqat id va son saqlanadi).
  // Xodimlar ro'yxati allaqachon olingan bo'lsa — qayta so'ralmaydi
  const ids = new Set<string>()
  for (const r of list) for (const w of (r.details?.workers || []) as { id: string }[]) if (UUID_RE.test(w?.id)) ids.add(w.id)
  let names = new Map<string, string>()
  if (staffRows) names = new Map(staffRows.map((e: any) => [e.id, e.full_name]))
  else if (ids.size) {
    const { data: emps } = await db.from('employees').select('id, full_name').in('id', Array.from(ids))
    names = new Map(((emps || []) as any[]).map((e) => [e.id, e.full_name]))
  }
  for (const r of list) {
    if (Array.isArray(r.details?.workers)) r.details.workers = r.details.workers.map((w: any) => ({ ...w, name: names.get(w.id) || '—' }))
  }

  return {
    ok: true,
    rows: list,
    more,
    staff: staffRows ? staffRows.map((e: any) => ({ id: e.id, name: e.full_name, role: e.role, active: e.is_active !== false })) : undefined,
  }
}
