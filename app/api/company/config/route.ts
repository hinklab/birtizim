import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor } from '@/lib/storage/access'
import { getCompanyConfig, saveCompanyConfig } from '@/lib/company/configServer'
import { MODULE_IDS } from '@/lib/company/config'
import { isPlatformAdmin } from '@/lib/company/companyServer'

export const dynamic = 'force-dynamic'

const isAdmin = (role: unknown) => String(role || '').toLowerCase() === 'admin'

/** Kompaniya sozlamasi (bo'limlar, menyu bandlari, qo'shimchalar) — faqat admin */
export async function GET() {
  const actor = await getFileActor()
  if (!actor || !isAdmin(actor.role)) return NextResponse.json({ error: 'Faqat admin' }, { status: 403 })
  return NextResponse.json({ config: await getCompanyConfig() })
}

/** POST { modulesOff: [...], navOff: [...], features: [...] } — saqlaydi.
 *  Faqat birtizim bosh admini (2026-12-10, egasi): kompaniya admini to'lanmagan bo'limni o'zi yoqa olmasin.
 *  Boshqa kompaniyalar — /kompaniyalar → Boshqarish → Bo'limlar (/api/platform/companies/[id], action 'config') */
export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor || !isAdmin(actor.role) || !(await isPlatformAdmin())) return NextResponse.json({ error: 'Faqat birtizim bosh admini' }, { status: 403 })
  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'JSON kerak' }, { status: 400 })
  if (Array.isArray(body.modulesOff) && body.modulesOff.length >= MODULE_IDS.length) {
    return NextResponse.json({ error: 'Kamida bitta bölim yoqiq qolişi kerak' }, { status: 400 })
  }
  const res = await saveCompanyConfig(body)
  if (res.error) return NextResponse.json({ error: res.error }, { status: 500 })
  return NextResponse.json({ config: res.config })
}
