import { NextResponse, type NextRequest } from 'next/server'
import { createClient as createAdminClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'

// DEV ONLY: parolsiz kirish. Faqat NODE_ENV !== 'production' va
// .env.local da DEV_BYPASS_AUTH=1 bo'lganda ishlaydi, aks holda 404.
// Service-role kalit bilan magic-link token yaratib, uni darhol tasdiqlaydi —
// natijada oddiy Supabase sessiyasi (cookie) paydo bo'ladi va RLS odatdagidek ishlaydi.
export async function GET(request: NextRequest) {
  if (process.env.NODE_ENV === 'production' || process.env.DEV_BYPASS_AUTH !== '1') {
    return new NextResponse('Not found', { status: 404 })
  }
  // Faqat şu kompyuterning özidan: lokal server production bazaga ulangan, tarmoqdagi boşqa qurilma
  // bu manzilni oçib admin sessiyasini olmasin (server ham faqat 127.0.0.1 da tinglaydi — package.json)
  const host = (request.headers.get('host') || '').replace(/:\d+$/, '').toLowerCase()
  if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) {
    return new NextResponse('Not found', { status: 404 })
  }

  const email = process.env.DEV_BYPASS_EMAIL || 'admin@birtizim.com'
  const nextParam = request.nextUrl.searchParams.get('next') || '/dashboard'
  const next = nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : '/dashboard'

  const admin = createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  )

  // Internet bir lahza uzilsa ("fetch failed") — bir marta qayta urinamiz
  let { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: 'magiclink', email })
  if (linkError && /fetch failed|network|timeout/i.test(linkError.message)) {
    await new Promise((r) => setTimeout(r, 1500))
    ;({ data: link, error: linkError } = await admin.auth.admin.generateLink({ type: 'magiclink', email }))
  }
  if (linkError || !link?.properties?.hashed_token) {
    return NextResponse.json(
      { error: 'Dev bypass: link yaratilmadi', detail: linkError?.message },
      { status: 500 }
    )
  }

  const supabase = await createClient()
  const { error: verifyError } = await supabase.auth.verifyOtp({
    type: 'magiclink',
    token_hash: link.properties.hashed_token,
  })
  if (verifyError) {
    return NextResponse.json(
      { error: 'Dev bypass: sessiya oçilmadi', detail: verifyError.message },
      { status: 500 }
    )
  }

  const res = NextResponse.redirect(new URL(next, request.url))
  res.cookies.set('pf_logged_out', '', { path: '/', maxAge: 0 })
  return res
}
