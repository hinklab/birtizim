import { NextRequest, NextResponse } from 'next/server'
import { createClient as createServerClient } from '@/lib/supabase/server'
import { createClient as createAdminClient } from '@supabase/supabase-js'

// Xodimning şaxsiy sozlamalari — profilga (user_metadata) saqlanadi: boşqa kompyuter yoki telefondan kirganda ham şu.
//   print_printers — Kanbandagi Bosma bosqiçi filtri: ['riso'] | ['epson'] | ['riso','epson'] (kamida bittasi)

export type PrinterKey = 'riso' | 'epson'
const PRINTER_KEYS: readonly PrinterKey[] = ['riso', 'epson']

function admin() {
  return createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
}

function cleanPrinters(v: unknown): PrinterKey[] | null {
  if (!Array.isArray(v)) return null
  const list = PRINTER_KEYS.filter((k) => v.includes(k))
  return list.length > 0 ? list : null
}

export async function GET() {
  const { data: { user } } = await (await createServerClient()).auth.getUser()
  if (!user) return NextResponse.json({ error: 'Avtorizatsiyadan ötilmagan' }, { status: 401 })
  const printPrinters = cleanPrinters((user.user_metadata || {}).print_printers) || [...PRINTER_KEYS]
  return NextResponse.json({ printPrinters })
}

/** PATCH { printPrinters: ('riso' | 'epson')[] } — kamida bittasi majburiy */
export async function PATCH(req: NextRequest) {
  const { data: { user } } = await (await createServerClient()).auth.getUser()
  if (!user) return NextResponse.json({ error: 'Avtorizatsiyadan ötilmagan' }, { status: 401 })
  const body = await req.json().catch(() => ({}))
  const printPrinters = cleanPrinters(body?.printPrinters)
  if (!printPrinters) return NextResponse.json({ error: 'Kamida bitta printer tanlanişi kerak' }, { status: 400 })
  // Eng yangi metadata olinadi (fon rasmi va h.k. öçib ketmasin)
  const db = admin()
  const { data: fresh } = await db.auth.admin.getUserById(user.id)
  const meta = { ...((fresh?.user || user).user_metadata || {}), print_printers: printPrinters }
  const { error } = await db.auth.admin.updateUserById(user.id, { user_metadata: meta })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true, printPrinters })
}
