import type { SupabaseClient } from '@supabase/supabase-js'
import { hasExternalCover } from '@/lib/orders/externalCover'
import { hasFeature } from '@/lib/company/features'

/**
 * Kanban taxtasi uchun buyurtmalar — serverda (birinchi yuklash) va brauzerda (yangilash) bir xil so'rov.
 * Muqova kichik rasmi (order_files, kind 'preview', eng yangisi) shu so'rovning ichida keladi —
 * alohida /api/files/previews so'rovi kerak emas.
 */
export const BOARD_ORDERS_SELECT =
  '*, client:clients(id, client_code, first_name, last_name, company_name, type, phone_primary, telegram_username), ' +
  'order_items(*), previews:order_files(id, uploaded_at), inner:order_files(id, uploaded_at), pdfs:order_files(id, file_name, size_bytes), corel:order_files(id), ' +
  'issue_log:order_history(comment, created_at), ' +
  // Muqova sifatida rasm yuklangan — muqova boshqa joyda chiqadi (lib/orders/externalCover.ts)
  'cover_imgs:order_files(id), ' +
  // Buyurtmani kim yozgan (menejer, asoşçi yoki "Admin paneli") — kartada körsatiladi
  'creator:employees!manager_id(full_name, role)'

export function boardOrdersQuery(supabase: SupabaseClient) {
  return supabase
    .from('orders')
    .select(BOARD_ORDERS_SELECT)
    .not('stage', 'in', '("cancelled","delivered")')
    .neq('status', 'archived')
    .neq('status', 'cancelled')
    .eq('previews.kind', 'preview')
    .is('previews.deleted_at', null)
    // Tiniq (1600 px) rasm faqat dizayner kartasi uchun — Kanbanga kichigi yetadi
    .not('previews.file_name', 'like', '%-preview-hd.jpg')
    .not('previews.file_name', 'like', '%-page1.jpg')
    .is('previews.deleted_at', null)
    .order('created_at', { ascending: false })
    .order('uploaded_at', { referencedTable: 'previews', ascending: false })
    .limit(1, { referencedTable: 'previews' })
    // Ichki blok (PDF) 1-betining rasmi — Bosma PDF, 1-qirqiş, Tikiş kartalari uchun
    .eq('inner.kind', 'preview')
    .like('inner.file_name', '%-page1.jpg')
    .is('inner.deleted_at', null)
    .order('uploaded_at', { referencedTable: 'inner', ascending: false })
    .limit(1, { referencedTable: 'inner' })
    // Eng yangi ichki blok PDF — rasmi hali yo'q eski buyurtmalar uchun rasm yasashda
    .eq('pdfs.kind', 'pdf')
    .eq('pdfs.status', 'uploaded')
    .is('pdfs.deleted_at', null)
    .order('uploaded_at', { referencedTable: 'pdfs', ascending: false })
    .limit(1, { referencedTable: 'pdfs' })
    // Corel (.cdr) fayli bormi — bosmaga o'tishni Kanbanning o'zida (serverga bormasdan) to'xtatish uchun
    .ilike('corel.file_name', '%.cdr')
    .neq('corel.kind', 'chat') // dizayn chatidagi .cdr (mijoz namunasi) — tayyor muqova emas
    // Server bilan bir xil: o'chirilgan yoki yuklanishi tugamagan .cdr hisobga olinmaydi
    .eq('corel.status', 'uploaded')
    .is('corel.deleted_at', null)
    .limit(1, { referencedTable: 'corel' })
    // Muqova rasm (png/jpg) — "muqova tashqarida chiqadi" belgisi
    .eq('cover_imgs.kind', 'cover')
    .eq('cover_imgs.status', 'uploaded')
    .is('cover_imgs.deleted_at', null)
    .like('cover_imgs.content_type', 'image/%')
    .limit(1, { referencedTable: 'cover_imgs' })
    // "Muammo bor" izohi — eng oxirgisi (kartada ko'rsatiladi)
    .eq('issue_log.to_status', 'issue')
    .order('created_at', { referencedTable: 'issue_log', ascending: false })
    .limit(1, { referencedTable: 'issue_log' })
}

/** "[pechat] PDF xira" → "PDF xira" (izoh boshidagi ish nomini olib tashlaydi) */
export function issueNoteText(comment: string | null | undefined) {
  return (comment || '').replace(/^\[[^\]]+\]\s*/, '')
}

/** Bosmaga (va undan keyingi bosqichlarga) o'tish uchun Corel (.cdr) fayli shart bo'lgan bosqichlar */
const PRE_PRINT = new Set(['reception', 'design', 'design_ready'])
const AFTER_PRINT = new Set(['print', 'cutting', 'ready', 'delivered'])
/** true — buyurtma shu bosqichga Corel fayli yo'qligi sababli o'ta olmaydi (server ham xuddi shunday tekshiradi) */
// Muqovasi tashqarida chiqadigan (rasm yuklangan) buyurtmaga .cdr shart emas
export function blockedByCorel(order: { stage?: string | null; corel?: unknown[] | null; cover_imgs?: unknown[] | null }, fromStage: string | null | undefined, toStage: string) {
  // Kitob buyurtmalari qo'shimchasi yo'q kompaniyada muqova yo'q — shart ishlamaydi
  if (!hasFeature('mes_books')) return false
  return PRE_PRINT.has(fromStage || order.stage || 'reception') && AFTER_PRINT.has(toStage) && !(order.corel && order.corel.length > 0) && !hasExternalCover(order)
}

/** Buyurtmalardan "orderId → ichki blok 1-bet rasmi fayl id" xaritasi */
export function innerPreviewsFromOrders(orders: { id: string; inner?: { id: string }[] | null }[]): Record<string, string> {
  const map: Record<string, string> = {}
  for (const o of orders) {
    const p = o.inner?.[0]
    if (p) map[o.id] = p.id
  }
  return map
}

/** Buyurtmalardan "orderId → muqova rasmi fayl id" xaritasi */
export function previewsFromOrders(orders: { id: string; previews?: { id: string }[] | null }[]): Record<string, string> {
  const map: Record<string, string> = {}
  for (const o of orders) {
    const p = o.previews?.[0]
    if (p) map[o.id] = p.id
  }
  return map
}
