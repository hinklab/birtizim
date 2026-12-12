import { NextResponse, type NextRequest } from 'next/server'
import { systemClient } from '@/lib/storage/access'

export const dynamic = 'force-dynamic'

// POST { token } — tizimdan chiqilganda (login sahifasi) telefon push'dan ajratiladi: boshqa odam shu telefonga
// avvalgi xodimning bildirishnomalarini olmasin. Kirish shart emas (sessiya allaqachon tugagan): token telefonning
// o'zida va taxmin qilib bo'lmaydi; bu yo'l faqat o'chiradi.
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}))
  const token = body?.token
  if (typeof token !== 'string' || token.length < 20 || token.length > 4096) return NextResponse.json({ ok: true })
  const { error } = await systemClient().from('push_devices').delete().eq('token', token)
  if (error && !/push_devices|schema cache/.test(error.message)) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
