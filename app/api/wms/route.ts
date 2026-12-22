import { NextResponse } from 'next/server'
import { dbError, loadItems, wmsActor } from '@/lib/wms/server'
import { loadNeeds } from '@/lib/wms/needs'

export const dynamic = 'force-dynamic'

/** GET — materiallar ro'yxati: qoldiq va faol buyurtmalarga band qilingani (arxivdagilar ham — brauzer o'zi yashiradi) */
export async function GET() {
  const r = await wmsActor()
  if ('error' in r) return r.error
  const [res, needs] = await Promise.all([loadItems(), loadNeeds()])
  if ('error' in res) return dbError(res.error)
  // Band hisobi ishlamasa (masalan, baza hali yangilanmagan) — ro'yxat baribir ochiladi, band 0
  if (!('error' in needs)) for (const i of res.items) i.reserved = needs.reserved.get(i.id) || 0
  return NextResponse.json({ items: res.items, canBuy: r.actor.canBuy, needsError: 'error' in needs ? needs.error : null })
}
