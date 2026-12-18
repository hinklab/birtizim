import { NextRequest, NextResponse } from 'next/server'
import { createClient as createServerClient } from '@/lib/supabase/server'
import { createClient as createAdminClient } from '@supabase/supabase-js'

export const dynamic = 'force-dynamic'

// Shaxsiy orqa fon: har bir xodim o'z orqa fonini qo'ya oladi (faqat o'zida ko'rinadi).
// Saqlanmasa — fon tekis (2026-12-09 dan standart rasm yo'q). Oq va qorong'i rejimda ham ishlaydi.
// Rasm Supabase Storage'ning "avatars" bucketiga (bg/ papkasi) yoziladi, manzili — user_metadata.background_url.

const ALLOWED = ['image/jpeg', 'image/png', 'image/webp']
const MAX_BYTES = 8 * 1024 * 1024

function admin() {
  return createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
}

async function currentUser() {
  const { data: { user } } = await (await createServerClient()).auth.getUser()
  return user
}

/** Eski shaxsiy fon faylini o'chiradi (faqat shu foydalanuvchining bg/ faylini) */
async function removeOld(db: ReturnType<typeof admin>, userId: string, url?: string | null) {
  const m = url ? url.match(/\/avatars\/(bg\/[^?]+)/) : null
  if (m && m[1].startsWith(`bg/${userId}-`)) await db.storage.from('avatars').remove([m[1]]).catch(() => {})
}

/** POST multipart { file } — yangi orqa fon */
export async function POST(req: NextRequest) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: 'Avtorizatsiyadan ötilmagan' }, { status: 401 })

  const form = await req.formData().catch(() => null)
  const file = form?.get('file') as File | null
  if (!file || !file.size) return NextResponse.json({ error: 'Rasm tanlang' }, { status: 400 })
  if (!ALLOWED.includes(file.type)) return NextResponse.json({ error: 'Faqat JPEG, PNG yoki WebP rasm' }, { status: 400 })
  if (file.size > MAX_BYTES) return NextResponse.json({ error: 'Rasm hajmi 8 MB dan oşmasligi kerak' }, { status: 400 })

  const db = admin()
  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
  const path = `bg/${user.id}-${Date.now()}.${ext}`
  const { error: upErr } = await db.storage.from('avatars').upload(path, Buffer.from(await file.arrayBuffer()), {
    contentType: file.type,
    upsert: false,
  })
  if (upErr) return NextResponse.json({ error: `Rasm saqlanmadi: ${upErr.message}` }, { status: 500 })
  const url = db.storage.from('avatars').getPublicUrl(path).data.publicUrl

  const old = (user.user_metadata || {}).background_url as string | undefined
  const { error: metaErr } = await db.auth.admin.updateUserById(user.id, {
    // Yangi rasm qöyilsa — fon yana yoqiladi
    user_metadata: { ...(user.user_metadata || {}), background_url: url, background_off: false },
  })
  if (metaErr) {
    await db.storage.from('avatars').remove([path]).catch(() => {})
    return NextResponse.json({ error: metaErr.message }, { status: 500 })
  }
  await removeOld(db, user.id, old)
  return NextResponse.json({ ok: true, url })
}

/**
 * PATCH { off: boolean } — orqa fon rasmini yaşiriş / qaytariş (tekis fon). Rasm öçirilmaydi:
 * yana yoqilsa — xodimning öz rasmi (yoki standart) qaytadi. → { url } (yoqilganda körsatiladigan rasm)
 */
export async function PATCH(req: NextRequest) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: 'Avtorizatsiyadan ötilmagan' }, { status: 401 })
  const body = await req.json().catch(() => ({}))
  const off = body?.off === true
  const meta: Record<string, unknown> = { ...(user.user_metadata || {}), background_off: off }
  const { error } = await admin().auth.admin.updateUserById(user.id, { user_metadata: meta })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true, off, url: (meta.background_url as string | null) || '' })
}

/** DELETE — standart orqa fonga qaytish */
export async function DELETE() {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: 'Avtorizatsiyadan ötilmagan' }, { status: 401 })
  const db = admin()
  const meta = { ...(user.user_metadata || {}) }
  const old = meta.background_url as string | undefined
  // null — Supabase metadata'ni birlashtiradi (kalitni olib tashlash emas, bo'shatish ishonchli)
  meta.background_url = null
  meta.background_off = false
  const { error } = await db.auth.admin.updateUserById(user.id, { user_metadata: meta })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  await removeOld(db, user.id, old)
  return NextResponse.json({ ok: true })
}
