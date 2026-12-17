import { NextResponse, type NextRequest } from 'next/server'
import { timed } from '@/lib/perf/serverTiming'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { BOARD_FILTER_IDS, normalizeEnabledFilters, normalizePrinterUsers } from '@/lib/mes/boardFilters'

export const dynamic = 'force-dynamic'

// Taxta filtrlari sozlamasi (lib/mes/boardFilters.ts). Bazada: crm_settings, kalit 'mes_filters':
//   enabled — xodimlarga ko'rinadigan filtrlar (yo'q bo'lsa — hammasi);
//   printerUsers — Riso / Epson filtrini ko'radigan bosmachilar (employees.id; kitob qo'shimchasi uchun).

const isAdmin = (role: unknown) => String(role || '').toLowerCase() === 'admin'

async function readValue() {
  const { data, error } = await serviceClient().from('crm_settings').select('value').eq('key', 'mes_filters').maybeSingle()
  if (error) throw new Error(error.message)
  return (data as { value?: unknown } | null)?.value
}

/** GET → { enabled, printerUsers, printers? } — printers (bosmachilar ro'yxati) faqat adminga */
async function handleGET() {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const value = await readValue()
    const out: Record<string, unknown> = { enabled: normalizeEnabledFilters(value), printerUsers: normalizePrinterUsers(value) }
    if (isAdmin(actor.role)) {
      const { data } = await serviceClient().from('employees').select('id, full_name')
        .eq('role', 'printer').eq('is_active', true).order('full_name')
      out.printers = (data || []).map((e: { id: string; full_name: string | null }) => ({ id: e.id, name: e.full_name || '—' }))
    }
    return NextResponse.json(out)
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Server xatosi' }, { status: 500 })
  }
}

/** POST { enabled?: [...], printerUsers?: [...] } — faqat admin; berilmagan qism o'zgarmaydi */
export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor || !isAdmin(actor.role)) return NextResponse.json({ error: 'Filtrlarni faqat admin sozlaydi' }, { status: 403 })
  const body = await req.json().catch(() => null)
  const hasEnabled = Array.isArray(body?.enabled)
  const hasPrinters = Array.isArray(body?.printerUsers)
  if (!hasEnabled && !hasPrinters) return NextResponse.json({ error: 'Röyxat kerak' }, { status: 400 })
  try {
    const prev = await readValue()
    const enabled = hasEnabled ? BOARD_FILTER_IDS.filter((id) => body.enabled.includes(id)) : normalizeEnabledFilters(prev)
    const printerUsers = hasPrinters ? normalizePrinterUsers(body) : normalizePrinterUsers(prev)
    const { error } = await serviceClient().from('crm_settings')
      .upsert({ key: 'mes_filters', value: { enabled, printerUsers }, updated_at: new Date().toISOString() })
    if (error) throw new Error(error.message)
    return NextResponse.json({ enabled, printerUsers })
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Server xatosi' }, { status: 500 })
  }
}

// Javobga server vaqti (Tizim 5, lib/perf/serverTiming.ts)
export const GET = timed(handleGET)
