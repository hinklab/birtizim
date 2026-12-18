import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

/**
 * Tizimdan chiqish — serverda: Supabase sessiyasi bekor qilinadi va sessiya cookie'lari o'chiriladi.
 * (Faqat brauzerda signOut qilinganda Next.js keshi eski sahifani ko'rsatib qolishi mumkin edi.)
 * `pf_logged_out` — lokal ishlab chiqishda DEV_BYPASS avtomatik qayta kirgizib yubormasligi uchun belgi.
 */
export async function POST() {
  const supabase = await createClient()
  // scope 'local' — faqat shu qurilma (brauzer/telefon) sessiyasi yopiladi. Standart (global) xodimni boshqa
  // qurilmalaridan ham chiqarib yuborardi: telefonda chiqsa — kompyuterda ham (2026-12-18)
  await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
  const res = NextResponse.json({ ok: true })
  res.cookies.set('pf_logged_out', '1', { path: '/', sameSite: 'lax', maxAge: 60 * 60 * 24 * 30 })
  return res
}
