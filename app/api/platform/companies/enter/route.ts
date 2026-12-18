import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { systemClient } from '@/lib/storage/access'
import { isPlatformAdmin } from '@/lib/company/companyServer'

export const dynamic = 'force-dynamic'

// Bosh admin kompaniya ro'yxatida kompaniyani bosadi → o'sha kompaniya adminining profiliga kiradi.
// Server admin uchun bir martalik kirish kodini (magic link token) yaratadi; brauzer uni shu zahoti ishlatib sessiyani
// almashtiradi (bosh admin o'z hisobidan chiqadi — qaytish: chiqib, o'z kodi bilan kirish). Kod brauzerga faqat shu
// javobda boradi, bir marta ishlaydi va qisqa muddatli. Har kirish server jurnaliga yoziladi.

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status })

/** POST { companyId } → { tokenHash, slug, name, admin } */
export async function POST(req: NextRequest) {
  if (!(await isPlatformAdmin())) return bad('Faqat bosh admin', 403)
  const body = await req.json().catch(() => null)
  const companyId = String(body?.companyId || '')
  if (!/^[0-9a-f-]{36}$/i.test(companyId)) return bad('Kompaniya notöğri')

  const db = systemClient()
  const { data: company } = await db.from('companies').select('id, slug, name, status').eq('id', companyId).maybeSingle()
  if (!company) return bad('Kompaniya topilmadi', 404)
  if ((company as { status: string }).status === 'paused') return bad("Kompaniya töxtatilgan — avval qayta yoqing", 409)

  // Kompaniyaning «admin» loginli profili (admin paneli); yöq bölsa — eng birinçi faol admin (hisobi bor)
  const { data: admins } = await db.from('employees').select('id, full_name, login, email, auth_user_id, created_at')
    .eq('company_id', companyId).eq('role', 'admin').eq('is_active', true).not('auth_user_id', 'is', null)
    .order('created_at', { ascending: true })
  type Admin = { id: string; full_name: string | null; login: string | null; auth_user_id: string }
  const list = (admins || []) as Admin[]
  const admin = list.find((a) => a.login === 'admin') ?? list[0]
  if (!admin) return bad("Bu kompaniyada kiriş hisobi bor faol admin yöq", 404)

  const { data: au, error: auErr } = await db.auth.admin.getUserById(admin.auth_user_id)
  const email = au?.user?.email
  if (auErr || !email) return bad('Admin hisobi topilmadi', 404)
  if ((au.user as { banned_until?: string | null }).banned_until && new Date((au.user as { banned_until: string }).banned_until).getTime() > Date.now()) {
    return bad('Admin hisobi bloklangan', 409)
  }

  const { data: link, error } = await db.auth.admin.generateLink({ type: 'magiclink', email })
  const tokenHash = link?.properties?.hashed_token
  if (error || !tokenHash) return bad(error?.message || 'Kiriş kodi yaratilmadi', 500)

  const { data: { user: me } } = await (await createClient()).auth.getUser()
  console.info('platform enter:', JSON.stringify({ by: me?.email, company: (company as { slug: string }).slug, admin: admin.login, at: new Date().toISOString() }))

  return NextResponse.json({
    tokenHash,
    slug: (company as { slug: string }).slug,
    name: (company as { name: string }).name,
    admin: admin.full_name || admin.login,
  })
}
