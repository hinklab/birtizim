import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, serviceClient, UUID_RE } from '@/lib/storage/access'
import { canUseLeads, seesAllLeads } from '@/lib/crm/leads'
import { supervisorAccess } from '@/lib/crm/team'
import { presignInlineStable } from '@/lib/storage/r2'
import { formatLine, lineKey, TEAM_PREFIX } from '@/lib/telephony/lines'
import { loadSalesPlan } from '@/lib/crm/salesAnalytics'

export const dynamic = 'force-dynamic'

/**
 * Lid qo'ng'iroqlari (Moi zvonki, 2026-12-12). GET ?lead=<id> → { calls }
 * Lidga bog'langan yoki lid raqamidagi qo'ng'iroqlar (oxirgi 50 ta). Yozuv — vaqtinchalik imzolangan havola (R2).
 * Admin hammasini ko'radi, menejer — faqat o'ziga biriktirilgan lidnikini.
 * GET ?employee=<id|none> — xodimning oxirgi 50 qo'ng'iroqi (Analitika, faqat admin).
 */
// line — kompaniya raqami (qaysi telefondan gaplashilgan), team — umumiy raqam bo'lsa jamoa qatori (lib/telephony/lines.ts)
const SELECT = 'id, direction, phone, contact_name, provider_user, started_at, duration, answered, recording_status, recording_key, employee_id, employee:employees(full_name), line:raw->>src_number, team:raw->>team, peaks:raw->peaks, client_id, client:clients(first_name, last_name, company_name, total_orders)'

/** Yozuv havolasi. R2 sozlanmagan joyda (lokal kompyuter) — null: röyxat baribir çiqadi, faqat tinglab bölmaydi */
function audioUrl(key: string, startedAt: string): string | null {
  try {
    return presignInlineStable(key, `qongiroq-${String(startedAt).slice(0, 10)}.${String(key).split('.').pop()}`, 6).url
  } catch {
    return null
  }
}

function shape({ recording_key, ...c }: any, teams?: Map<string, string>) {
  return {
    ...c,
    // Kim gaplashdi: jamoa qatori (umumiy raqam), xodim, bo'lmasa Moi zvonki hisobi
    employee: (c.team && teams?.get(c.team)) || c.employee?.full_name || c.provider_user || null,
    line: c.line ? formatLine(c.line) : null,
    // Mijoz ismi: bazadagi mijoz, bo'lmasa telefon kontaktidagi nom; faqat raqam bo'lsa — bo'sh
    client_name: (c.client && (c.client.company_name || [c.client.first_name, c.client.last_name].filter(Boolean).join(' ').trim())) || c.contact_name || null,
    client_orders: c.client?.total_orders ?? null,
    client: undefined,
    audio: c.recording_status === 'saved' && recording_key ? audioUrl(recording_key, c.started_at) : null,
  }
}

// Kutilmagan xato bo'sh javob bo'lib qaytmasin (sahifada "Unexpected end of JSON input" çiqardi) — sababi matn bilan qaytadi
export async function GET(req: NextRequest) {
  try {
    return await handle(req)
  } catch (e: any) {
    console.error('telephony/calls:', e?.message || e)
    return NextResponse.json({ error: `Qöng‘iroqlar yuklanmadi: ${e?.message || e}` }, { status: 500 })
  }
}

async function handle(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canUseLeads(actor)) return NextResponse.json({ error: 'CRM bölimiga ruxsat yöq' }, { status: 403 })
  const db = serviceClient()
  const sp = req.nextUrl.searchParams

  // Jamoa nomlari — asosiy so'rov bilan bir vaqtda olinadi
  const teamsP = loadSalesPlan().then((p) => new Map(p.rows.map((r) => [r.id, r.name]))).catch(() => new Map<string, string>())

  // Qo'ng'iroqlar sahifasi (admin va rahbar): hamma qo'ng'iroq, eng yangisi tepada. Filtrlar: who=<xodim id | row:<jamoa> | none>,
  // line=<raqam>, rec=1 (faqat yozuvi bor), q=<mijoz raqami yoki ismi>, before=<ISO> (keyingi sahifa)
  if (sp.get('all') === '1') {
    if (!(await supervisorAccess(actor))) return NextResponse.json({ error: 'Faqat admin yoki rahbar' }, { status: 403 })
    let q = db.from('calls').select(`${SELECT}, lead_id`)
    const who = sp.get('who') || ''
    if (who === 'none') q = q.is('employee_id', null).is('raw->>team', null)
    else if (who.startsWith(TEAM_PREFIX)) q = q.eq('raw->>team', who.slice(TEAM_PREFIX.length))
    else if (UUID_RE.test(who)) q = q.eq('employee_id', who)
    const line = lineKey(sp.get('line'))
    if (line) q = q.eq('raw->>line', line)
    if (sp.get('rec') === '1') q = q.eq('recording_status', 'saved')
    const text = (sp.get('q') || '').replace(/[,()%*\\]/g, ' ').trim().slice(0, 40)
    if (text) {
      const d = text.replace(/\D/g, '')
      q = d.length >= 3 ? q.ilike('phone', `%${d}%`) : q.ilike('contact_name', `%${text}%`)
    }
    const before = sp.get('before')
    if (before && !Number.isNaN(Date.parse(before))) q = q.lt('started_at', new Date(before).toISOString())
    const { data, error } = await q.order('started_at', { ascending: false }).limit(101)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    const rows = (data || []) as any[]
    // Mijoz, lid bosqiçi, xodimlar va raqamlar — hammasi bir vaqtda (ketma-ket kutilsa sahifa sekin oçilardi, 2026-12-14)
    const matchClients = async () => {
    // Mijoz (egasi, 2026-12-14): qöng'iroqqa mijoz boğlanmagan bölsa — raqami bo'yiça bazadagi mijoz topiladi.
    // Mijoz bölsa qator binafşa, lid rangi undan keyin
    try {
      const need = Array.from(new Set(rows.filter((c) => !c.client_id && c.phone).map((c) => String(c.phone).replace(/\D/g, '').slice(-9)).filter((d) => d.length === 9)))
      const pat = (d: string) => `%${d.slice(0, 2)}%${d.slice(2, 5)}%${d.slice(5, 7)}%${d.slice(7)}`
      const found: any[] = []
      const parts: string[][] = []
      for (let i = 0; i < need.length; i += 25) parts.push(need.slice(i, i + 25))
      const got = await Promise.all(parts.map((part) => db.from('clients')
        .select('id, first_name, last_name, company_name, total_orders, phone_primary, phone_secondary')
        .or(part.flatMap((d) => [`phone_primary.ilike.${pat(d)}`, `phone_secondary.ilike.${pat(d)}`]).join(','))
        .limit(200).then((r) => (r.data || []) as any[])))
      for (const g of got) found.push(...g)
      const byDigits = new Map<string, any>()
      for (const cl of found) for (const ph of [cl.phone_primary, cl.phone_secondary]) {
        const d = String(ph || '').replace(/\D/g, '').slice(-9)
        if (d.length === 9 && !byDigits.has(d)) byDigits.set(d, cl)
      }
      for (const c of rows) {
        if (c.client_id || !c.phone) continue
        const cl = byDigits.get(String(c.phone).replace(/\D/g, '').slice(-9))
        if (cl) { c.client_id = cl.id; c.client = cl }
      }
    } catch (e: any) {
      console.error('calls client match:', e?.message || e)
    }
    }
    const matchLeads = async () => {
    // Qator rangi (egasi, 2026-12-12): lid bosqiçi — lidga boğlangan yoki şu raqamdagi lid (eng yangisi).
    // Lid yöq — notanish raqam (to'q sariq), jarayon/buyurtma — yaşil, bekor — qizil
    try {
      const ids = Array.from(new Set(rows.map((c) => c.lead_id).filter(Boolean))) as string[]
      const phones = Array.from(new Set(rows.filter((c) => !c.lead_id && c.phone).map((c) => c.phone))) as string[]
      const found: { id: string; phone: string | null; stage: string }[] = []
      const [byIdRows, byPhoneRows] = await Promise.all([
        ids.length ? db.from('leads').select('id, phone, stage').in('id', ids).then((r) => (r.data || []) as any[]) : Promise.resolve([] as any[]),
        phones.length ? db.from('leads').select('id, phone, stage').in('phone', phones).order('created_at', { ascending: true }).then((r) => (r.data || []) as any[]) : Promise.resolve([] as any[]),
      ])
      found.push(...byIdRows, ...byPhoneRows)
      const byId = new Map(found.map((l) => [l.id, l]))
      const byPhone = new Map(found.filter((l) => l.phone).map((l) => [l.phone as string, l]))
      for (const c of rows) {
        const l = (c.lead_id && byId.get(c.lead_id)) || (c.phone && byPhone.get(c.phone)) || null
        c.lead_id = l?.id ?? c.lead_id ?? null
        c.lead_stage = l?.stage ?? null
      }
    } catch (e: any) {
      // Rang — qöşimça ma'lumot: topilmasa ham röyxat çiqaveradi
      console.error('calls lead stage:', e?.message || e)
    }
    }
    const [, , teams, { data: staff }, { data: seen }] = await Promise.all([
      matchClients(), matchLeads(), teamsP,
      db.from('employees').select('id, full_name').eq('is_active', true).in('role', ['manager', 'admin', 'uv']).order('full_name'),
      db.from('calls').select('line:raw->>line').order('started_at', { ascending: false }).limit(500),
    ])
    return NextResponse.json({
      calls: rows.slice(0, 100).map((c) => shape(c, teams)), more: rows.length > 100,
      staff: ((staff || []) as { id: string; full_name: string }[]).map((s) => ({ id: s.id, name: s.full_name })),
      teams: Array.from(teams, ([id, name]) => ({ id, name })),
      lines: Array.from(new Set((((seen || []) as unknown) as { line: string | null }[]).map((x) => x.line).filter(Boolean) as string[])).map((k) => ({ key: k, label: formatLine(k) })),
    })
  }

  // Analitika → xodim ustiga bosilganda: uning oxirgi qo'ng'iroqlari (faqat admin). employee=none — xodimga bog'lanmaganlar
  const emp = sp.get('employee')
  if (emp) {
    if (!(await supervisorAccess(actor))) return NextResponse.json({ error: 'Faqat admin yoki rahbar' }, { status: 403 })
    // Bir nechta xodim (jamoa qatori): employee=<id>,<id>
    const ids = emp === 'none' ? [] : emp.split(',').slice(0, 20)
    if (emp !== 'none' && (!ids.length || !ids.every((x) => UUID_RE.test(x)))) return NextResponse.json({ error: 'xodim notöğri' }, { status: 400 })
    let q = db.from('calls').select(`${SELECT}, lead_id, lead:leads(id, phone, contact_raw, instagram, telegram)`)
    // Jamoa qatori (team=<qator id>): a'zolarining o'z qo'ng'iroqlari + umumiy raqamdagi qo'ng'iroqlar
    const team = (sp.get('team') || '').replace(/[^a-z0-9-]/g, '').slice(0, 32)
    q = emp === 'none' ? q.is('employee_id', null).is('raw->>team', null)
      : team ? q.or(`employee_id.in.(${ids.join(',')}),raw->>team.eq.${team}`)
      : q.in('employee_id', ids)
    const { data, error } = await q.order('started_at', { ascending: false }).limit(50)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    const teams = await teamsP
    return NextResponse.json({ calls: ((data || []) as any[]).map((c) => shape(c, teams)) })
  }

  const leadId = sp.get('lead') || ''
  if (!UUID_RE.test(leadId)) return NextResponse.json({ error: 'lid notöğri' }, { status: 400 })
  const { data: lead } = await db.from('leads').select('id, phone, assigned_to').eq('id', leadId).maybeSingle()
  if (!lead) return NextResponse.json({ error: 'Lid topilmadi' }, { status: 404 })
  if (!seesAllLeads(actor) && (lead as any).assigned_to !== actor.employeeId && !(await supervisorAccess(actor))) return NextResponse.json({ error: 'Ruxsat yöq' }, { status: 403 })

  let q = db.from('calls').select(SELECT)
  const phone = (lead as any).phone as string | null
  q = phone ? q.or(`lead_id.eq.${leadId},phone.eq.${phone}`) : q.eq('lead_id', leadId)
  const { data, error } = await q.order('started_at', { ascending: false }).limit(50)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  const teams = await teamsP
  return NextResponse.json({ calls: ((data || []) as any[]).map((c) => shape(c, teams)) })
}

/**
 * Ovoz to'lqinini saqlaş (2026-12-14): POST { id, peaks: number[44] }. To'lqin brauzerda fayldan bir marta hisoblanadi
 * va şu yerga yoziladi (calls.raw.peaks) — keyin hamma xodimda röyxat bilan birga keladi, fayl qayta yuklanmaydi.
 * Allaqaçon saqlangan bölsa özgarmaydi. CRM'ga kiradigan har qanday xodim yuborişi mumkin.
 */
export async function POST(req: NextRequest) {
  try {
    const actor = await getFileActor()
    if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (!canUseLeads(actor)) return NextResponse.json({ error: 'CRM bölimiga ruxsat yöq' }, { status: 403 })
    const body = await req.json().catch(() => null)
    const id = String(body?.id || '')
    const peaks = Array.isArray(body?.peaks) ? (body.peaks as unknown[]).map((v) => Math.round(Math.max(0, Math.min(1, Number(v) || 0)) * 100) / 100) : []
    if (!UUID_RE.test(id) || peaks.length !== 44) return NextResponse.json({ error: 'notöğri' }, { status: 400 })
    const db = serviceClient()
    const { data: row } = await db.from('calls').select('id, raw').eq('id', id).maybeSingle()
    if (!row) return NextResponse.json({ error: 'Qöng‘iroq topilmadi' }, { status: 404 })
    const raw = ((row as any).raw || {}) as Record<string, unknown>
    if (Array.isArray(raw.peaks)) return NextResponse.json({ ok: true, kept: true })
    const { error } = await db.from('calls').update({ raw: { ...raw, peaks } }).eq('id', id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  } catch (e: any) {
    return NextResponse.json({ error: `Saqlanmadi: ${e?.message || e}` }, { status: 500 })
  }
}

/**
 * Qo'ng'iroqni o'chirish (egasi, 2026-12-14): faqat admin, Qo'ng'iroqlar sahifasida o'ng tugma menyusidan. DELETE ?id=<uuid>
 * Faqat bazadagi qator o'chadi — yozuv fayli R2'da qoladi (birtizim R2'dan fayl o'chirmaydi)
 */
export async function DELETE(req: NextRequest) {
  try {
    const actor = await getFileActor()
    if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (String(actor.role || '').toLowerCase() !== 'admin') return NextResponse.json({ error: 'Faqat admin öçira oladi' }, { status: 403 })
    const id = req.nextUrl.searchParams.get('id') || ''
    if (!UUID_RE.test(id)) return NextResponse.json({ error: 'qöng‘iroq notöğri' }, { status: 400 })
    const { data, error } = await serviceClient().from('calls').delete().eq('id', id).select('id')
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    if (!data?.length) return NextResponse.json({ error: 'Qöng‘iroq topilmadi' }, { status: 404 })
    return NextResponse.json({ ok: true })
  } catch (e: any) {
    return NextResponse.json({ error: `Öçirilmadi: ${e?.message || e}` }, { status: 500 })
  }
}
