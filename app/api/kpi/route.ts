import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { monthSummary } from '@/lib/kpi/summary'
import { BONUS_TRACK, READY_BONUS } from '@/lib/kpi/award'

export const dynamic = 'force-dynamic'

// KPI 2-qadam (sinov davri): ball jadvali va xodimlar bo'yicha natija — FAQAT admin ko'radi va tahrirlaydi.

// Begovka — faqat ruchnoy stavka (work_logs.rate_key)
// Bosma PDF / Muqova; bosmadan keyingi jarayon (ish oqimi tartibida)
const TRACKS = ['pechat', 'muqova', 'rezka1', 'tikish', 'laminatsiya', 'begovka_ruchnoy', 'termokley', 'prujina', 'rezka', 'qadoqlash', 'yetkazish'] as const
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MODES = ['flat', 'per16', 'per100', 'per100thin', 'tiers'] as const

async function adminOnly() {
  const actor = await getFileActor()
  if (!actor) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  if ((actor.role || '').toLowerCase() !== 'admin') return { error: NextResponse.json({ error: "KPI faqat admin uçun" }, { status: 403 }) }
  return { actor }
}

/** GET ?month=YYYY-MM — jadval va xodimlar bo'yicha oy natijasi (Oxirgi ishlar ro'yxati olib tashlandi, egasi 14.12) */
export async function GET(req: NextRequest) {
  const { error } = await adminOnly()
  if (error) return error
  const db = serviceClient()

  const m = /^\d{4}-\d{2}$/.test(req.nextUrl.searchParams.get('month') || '')
    ? req.nextUrl.searchParams.get('month')!
    : new Date().toISOString().slice(0, 7)
  const [rates, emps, bonusRow] = await Promise.all([
    db.from('kpi_rates').select('*').order('track'),
    db.from('employees').select('id, full_name, role, is_active'),
    db.from('kpi_rates').select('setup_points').eq('track', BONUS_TRACK).maybeSingle(),
  ])
  if (rates.error) {
    const missing = /kpi_rates|schema cache/.test(rates.error.message)
    return NextResponse.json({ error: missing ? "Baza hali yangilanmagan (KPI jadvali yöq)" : rates.error.message, needsMigration: missing }, { status: missing ? 409 : 500 })
  }

  const names = new Map((emps.data || []).map((e) => [e.id, e.full_name as string]))
  const summary = await monthSummary(db, m, names)

  return NextResponse.json({
    month: m,
    // Ish oqimi tartibida
    rates: (rates.data || [])
      .filter((x: any) => (TRACKS as readonly string[]).includes(x.track))
      .map((x: any) => ({ track: x.track, label: x.label, setup_points: x.setup_points, per_copy: x.per_copy, mode: x.mode, tiers: x.tiers, updated_at: x.updated_at, workers: x.workers ?? null }))
      .sort((x: any, y: any) => TRACKS.indexOf(x.track) - TRACKS.indexOf(y.track)),
    // "Kimlar bajaradi" tanlovi uchun — faol seh xodimlari
    staff: (emps.data || []).filter((e: any) => e.is_active && ['printer', 'worker'].includes(e.role)).map((e: any) => ({ id: e.id, name: e.full_name }))
      .sort((a: any, b: any) => String(a.name).localeCompare(String(b.name))),
    summary,
    // Tayyor bonusi: jadvalda qator yöq bölsa — avvalgi qiymat (kodda)
    bonus: bonusRow.data ? Number(bonusRow.data.setup_points) : READY_BONUS,
  })
}

/** PUT { rates: [{ track, setup_points, per_copy, mode, tiers }] } — jadvalni saqlash */
export async function PUT(req: NextRequest) {
  const { actor, error } = await adminOnly()
  if (error) return error
  let body: any
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Notöğri JSON' }, { status: 400 }) }
  const list = Array.isArray(body?.rates) ? body.rates : []
  if (!list.length) return NextResponse.json({ error: "Jadval böş" }, { status: 400 })

  const db = serviceClient()
  for (const r of list) {
    if (!(TRACKS as readonly string[]).includes(r?.track)) return NextResponse.json({ error: `Nomaʼlum jarayon: ${r?.track}` }, { status: 400 })
    const mode = (MODES as readonly string[]).includes(r.mode) ? r.mode : 'flat'
    const setup = Number(r.setup_points)
    const per = Number(r.per_copy)
    if (!(setup >= 0 && setup <= 1000) || !(per >= 0 && per <= 1000)) return NextResponse.json({ error: "Ball 0 dan 1000 gaça bölishi kerak" }, { status: 400 })
    let tiers: { upto: number | null; rate: number }[] | null = null
    if (mode === 'tiers') {
      tiers = (Array.isArray(r.tiers) ? r.tiers : [])
        .map((t: any) => ({ upto: t?.upto === null || t?.upto === '' || t?.upto === undefined ? null : Math.round(Number(t.upto)), rate: Number(t?.rate) }))
        .filter((t: any) => t.rate >= 0 && t.rate <= 1000 && (t.upto === null || t.upto > 0))
      if (!tiers!.length) return NextResponse.json({ error: "Qalinlik pogʻonalarini kiriting" }, { status: 400 })
    }
    // Kimlar bajaradi: bo'sh ro'yxat — hamma seh xodimlari (null)
    const workers = Array.isArray(r.workers) ? r.workers.map(String).filter((x: string) => UUID.test(x)).slice(0, 50) : undefined
    const { error: upErr } = await db.from('kpi_rates').update({
      setup_points: setup, per_copy: per, mode, tiers, updated_at: new Date().toISOString(), updated_by: actor!.employeeId,
      ...(workers !== undefined ? { workers: workers.length ? workers : null } : {}),
    }).eq('track', r.track)
    if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 })
  }
  // Tayyor bonusi (kpi_rates, track = 'bonus'): qator yöq bölsa — birinçi saqlaşda yaratiladi (company_id ni baza qöyadi)
  if (body?.bonus !== undefined) {
    const b = Number(body.bonus)
    if (!(b >= 0 && b <= 100)) return NextResponse.json({ error: 'Tayyor bonusi 0 dan 100 gaça bölishi kerak' }, { status: 400 })
    const patch = { setup_points: b, per_copy: 0, mode: 'flat', tiers: null, updated_at: new Date().toISOString(), updated_by: actor!.employeeId }
    const { data: upd, error: bErr } = await db.from('kpi_rates').update(patch).eq('track', BONUS_TRACK).select('track')
    if (bErr) return NextResponse.json({ error: bErr.message }, { status: 500 })
    if (!upd?.length) {
      const { error: insErr } = await db.from('kpi_rates').insert({ track: BONUS_TRACK, label: 'Tayyor bonusi', ...patch })
      if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 })
    }
  }
  return NextResponse.json({ ok: true })
}
