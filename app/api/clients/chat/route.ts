import { NextResponse, type NextRequest } from 'next/server'
import { UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'
import { canUseLeads } from '@/lib/crm/leads'
import { loadClientChat, sendClientMessage } from '@/lib/crm/clientChat'

export const dynamic = 'force-dynamic'

// Mijoz oynasidagi yozişma: GET ?id=<mijoz> — xabarlar va kanallar; POST { id, channel, text } — yozish.
// Faqat CRM xodimlari (admin, menejer) — sotuvchi mijozlar bazasini ko'radi, lekin yozişmani emas.

export async function GET(req: NextRequest) {
  const actor = await getFileActor()
  if (!canUseLeads(actor)) return NextResponse.json({ error: 'Ruxsat yöq' }, { status: 403 })
  const id = req.nextUrl.searchParams.get('id') || ''
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'id notöğri' }, { status: 400 })
  const chat = await loadClientChat(id)
  if (!chat) return NextResponse.json({ error: 'Mijoz topilmadi' }, { status: 404 })
  return NextResponse.json(chat)
}

export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  if (!canUseLeads(actor)) return NextResponse.json({ error: 'Ruxsat yöq' }, { status: 403 })
  const body = await req.json().catch(() => null)
  const id = String(body?.id || '')
  const text = String(body?.text ?? '').trim().slice(0, 4000)
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'id notöğri' }, { status: 400 })
  if (!text) return NextResponse.json({ error: 'Xabar böş' }, { status: 400 })
  const { data: emp } = actor?.employeeId
    ? await serviceClient().from('employees').select('full_name').eq('id', actor.employeeId).maybeSingle()
    : { data: null }
  const err = await sendClientMessage(id, String(body?.channel || ''), text, (emp as { full_name?: string } | null)?.full_name ?? null)
  if (err) return NextResponse.json({ error: err }, { status: 409 })
  return NextResponse.json({ ok: true })
}
