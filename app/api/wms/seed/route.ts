import { NextResponse } from 'next/server'
import { serviceClient } from '@/lib/storage/access'
import { COVER_PAPERS, PAPERS } from '@/lib/orders/bookSpec'
import { dbError, wmsActor } from '@/lib/wms/server'

export const dynamic = 'force-dynamic'

/**
 * POST — buyurtma formasidagi qog'oz turlarini materiallar ro'yxatiga qo'shadi (kitob bosmaxonasi uchun tayyor ro'yxat).
 * Bor bo'lgani (spec_key yoki nomi bo'yicha) qayta qo'shilmaydi. Qoldiq 0 — keyin sanab kiritiladi.
 */
export async function POST() {
  const r = await wmsActor()
  if ('error' in r) return r.error
  const db = serviceClient()
  const { data: have, error } = await db.from('wms_items').select('name, spec_key')
  if (error) return dbError(error.message)
  const keys = new Set((have || []).map((i: any) => i.spec_key).filter(Boolean))
  const names = new Set((have || []).map((i: any) => String(i.name).toLowerCase()))
  const want = [
    ...PAPERS.map((p) => ({ name: p.label, category: 'Içki qoğoz', spec_key: `paper:${p.value}`, pack_name: 'paçka', pack_size: 500 })),
    ...COVER_PAPERS.map((p) => ({ name: `Muqova ${p.label}`, category: 'Muqova qoğozi', spec_key: `cover:${p.value}`, pack_name: null, pack_size: null })),
  ].filter((w) => !keys.has(w.spec_key) && !names.has(w.name.toLowerCase()))
  if (!want.length) return NextResponse.json({ added: 0 })
  const { error: insErr } = await db.from('wms_items').insert(want.map((w) => ({ ...w, unit: 'list', created_by: r.actor.employeeId })))
  if (insErr) return dbError(insErr.message)
  return NextResponse.json({ added: want.length })
}
