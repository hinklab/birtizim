import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return request.cookies.get(name)?.value
        },
        set(name: string, value: string, options: CookieOptions) {
          request.cookies.set({
            name,
            value,
            ...options,
          })
          response = NextResponse.next({
            request: {
              headers: request.headers,
            },
          })
          response.cookies.set({
            name,
            value,
            ...options,
          })
        },
        remove(name: string, options: CookieOptions) {
          request.cookies.set({
            name,
            value: '',
            ...options,
          })
          response = NextResponse.next({
            request: {
              headers: request.headers,
            },
          })
          response.cookies.set({
            name,
            value: '',
            ...options,
          })
        },
      },
    }
  )

  const isPrefetchOrRsc =
    request.headers.get('next-router-prefetch') === '1' ||
    request.headers.get('purpose') === 'prefetch' ||
    request.headers.get('rsc') === '1' ||
    request.nextUrl.searchParams.has('_rsc')

  // Check existing session from cookies (instant in-memory check without network round-trip)
  const { data: { session } } = await supabase.auth.getSession()

  const nowInSeconds = Math.floor(Date.now() / 1000)
  const isTokenFresh = Boolean(session?.expires_at && (session.expires_at - nowInSeconds > 60))

  let user = null

  if (session && isTokenFresh && isPrefetchOrRsc) {
    // Fast path: skip redundant remote network round-trip for internal RSC / prefetch
    user = session.user
  } else if (session && isTokenFresh && !request.headers.get('sec-fetch-dest')?.includes('document')) {
    // Fast path for non-document navigations with valid token
    user = session.user
  } else if (session && isTokenFresh && verifiedTokenStillValid(session.access_token)) {
    // To'liq yangilash (F5), lekin shu token yaqinda (60 s ichida) Supabase'da tekshirilgan — qayta so'ramaymiz
    user = session.user
  } else {
    // Initial direct page load, token near expiration, or missing session: verify/refresh with Supabase server
    const { data } = await supabase.auth.getUser()
    user = data.user
    if (user && session?.access_token) rememberVerifiedToken(session.access_token)
  }

  return { response, user, supabase }
}

// ── Tekshirilgan tokenlar keshi (middleware nusxasi xotirasida, 60 s) ──────────
// Har bir to'liq sahifa yangilanishida Supabase Auth'ga borish ~0.4 s oladi. Token bir marta tasdiqlangach,
// qisqa muddat qayta tekshirilmaydi; muddati o'tgan yoki yangi token har doim to'liq tekshiriladi.
const VERIFIED_TTL_MS = 60_000
const verifiedTokens = new Map<string, number>()

function verifiedTokenStillValid(token: string) {
  const until = verifiedTokens.get(token)
  if (!until) return false
  if (until < Date.now()) { verifiedTokens.delete(token); return false }
  return true
}

function rememberVerifiedToken(token: string) {
  if (verifiedTokens.size > 500) {
    const now = Date.now()
    verifiedTokens.forEach((until, t) => { if (until < now) verifiedTokens.delete(t) })
    if (verifiedTokens.size > 500) verifiedTokens.clear()
  }
  verifiedTokens.set(token, Date.now() + VERIFIED_TTL_MS)
}

