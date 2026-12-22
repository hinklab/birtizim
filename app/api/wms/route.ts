import { NextResponse } from 'next/server'
import { dbError, loadItems, wmsActor } from '@/lib/wms/server'

export const dynamic = 'force-dynamic'

/** GET — materiallar ro'yxati qoldig'i bilan (arxivdagilar ham — brauzer o'zi yashiradi) */
export async function GET() {
  const r = await wmsActor()
  if ('error' in r) return r.error
  const res = await loadItems()
  if ('error' in res) return dbError(res.error)
  return NextResponse.json({ items: res.items })
}
