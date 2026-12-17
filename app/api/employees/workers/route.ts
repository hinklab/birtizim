import { NextResponse, type NextRequest } from 'next/server'
import { timed } from '@/lib/perf/serverTiming'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { SHOP_FLOOR_ROLES, allowedWorkers } from '@/lib/kpi/workers'

export const dynamic = 'force-dynamic'

/**
 * GET [?track=…] — "Kim ishladi?" oynasi uchun faol xodimlar (ism va lavozim). Tizimga kirgan har bir xodim uchun.
 *  • track berilsa va shu ishga xodimlar biriktirilgan bo'lsa (Sozlamalar → KPI) — faqat o'shalar;
 *  • aks holda — hamma seh xodimlari (pechatnik va ishchi).
 * Telefon, login kabi maxfiy maydonlar qaytarilmaydi.
 */
async function handleGET(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const db = serviceClient()
  const track = req.nextUrl.searchParams.get('track') || ''
  const only = track ? await allowedWorkers(db, track) : null

  let q = db
    .from('employees')
    .select('id, full_name, role, position:employee_positions(name)')
    .eq('is_active', true)
    .order('full_name')
  q = only ? q.in('id', only) : q.in('role', SHOP_FLOOR_ROLES)
  const { data, error } = await q
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const workers = (data || []).map((e: any) => ({
    id: e.id as string,
    full_name: e.full_name as string,
    position: (Array.isArray(e.position) ? e.position[0]?.name : e.position?.name) || null,
    role: e.role as string,
  }))
  return NextResponse.json({ workers, me: actor.employeeId })
}

// Javobga server vaqti (Tizim 5, lib/perf/serverTiming.ts)
export const GET = timed(handleGET)
