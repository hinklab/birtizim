import { NextResponse, type NextRequest } from 'next/server'
import { UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'
import { canUseLeads } from '@/lib/crm/leads'
import { getStageConfig } from '@/lib/crm/stageConfig'
import { getLeadForm } from '@/lib/crm/leadFormConfig'
import { debtOf } from '@/lib/finance/clientsSummary'

export const dynamic = 'force-dynamic'

// Mijoz kartasidagi "Sotuv tarixi": shu mijozga bog'langan lidlar (murojaatlar) va buyurtmalar.
// GET ?clientId= → { leads, orders, stages, leadForm, canOpenLeads }
// Kirish — mijozlar bazasini ko'radiganlar (app/(dashboard)/clients/layout.tsx bilan bir xil).

const ROLES = ['admin', 'manager', 'sales', 'accountant']

export async function GET(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!ROLES.includes((actor.role || '').toLowerCase())) return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 403 })
  const clientId = req.nextUrl.searchParams.get('clientId') || ''
  if (!UUID_RE.test(clientId)) return NextResponse.json({ error: 'clientId notöğri' }, { status: 400 })

  const db = serviceClient()
  const [leads, orders, stages, leadForm] = await Promise.all([
    db.from('leads')
      .select('id, created_at, source, stage, substage, result, archived_at, request, first_message, reason_note, order_id, reason:lead_reasons(label), assignee:employees!assigned_to(full_name)')
      .eq('client_id', clientId).order('created_at', { ascending: false }).limit(200),
    db.from('orders')
      .select('id, order_number, telegram_card_no, order_name, stage, status, total_amount, remaining_amount, remaining_paid, created_at')
      .eq('client_id', clientId).order('created_at', { ascending: false }).limit(200),
    getStageConfig(),
    getLeadForm(),
  ])
  if (leads.error) return NextResponse.json({ error: leads.error.message }, { status: 500 })
  if (orders.error) return NextResponse.json({ error: orders.error.message }, { status: 500 })

  return NextResponse.json({
    leads: (leads.data || []).map((l: any) => ({
      id: l.id, createdAt: l.created_at, source: l.source, stage: l.stage, substage: l.substage, won: l.result === 'won',
      archived: Boolean(l.archived_at), request: l.request || {}, message: l.first_message ? String(l.first_message).slice(0, 160) : null,
      reason: l.reason?.label || null, reasonNote: l.reason_note || null, assignee: l.assignee?.full_name || null, orderId: l.order_id || null,
    })),
    orders: (orders.data || []).map((o: any) => {
      const cancelled = o.stage === 'cancelled' || o.status === 'cancelled'
      return {
        id: o.id, label: String(o.telegram_card_no || o.order_number || ''), name: o.order_name || '', stage: o.stage, cancelled,
        total: Math.max(0, Number(o.total_amount) || 0), debt: cancelled ? 0 : debtOf(o), createdAt: o.created_at,
      }
    }),
    stages,
    leadForm,
    canOpenLeads: canUseLeads(actor),
  })
}
