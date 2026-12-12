import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, serviceClient, UUID_RE } from '@/lib/storage/access'
import { seesAllLeads } from '@/lib/crm/leads'
import { supervisorAccess } from '@/lib/crm/team'
import { currentMonth, loadSalesPlan, MONTH_RE, ROW_ID_RE, salesAnalytics } from '@/lib/crm/salesAnalytics'

export const dynamic = 'force-dynamic'

// CRM → Analitika (faqat admin), lib/crm/salesAnalytics.ts.
//   GET  ?month=YYYY-MM → savdo paneli
//   POST { month, total?: number|null } — kompaniya rejasi (null — menejerlar yig'indisi)
//   POST { month, employeeId, amount } — menejer rejasi (0 — o'chiriladi)

async function admin() {
  const actor = await getFileActor()
  return actor && seesAllLeads(actor) ? actor : null
}

export async function GET(req: NextRequest) {
  // Ko'rish: admin va call center rahbari (2026-12-12 — CRM rahbarga to'liq ko'rinadi). Rejani faqat admin o'zgartiradi
  const access = await supervisorAccess(await getFileActor())
  if (!access) return NextResponse.json({ error: 'Faqat admin yoki rahbar' }, { status: 403 })
  const month = req.nextUrl.searchParams.get('month') || currentMonth()
  if (!MONTH_RE.test(month)) return NextResponse.json({ error: 'Oy notöğri' }, { status: 400 })
  try {
    return NextResponse.json({ ...(await salesAnalytics(month)), canEdit: access.admin })
  } catch (e: any) {
    console.error('sales analytics:', e?.message || e)
    return NextResponse.json({ error: e?.message || String(e) }, { status: 500 })
  }
}

const MAX = 1e13
const money = (v: unknown) => {
  if (v === null || v === undefined || String(v).trim() === '') return 0
  const n = Math.round(Number(String(v).replace(/[\s,]/g, '')))
  return Number.isFinite(n) && n >= 0 && n < MAX ? n : NaN
}

export async function POST(req: NextRequest) {
  const actor = await admin()
  if (!actor) return NextResponse.json({ error: 'Faqat admin' }, { status: 403 })
  const body = await req.json().catch(() => null)
  const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
  const month = String(body?.month || '')
  if (!MONTH_RE.test(month)) return bad('Oy notöğri')

  const plan = await loadSalesPlan()
  const m = (plan.months[month] ||= { total: null, managers: {} })
  m.managers ||= {}
  if (body && 'employeeId' in body) {
    const id = String(body.employeeId || '')
    // Xodim yoki jamoa qatori (masalan «Alisher/Hafizullo», sinov operatori)
    if (!UUID_RE.test(id) && !(ROW_ID_RE.test(id) && plan.rows.some((r) => r.id === id))) return bad('Xodim notöğri')
    const amount = money(body.amount)
    if (Number.isNaN(amount)) return bad('Summa notöğri')
    if (amount) m.managers[id] = amount
    else delete m.managers[id]
  } else if (body && 'total' in body) {
    const total = money(body.total)
    if (Number.isNaN(total)) return bad('Summa notöğri')
    m.total = total || null
  } else return bad('Nima saqlanishi körsatilmagan')

  const { error } = await serviceClient().from('crm_settings')
    .upsert({ key: 'sales_plan', value: plan, updated_at: new Date().toISOString(), updated_by: actor.employeeId })
  if (error) return bad(error.message, 500)
  return NextResponse.json({ ok: true })
}
