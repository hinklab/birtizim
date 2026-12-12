import { getFinanceActor } from '@/lib/crm/team'
import { NextResponse } from 'next/server'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { loadOpeningBalances } from '@/lib/finance/openingBalances'

export const dynamic = 'force-dynamic'

// Mijozlarning boshlang'ich qoldig'i (oldingi oylardan) — Moliya → Qarzlar uchun.
// GET → { balances: [{ id, client_id, amount, as_of, note, paid, remaining, credit, client }] }
// Yozuvlar hozircha SQL orqali kiritiladi (izoh bilan, masalan "2026-yil okt/noy qoldiq").

const ROLES = ['admin', 'manager', 'accountant']

export async function GET() {
  const actor = await getFinanceActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!ROLES.includes((actor.role || '').toLowerCase())) return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 403 })

  const db = serviceClient()
  let balances
  try {
    balances = await loadOpeningBalances(db)
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Xato' }, { status: 500 })
  }
  const ids = Array.from(new Set(balances.map((b) => b.client_id)))
  const clients = new Map<string, unknown>()
  if (ids.length) {
    const { data, error } = await db.from('clients').select('id, client_code, first_name, last_name, company_name, phone_primary').in('id', ids)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    for (const c of data || []) clients.set(c.id as string, c)
  }
  return NextResponse.json({ balances: balances.map((b) => ({ ...b, client: clients.get(b.client_id) ?? null })) })
}
