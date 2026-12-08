import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, runAsCompany, systemClient } from '@/lib/storage/access'
import { cronAuthorized } from '@/lib/crm/tickAuth'
import { seesAllLeads } from '@/lib/crm/leads'
import { alignToWork, tashkentDateOf } from '@/lib/crm/obligations'
import {
  employeesOffOn, loadControlLeads, loadPenaltySettings, planPenalties, planReminders, recordPenalties, sendReminders,
} from '@/lib/crm/control'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

/**
 * CRM nazorati (docs/REJA-CRM-nazorat.md), hisob-kitob — lib/crm/control.ts:
 *   POST — Supabase pg_cron har 5 daqiqada (ish vaqtida) çaqiradi: `Authorization: Bearer <CRM_TICK_SECRET>`.
 *          1) vaqti kelgan eslatmalar (bir marta); 2) qoidabuzarlik va kunlik jarima (eslatmadan keyin, sinov rejimida — ushlanmaydi).
 *   GET  — admin uçun SINOV: nima yuborilişi va qanday jarima yozilişini körsatadi, hech narsa yozmaydi.
 */

/** Admin: sinov — nima bo'lardi (yozmaydi, yubormaydi) */
export async function GET() {
  const actor = await getFileActor()
  if (!actor || !seesAllLeads(actor)) return NextResponse.json({ error: 'Faqat admin' }, { status: 403 })
  const now = Date.now()
  const [leads, settings, off] = await Promise.all([loadControlLeads(), loadPenaltySettings(), employeesOffOn(tashkentDateOf(now))])
  const reminders = planReminders(leads, now)
  let penalties: unknown = null
  try { penalties = await planPenalties(leads, now, settings, off) } catch (e: any) { penalties = `hisoblanmadi: ${e?.message || e}` }
  return NextResponse.json({
    dry: true, now: new Date(now).toISOString(), workTime: alignToWork(now) === now, settings, off: Array.from(off),
    reminders, penalties,
  })
}

export async function POST(req: NextRequest) {
  if (!(await cronAuthorized(req.headers.get('authorization')))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const now = Date.now()
  // Ish vaqtidan taşqari — hech narsa (pg_cron jadvali ham faqat ish vaqtida, bu — qo'şimça himoya)
  if (alignToWork(now) !== now) return NextResponse.json({ ok: true, skipped: 'ish vaqti emas' })
  // Har faol kompaniya alohida: o'z lidlari, sozlamasi va xodimlari bilan (kompaniyalar aralashmaydi)
  const { data: companies, error: cErr } = await systemClient().from('companies').select('id, slug').eq('status', 'active')
  if (cErr) return NextResponse.json({ error: cErr.message }, { status: 500 })
  const result: Record<string, unknown> = {}
  let failed = false
  for (const c of (companies || []) as { id: string; slug: string }[]) {
    result[c.slug] = await runAsCompany(c.id, async () => {
      try {
        const [leads, settings, off] = await Promise.all([loadControlLeads(), loadPenaltySettings(), employeesOffOn(tashkentDateOf(now))])
        // Tartib muhim: avval eslatma (jarima faqat eslatma yuborilgan majburiyatga yoziladi)
        const reminders = await sendReminders(planReminders(leads, now), off)
        const penalties = await recordPenalties(await planPenalties(leads, now, settings, off), settings)
        return { ok: true, ...reminders, ...penalties }
      } catch (e: any) {
        failed = true
        console.error(`crm tick (${c.slug}):`, e?.message || e)
        return { error: e?.message || String(e) }
      }
    })
  }
  return NextResponse.json({ ok: !failed, companies: result }, { status: failed ? 500 : 200 })
}
