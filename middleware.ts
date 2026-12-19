import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/middleware'
import { isDemo } from '@/lib/dev/demo'
import { COMPANY_HEADER, companyOfUser } from '@/lib/company/tenant'
import { companyPaused } from '@/lib/company/status'

const PUBLIC_ROUTES = [
  '/login',
  // Kompaniya to'xtatilgan — xabar va "Chiqish" (kirgan, lekin kompaniyasi to'xtatilgan xodim shu yerga yo'naltiriladi)
  '/toxtatilgan',
  // Mijozlar Telegram boti — o'z maxfiy kaliti (CLIENT_BOT_WEBHOOK_SECRET) bilan tekşiriladi
  '/api/client-bot/webhook',
  // CRM: tashqi manbadan lid (Cloudflare ko'prigi) — o'z maxfiy kaliti (LEADS_INGEST_SECRET) bilan tekshiriladi
  '/api/leads/ingest',
  // CRM: tashqi bot suhbati (lid ochilgandan keyingi xabarlar) — ingest bilan bir xil kalit
  '/api/leads/chat',
  // CRM: Meta reklama formasi (Lead Ads) webhook'i — Meta imzosi (ilova siri) va Verify token bilan tekshiriladi
  '/api/leads/meta',
  // CRM: ManyChat → sayt → Worker (Instagram yozishmasi, L23) — Worker'ning x-bot-secret kaliti (MANYCHAT_BOT_SECRET) bilan
  '/api/leads/manychat',
  // CRM nazorati: Supabase pg_cron → eslatmalar — o'z kaliti (CRM_TICK_SECRET) bilan; GET (sinov) — ichida admin tekshiriladi
  '/api/crm/tick',
  // Instagram eslatmasi: pg_cron `ig-followup` — o'sha kalit (crm_tick_secret); GET (sinov) — ichida admin tekshiriladi
  '/api/crm/ig-followup',
  // App manifesti — brauzer va app qobig'i uni cookie'siz so'raydi (ichida maxfiy narsa yo'q)
  '/manifest.webmanifest',
  // Maxfiylik siyosati va hisobni o'chirish — Play Market/App Store uchun kirishsiz ochiladi (ichida faqat matn)
  '/maxfiylik',
  '/hisobni-ochirish',
  // Telefon push: bazadagi trigger çaqiradi — o'z kaliti (crm_tick_secret) bilan tekshiriladi
  '/api/push/dispatch',
  // Telefon push: chiqishda tokenni o'chirish (login sahifasi, kirmagan holatda) — ichida faqat token bo'yicha o'chiradi
  '/api/push/unregister',
  // Moi zvonki: qo'ng'iroq tugadi — manzildagi kompaniya kaliti (moizvonki_hook) bilan; qo'ng'iroq Moi zvonki API'sidan qayta olinadi
  '/api/telephony/moizvonki/hook',
]

/**
 * So'rovni o'tkazadi: brauzer yuborgan kompaniya sarlavhasi har doim o'chiriladi; tekshirilgan foydalanuvchi bo'lsa —
 * uning kompaniyasi qo'yiladi (server shu kompaniya ma'lumoti bilan ishlaydi — lib/storage/access.ts)
 */
function pass(request: NextRequest, companyId: string | null, base?: NextResponse) {
  const h = new Headers(request.headers)
  h.delete(COMPANY_HEADER)
  if (companyId) h.set(COMPANY_HEADER, companyId)
  const next = NextResponse.next({ request: { headers: h } })
  // updateSession yangilagan sessiya cookie'lari saqlanadi
  base?.cookies.getAll().forEach((c) => next.cookies.set(c))
  return next
}

// DEV ONLY: .env.local da DEV_BYPASS_AUTH=1 bo'lsa, login o'rniga /api/dev/login orqali avtomatik kiriladi
export async function middleware(request: NextRequest, event: NextFetchEvent) {
  const { pathname } = request.nextUrl
  // Foydalanuvchi o'zi "Chiqish" bosgan bo'lsa (pf_logged_out) — lokal avtomatik kirish to'xtaydi, login sahifasi ochiladi
  const DEV_ENV = process.env.NODE_ENV !== 'production' && process.env.DEV_BYPASS_AUTH === '1'
  // birtizim: login ustida hali ishlanmagan — lokalda "Chiqish" bosilgan bo'lsa ham avtomatik kiriladi
  const DEV_BYPASS = DEV_ENV

  // /api/dev/login ni qo'lda ochsa — chiqqan bo'lsa ham yana avtomatik kiradi (route belgini o'chiradi)
  if (DEV_ENV && pathname === '/api/dev/login') {
    return pass(request, null)
  }
  if (DEV_BYPASS && pathname === '/login') {
    return NextResponse.redirect(new URL('/api/dev/login', request.url))
  }

  // Kanban Dashboard'ga ko'chdi: eski /orders havolalari (?highlight, ?tab) /dashboard ga o'tadi.
  // /orders/new (yangi buyurtma formasi) joyida qoladi.
  if (pathname === '/orders') {
    const target = new URL('/dashboard', request.url)
    target.search = request.nextUrl.search
    return NextResponse.redirect(target)
  }

  // Bazasiz ko'rish (demo) rejimi — kirish tekshirilmaydi. Haqiqiy baza ulangan saytda o'zi o'chadi (lib/dev/demo.ts)
  if (isDemo()) {
    // Login sahifasi ham chetlab o'tiladi — to'g'ri bosh ekranga
    if (pathname === '/login') return NextResponse.redirect(new URL('/', request.url))
    // Demo — faqat ko'rish: API hech narsa bajarmaydi (hamma so'rov rad etiladi)
    if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Demo rejim: baza ulanmagan' }, { status: 401 })
    return pass(request, null)
  }

  const isPublic = PUBLIC_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(route + '/')
  )

  if (isPublic) {
    return pass(request, null)
  }

  const t0 = Date.now()
  const { response, user } = await updateSession(request)
  const authMs = Date.now() - t0

  if (!user) {
    // Bosh sahifa kirmagan odamga ham oçiq: bölimlar kartochkasi va "Kiriş" (app/page.tsx — GuestHub)
    if (pathname === '/') return pass(request, null, response)
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    if (DEV_BYPASS) {
      const devLogin = new URL('/api/dev/login', request.url)
      devLogin.searchParams.set('next', pathname + request.nextUrl.search)
      return NextResponse.redirect(devLogin)
    }
    return NextResponse.redirect(new URL('/login', request.url))
  }

  // Kompaniya to'xtatilgan (bosh admin, /kompaniyalar) — xodimlar ishlay olmaydi, ma'lumot o'chmaydi. Chiqish ochiq qoladi
  const companyId = companyOfUser(user)
  const t1 = Date.now()
  // O'qish so'rovi eskirgan qiymatni kutmaydi (yangisi orqa fonda olinadi); yozish so'rovi — har doim yangi qiymat bilan
  const strict = request.method !== 'GET' && request.method !== 'HEAD'
  if (pathname !== '/api/auth/logout' && await companyPaused(companyId, { strict, defer: (p) => event.waitUntil(p) })) {
    if (pathname.startsWith('/api/')) return NextResponse.json({ error: "Tizim vaqtinça töxtatilgan" }, { status: 423 })
    return NextResponse.redirect(new URL('/toxtatilgan', request.url))
  }

  const res = pass(request, companyId, response)
  // Tezlikni jonli saytda o'lchash (2026-12-12): brauzer DevTools → Network → Timing'da ko'rinadi
  res.headers.set('Server-Timing', `mw-auth;dur=${authMs}, mw-company;dur=${Date.now() - t1}`)
  return res
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2|woff|ttf|css|js|mjs)$).*)',
  ],
}
