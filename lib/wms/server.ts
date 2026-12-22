import 'server-only'
import { NextResponse } from 'next/server'
import { getFileActor, serviceClient, type FileActor } from '@/lib/storage/access'
import { parseNum, WMS_UNITS, type WmsItem } from '@/lib/wms/shared'
import { isSpecKey } from '@/lib/wms/bookNeeds'
import { isWarehousePosition } from '@/lib/wms/role'

// Ombor (WMS) server qismi. Omborni admin, menejer va omborchi yuritadi (ko'radi va yozadi).
// Qoldiq — wms_stock (jurnal yig'indisi), qo'lda saqlanmaydi (supabase/birtizim/14_wms.sql).

export type WmsActor = FileActor & { name: string; /** Xarid (pul) yoza oladi — Moliyaga kirishi bor: admin, menejer */ canBuy: boolean }

export async function wmsActor(): Promise<{ actor: WmsActor } | { error: NextResponse }> {
  const a = await getFileActor()
  if (!a) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  const boss = ['admin', 'manager'].includes((a.role || '').toLowerCase())
  let name = '', position = ''
  if (a.employeeId) {
    const { data } = await serviceClient().from('employees').select('full_name, position:employee_positions(name)').eq('id', a.employeeId).maybeSingle()
    name = String((data as { full_name?: string } | null)?.full_name || '')
    position = String((data as { position?: { name?: string } | null } | null)?.position?.name || '')
  }
  // Omborni admin, menejer va omborchi (lavozimi «Ombor…») yuritadi
  if (!boss && !isWarehousePosition(position)) {
    return { error: NextResponse.json({ error: 'Ombor faqat admin, menejer va omborçi uçun' }, { status: 403 }) }
  }
  return { actor: { ...a, name, canBuy: boss } }
}

export const bad = (error: string, status = 400) => NextResponse.json({ error }, { status })

/** Jadval hali yaratilmagan (SQL qo'llanmagan) — tushunarli xabar */
export function dbError(message: string) {
  const missing = /wms_|schema cache/.test(message)
  return bad(missing ? 'Baza hali yangilanmagan (ombor jadvallari yöq)' : message, missing ? 409 : 500)
}

export const ITEM_COLS = 'id, name, category, unit, pack_name, pack_size, min_qty, note, spec_key, archived_at'

export async function loadItems(opts: { ids?: string[] } = {}): Promise<{ items: WmsItem[] } | { error: string }> {
  const db = serviceClient()
  let q = db.from('wms_items').select(ITEM_COLS).order('category').order('name')
  if (opts.ids) q = q.in('id', opts.ids)
  let s = db.from('wms_stock').select('item_id, qty, avg_price, last_move_at')
  if (opts.ids) s = s.in('item_id', opts.ids)
  const [items, stock] = await Promise.all([q, s])
  if (items.error) return { error: items.error.message }
  if (stock.error) return { error: stock.error.message }
  const byItem = new Map((stock.data || []).map((r: any) => [r.item_id, r]))
  return {
    items: (items.data || []).map((i: any) => {
      const st: any = byItem.get(i.id)
      return {
        id: i.id, name: i.name, category: i.category || '', unit: i.unit,
        pack_name: i.pack_name, pack_size: i.pack_size == null ? null : Number(i.pack_size),
        min_qty: Number(i.min_qty) || 0, note: i.note || '', archived: Boolean(i.archived_at),
        spec_key: i.spec_key || null, reserved: 0,
        qty: st ? Number(st.qty) || 0 : 0,
        avg_price: st?.avg_price == null ? null : Number(st.avg_price),
        last_move_at: st?.last_move_at || null,
      }
    }),
  }
}

/** Material formasi: tekshirilgan maydonlar yoki xato matni */
export function readItemBody(body: any): { value: Record<string, unknown> } | { error: string } {
  const name = String(body?.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 120)
  if (name.length < 2) return { error: 'Material nomini kiriting' }
  const unit = String(body?.unit ?? 'dona')
  if (!(WMS_UNITS as readonly string[]).includes(unit)) return { error: 'Birlik notöğri' }
  const packSize = body?.pack_size === '' || body?.pack_size == null ? null : parseNum(body.pack_size)
  if (packSize != null && !(packSize > 0)) return { error: 'Öramdagi son 0 dan katta bölişi kerak' }
  const min = body?.min_qty === '' || body?.min_qty == null ? 0 : parseNum(body.min_qty)
  if (min == null || min < 0) return { error: 'Eng kam qoldiq notöğri' }
  return {
    value: {
      name, unit,
      category: String(body?.category ?? '').trim().replace(/\s+/g, ' ').slice(0, 60),
      pack_name: packSize ? (String(body?.pack_name ?? '').trim().slice(0, 30) || 'paçka') : null,
      pack_size: packSize,
      min_qty: min,
      note: String(body?.note ?? '').trim().slice(0, 500),
      // Kitob hisoblagichi uchun bog'lash; noma'lum qiymat — bog'lanmagan
      spec_key: isSpecKey(body?.spec_key) ? body.spec_key : null,
    },
  }
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Shu qog'oz boshqa (arxivlanmagan) materialga bog'langanmi — bog'langan bo'lsa o'sha material nomi */
export async function specKeyTaken(specKey: unknown, exceptId: string | null): Promise<string | null> {
  if (typeof specKey !== 'string' || !specKey) return null
  let q = serviceClient().from('wms_items').select('id, name').eq('spec_key', specKey).is('archived_at', null).limit(1)
  if (exceptId) q = q.neq('id', exceptId)
  const { data } = await q
  return ((data || [])[0] as { name?: string } | undefined)?.name ?? null
}
