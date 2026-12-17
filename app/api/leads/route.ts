import { NextResponse, type NextRequest } from 'next/server'
import { timed } from '@/lib/perf/serverTiming'
import { supervisorAccess } from '@/lib/crm/team'
import { getStageConfig } from '@/lib/crm/stageConfig'
import { getLeadForm } from '@/lib/crm/leadFormConfig'
import { getCrmWork } from '@/lib/crm/workConfig'
import { cleanFieldValue, renameLegacyKeys } from '@/lib/crm/fields'
import { UUID_RE, getFileActor, serviceClient, type FileActor } from '@/lib/storage/access'
import { formatClientLabel } from '@/lib/orders/displayNumber'
import { appendMessage, linkTelegramChat, OUT_MEDIA_KEY_RE, sendBusinessMediaToChat, sendBusinessText } from '@/lib/crm/telegramBusiness'
import { mediaKindOf, type ChatMedia } from '@/lib/crm/media'
import { BOT_PAUSE_HOURS, linkManychatManually, sendInstagramText } from '@/lib/crm/manychat'
import {
  LEAD_STAGES, canAccessLeadLine, canUseLeads, findExistingLead, isUvActor, leadLineFor, withStageSince, withTaskInfo, leadEvent, matchClient, nextAssignee, normalizeHandle, notifyLead, normalizePhone, seesAllLeads, splitContact,
  type LeadStage,
} from '@/lib/crm/leads'
import { LEAD_RULES, attemptCounts } from '@/lib/crm/stages'

export const dynamic = 'force-dynamic'

// CRM lidlar: GET — kanban ma'lumoti; POST — amallar. Kirish: menejerlar, asoşçi, Admin paneli.
// Menejer faqat o'z lidlarini (va hali biriktirilmaganlarini) ko'radi va o'zgartiradi; admin — hammasini.

/**
 * Röyxat uçun yengil yozişma (2026-12-14, tezlik 2-bosqiç): har kanalning (Telegram, Instagram) faqat oxirgi xabari.
 * Kartadagi oxirgi xabar, «javob kutyapti» muddati va kanal belgilari şundan hisoblanadi; to'liq yozişma lid
 * oçilganda alohida olinadi (?id=…&part=messages). Avval har lid butun yozişmasi bilan har yangilanişda kelardi.
 */
function lightLead<T extends { messages?: unknown }>(l: T): T & { msg_count: number; msgs_partial: boolean } {
  const all = Array.isArray(l.messages) ? (l.messages as any[]) : []
  const keep = new Set<number>()
  const seen = new Set<string>()
  for (let i = all.length - 1; i >= 0 && seen.size < 2; i--) {
    const ch = all[i]?.channel === 'telegram' ? 'telegram' : 'instagram'
    if (!seen.has(ch)) { seen.add(ch); keep.add(i) }
  }
  const tail = all.filter((_, i) => keep.has(i))
  return { ...l, messages: tail, msg_count: all.length, msgs_partial: all.length > tail.length }
}
/** Qidiruv matni: kiçik harf, böşliqsiz (brauzerdagi qidiruv bilan bir xil) */
const squash = (v: unknown) => String(v ?? '').toLowerCase().replace(/\s/g, '')

async function guard() {
  const actor = await getFileActor()
  if (!actor) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  if (!canUseLeads(actor)) return { error: NextResponse.json({ error: "CRM bölimi faqat menejer, UV xodim va admin uçun" }, { status: 403 }) }
  return { actor }
}

const LEAD_SELECT = '*, reason:lead_reasons(id, kind, label), assignee:employees!assigned_to(id, full_name), ' +
  'order:orders(id, order_number, order_name, stage, status), ' +
  'client:clients(id, client_code, first_name, last_name, company_name, phone_primary, telegram_username)'

/**
 * GET ?archived=1 — arxiv (yutilgan/eski); ?id=… — bitta lid aloqa tarixi bilan
 * → { leads, reasons, managers, me: { id, all } }
 */
async function handleGET(req: NextRequest) {
  const { actor, error } = await guard()
  if (error) return error
  const db = serviceClient()
  // UV xodim — UV lidlarining hammasini köradi (u yolğiz); admin — ?line=uv bilan UV CRM ni
  const line = leadLineFor(actor!, req.nextUrl.searchParams.get('line'))
  // Call center rahbari (crm_settings 'crm_team') — hamma lidlarni ko'radi, lekin admin emas (2026-12-12)
  const sup = Boolean((await supervisorAccess(actor!))?.supervisor)
  const all = seesAllLeads(actor!) || isUvActor(actor!) || sup
  const id = req.nextUrl.searchParams.get('id')

  if (id) {
    if (!UUID_RE.test(id)) return NextResponse.json({ error: 'id notöğri' }, { status: 400 })
    // part=messages — faqat to'liq yozişma (lid oçilganda); part=card — röyxatdagi bitta karta (Realtime'da faqat özgargan lid)
    const part = req.nextUrl.searchParams.get('part')
    const [{ data: lead }, { data: events }] = await Promise.all([
      db.from('leads').select(part === 'messages' ? 'id, line, assigned_to, messages' : LEAD_SELECT).eq('id', id).maybeSingle() as unknown as Promise<{ data: any }>,
      part ? Promise.resolve({ data: [] as any[] }) : db.from('lead_events').select('id, created_at, type, from_stage, to_stage, note, details, actor:employees(full_name)')
        .eq('lead_id', id).order('created_at', { ascending: false }).limit(200),
    ])
    if (!lead || !canAccessLeadLine(actor!, lead.line ?? 'main') || (!all && lead.assigned_to && lead.assigned_to !== actor!.employeeId)) {
      return NextResponse.json({ error: 'Lid topilmadi' }, { status: 404 })
    }
    if (part === 'messages') return NextResponse.json({ messages: Array.isArray(lead.messages) ? lead.messages : [] })
    if (part === 'card') {
      const [card] = await withTaskInfo(await withStageSince(await withNetworkNames([await withClientInfo(lead)])))
      return NextResponse.json({ lead: lightLead(card) })
    }
    const [named] = await withTaskInfo(await withStageSince(await withNetworkNames([await withClientInfo(lead)])))
    return NextResponse.json({ lead: named, events: events || [] })
  }

  const archived = req.nextUrl.searchParams.get('archived') === '1'
  // ?find=matn — xabar matni bo'yiça qidiruv (röyxatda yozişma to'liq emas, şuning uçun serverda): mos lidlar id'lari
  const find = squash(req.nextUrl.searchParams.get('find')).slice(0, 80)
  if (find) {
    let fq = db.from('leads').select('id, messages').limit(archived ? 300 : 1000)
    fq = archived ? fq.not('archived_at', 'is', null) : fq.is('archived_at', null)
    fq = line === 'uv' ? fq.eq('line', 'uv') : fq.neq('line', 'uv')
    if (!all) fq = fq.or(`assigned_to.eq.${actor!.employeeId},assigned_to.is.null`)
    const { data: rows, error: fe } = await fq
    if (fe) return NextResponse.json({ error: fe.message }, { status: 500 })
    const ids = ((rows || []) as { id: string; messages: unknown }[])
      .filter((l) => Array.isArray(l.messages) && (l.messages as any[]).some((m) => squash(m?.text).includes(find)))
      .map((l) => l.id)
    return NextResponse.json({ ids })
  }
  let q = db.from('leads').select(LEAD_SELECT).order('last_inbound_at', { ascending: false }).limit(archived ? 300 : 1000)
  q = archived ? q.not('archived_at', 'is', null) : q.is('archived_at', null)
  q = line === 'uv' ? q.eq('line', 'uv') : q.neq('line', 'uv')
  if (!all) q = q.or(`assigned_to.eq.${actor!.employeeId},assigned_to.is.null`)
  const [{ data: leads, error: e }, { data: reasons }, { data: managers }, stages, leadForm, crmWork] = await Promise.all([
    q,
    db.from('lead_reasons').select('id, kind, label, sort, active').order('kind').order('sort'),
    db.from('employees').select('id, full_name, role').in('role', line === 'uv' ? ['uv', 'admin'] : ['manager', 'admin']).eq('is_active', true).order('full_name'),
    // Bosqiç nomlari va ustunlar tartibi (kompaniya sozlamasi) — alohida sörov bölmasin
    getStageConfig(),
    // Lid maydonlari va manbalar (kompaniya sozlamasi)
    getLeadForm(),
    // Ish vaqti — kartadagi muddatlar shunga qarab hisoblanadi
    getCrmWork(),
  ])
  if (e) return NextResponse.json({ error: e.message }, { status: 500 })

  // "Yakunlandi": bog'langan buyurtma topshirilgan — lid yutildi, arxivga (avtomatik, ERP'dan)
  const list = (leads || []) as any[]
  const won = list.filter((l) => !archived && l.order?.stage === 'delivered' && !l.result)
  if (won.length) {
    const at = new Date().toISOString()
    await db.from('leads').update({ result: 'won', archived_at: at, updated_at: at }).in('id', won.map((l) => l.id))
    await Promise.all(won.map((l) => leadEvent({ leadId: l.id, type: 'won', fromStage: l.stage, note: `Buyurtma ${l.order.order_number} topşirildi` })))
  }
  const visible = list.filter((l) => !won.includes(l))
  // Uchta qo'shimcha so'rov bir-biriga bog'liq emas — parallel (avval ketma-ket edi: bazaga 3 ta navbatma-navbat murojaat)
  const [withClients, withNames, withSince, withTasks] = await Promise.all([withClientInfoMany(visible), withNetworkNames(visible), withStageSince(visible), withTaskInfo(visible)])
  return NextResponse.json({
    leads: visible.map((_, i) => lightLead({ ...withClients[i], ...withNames[i], ...withSince[i], ...withTasks[i] })),
    reasons: reasons || [],
    stages,
    leadForm,
    crmWork,
    managers: (managers || []).filter((m: any) => m.role === 'manager' || m.role === 'uv' || seesAllLeads(actor!)),
    me: { id: actor!.employeeId, all, line, uv: isUvActor(actor!), sup },
  })
}

/**
 * Ro'yxat uchun: buyurtma sonlari bir nechta guruhlangan so'rovda (avval har lid uchun alohida so'rov edi — N+1, HOLAT.md T7).
 * Bitta so'rov PostgREST max-rows (1000) ga yetsa, soni kesilgan bo'lishi mumkin — o'sha guruh mijozlari aniq sanaladi.
 */
async function withClientInfoMany(list: any[]) {
  const ids = Array.from(new Set(list.map((l) => l.client?.id).filter(Boolean))) as string[]
  const counts = new Map<string, number>()
  const db = serviceClient()
  const CHUNK = 100
  const MAX_ROWS = 1000
  const chunks: string[][] = []
  for (let i = 0; i < ids.length; i += CHUNK) chunks.push(ids.slice(i, i + CHUNK))
  await Promise.all(chunks.map(async (chunk) => {
    const { data, error } = await db.from('orders').select('client_id').in('client_id', chunk).limit(MAX_ROWS)
    if (!error && data && data.length < MAX_ROWS) {
      for (const r of data as { client_id: string }[]) counts.set(r.client_id, (counts.get(r.client_id) || 0) + 1)
      return
    }
    await Promise.all(chunk.map(async (cid) => {
      const { count } = await db.from('orders').select('id', { count: 'exact', head: true }).eq('client_id', cid)
      counts.set(cid, count || 0)
    }))
  }))
  return list.map((l) => (l.client
    ? { ...l, client_label: formatClientLabel(l.client, l.client.client_code || '—'), client_orders: counts.get(l.client.id) || 0 }
    : { ...l, client_label: null, client_orders: 0 }))
}

/**
 * Mijozning ijtimoiy tarmoqdagi ismi (chat sarlavhasida "Instagram"/"Telegram" o'rniga, egasi 2026-11-28):
 * Telegram — tg_business_chats.name (ism familiya), Instagram — manychat_contacts.name (ManyChat bersa)
 */
async function withNetworkNames(list: any[]) {
  const tgIds = Array.from(new Set(list.map((l) => l.telegram_chat_id).filter(Boolean)))
  const mcIds = Array.from(new Set(list.map((l) => l.manychat_contact_id).filter(Boolean)))
  if (!tgIds.length && !mcIds.length) return list
  const db = serviceClient()
  const [tg, mc] = await Promise.all([
    tgIds.length ? db.from('tg_business_chats').select('chat_id, name').in('chat_id', tgIds) : Promise.resolve({ data: [] as any[] }),
    mcIds.length ? db.from('manychat_contacts').select('contact_id, name').in('contact_id', mcIds) : Promise.resolve({ data: [] as any[] }),
  ])
  const tgName = new Map(((tg.data || []) as any[]).map((r) => [String(r.chat_id), r.name as string | null]))
  const mcName = new Map(((mc.data || []) as any[]).map((r) => [String(r.contact_id), r.name as string | null]))
  return list.map((l) => ({
    ...l,
    tg_name: l.telegram_chat_id ? tgName.get(String(l.telegram_chat_id)) || null : null,
    ig_name: l.manychat_contact_id ? mcName.get(String(l.manychat_contact_id)) || null : null,
  }))
}

/** Bazadagi mijoz: "Mijoz: #… — N ta buyurtma" */
async function withClientInfo(l: any) {
  if (!l.client) return { ...l, client_label: null, client_orders: 0 }
  const { count } = await serviceClient().from('orders').select('id', { count: 'exact', head: true }).eq('client_id', l.client.id)
  return { ...l, client_label: formatClientLabel(l.client, l.client.client_code || '—'), client_orders: count || 0 }
}

/** Menejer faqat o'z lidini (yoki biriktirilmaganini) o'zgartiradi */
async function loadOwned(actor: FileActor, id: string, anyOwner = false) {
  if (!UUID_RE.test(id)) return { err: 'id notöğri' }
  const { data } = await serviceClient().from('leads').select('*').eq('id', id).maybeSingle()
  if (!data) return { err: 'Lid topilmadi' }
  if (!canAccessLeadLine(actor, data.line ?? 'main')) return { err: 'Lid topilmadi' }
  if (!anyOwner && !seesAllLeads(actor) && !isUvActor(actor) && data.assigned_to && data.assigned_to !== actor.employeeId) return { err: "Bu lid boşqa menejerga biriktirilgan" }
  return { lead: data as Record<string, any> }
}

/** Brauzerdan kelgan fayl tavsifi — faqat o'zimiz bergan kalit (crm/media/telegram/…) qabul qilinadi */
function outMedia(m: any): ChatMedia | null {
  const key = String(m?.key || '')
  if (!OUT_MEDIA_KEY_RE.test(key)) return null
  const type = String(m?.type || 'application/octet-stream').slice(0, 100)
  return { kind: mediaKindOf(type), key, type, name: m?.name ? String(m.name).slice(0, 120) : null, size: Math.max(0, Math.floor(Number(m?.size) || 0)) }
}

const bad = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status })

export async function POST(req: NextRequest) {
  const { actor, error } = await guard()
  if (error) return error
  const body = await req.json().catch(() => null)
  if (!body) return bad('JSON kerak')
  const db = serviceClient()
  const me = actor!.employeeId
  const now = new Date().toISOString()
  const action = String(body.action || '')

  // ── Qo'lda lid qo'shish (telefon, do'kon, tanish orqali)
  if (action === 'create') {
    const c = splitContact(body.contact)
    const phone = normalizePhone(body.phone) ?? c.phone
    const telegram = normalizeHandle(body.telegram) ?? c.telegram
    const instagram = normalizeHandle(body.instagram)
    if (!phone && !telegram && !instagram) return bad('Telefon, Telegram yoki Instagram\'dan kamida bittasini kiriting')
    // Şu kontakt bilan faol lid bor bo'lsa — ikkinçi karta oçilmaydi (Instagram'dan kelgan lid qölda qayta kiritilsa ham), L4
    const line = leadLineFor(actor!, body.line)
    const existing = await findExistingLead({ phone, telegram, instagram, line })
    if (existing) {
      if (seesAllLeads(actor!) || isUvActor(actor!) || !existing.assigned_to || existing.assigned_to === me) {
        // Arxivdagi (yutilmagan) lid — ikkinçi karta emas, öşa lid "Yangi sörov"ga qaytadi
        if (existing.archived_at) {
          await db.from('leads').update({
            archived_at: null, stage: 'new', reason_id: null, reason_note: null, next_contact_at: null,
            repeat_count: (Number(existing.repeat_count) || 0) + 1, last_inbound_at: now, updated_at: now,
          }).eq('id', existing.id)
          await leadEvent({ leadId: existing.id, actorId: me, type: 'repeat', fromStage: existing.stage, toStage: 'new', note: "Qölda qayta kiritildi — arxivdan qaytdi", details: { manual: true, unarchived: true } })
        }
        return NextResponse.json({ ok: true, id: existing.id, existing: true })
      }
      const { data: who } = await db.from('employees').select('full_name').eq('id', existing.assigned_to).maybeSingle()
      return bad(`Bu lid allaqaçon bor — ${(who as { full_name?: string } | null)?.full_name || 'boşqa menejer'}ga biriktirilgan`, 409)
    }
    const message = String(body.message ?? '').trim().slice(0, 2000) || null
    const assignedTo = ['manager', 'uv'].includes(String(actor!.role).toLowerCase()) ? me : await nextAssignee(line)
    const clientId = await matchClient({ phone, telegram })
    const { data, error: e } = await db.from('leads').insert({
      source: String(body.source || "Qölda").slice(0, 80), phone, telegram, instagram, contact_raw: String(body.contact || '').slice(0, 200) || null,
      first_message: message, messages: message ? [{ text: message, at: now }] : [], request: renameLegacyKeys(body.request),
      assigned_to: assignedTo, client_id: clientId, line,
    }).select('id').single()
    if (e) return bad(e.message, 500)
    await leadEvent({ leadId: data.id, actorId: me, type: 'created', toStage: 'new', note: message, details: { manual: true } })
    if (telegram) await linkTelegramChat(data.id, telegram)
    return NextResponse.json({ ok: true, id: data.id })
  }

  const id = String(body.id || '')
  // Call center rahbari boshqa menejerning lidida ikki amal qila oladi: boshqaga o'tkazish va rahbar izohi
  // (2026-12-12: suhbatga yozish va botni to'xtatish ham — chat panelida rahbar hamma suhbatni ko'radi va yordam bera oladi)
  const isSup = String(actor!.role).toLowerCase() === 'manager' && Boolean((await supervisorAccess(actor!))?.supervisor)
  const supAct = isSup && ['assign', 'sup_note', 'send_message', 'bot'].includes(action)
  const own = await loadOwned(actor!, id, supAct)
  if (!own.lead) return bad(own.err!, own.err === 'Lid topilmadi' ? 404 : 403)
  const lead = own.lead

  // ── Rahbar izohi (2026-12-12): lid tarixida alohida rangda; mas'ul operatorga bildirişnoma. Lid egasi o'zgarmaydi
  if (action === 'sup_note') {
    if (!seesAllLeads(actor!) && !supAct) return bad('Rahbar izohini faqat rahbar yoki admin yozadi', 403)
    const note = String(body.note ?? '').trim().slice(0, 2000)
    if (!note) return bad('Izoh böş')
    await leadEvent({ leadId: id, actorId: me, type: 'note', note, details: { supervisor: true } })
    if (lead.assigned_to && lead.assigned_to !== me) {
      const who = lead.phone || (lead.instagram ? `@${lead.instagram}` : null) || (lead.telegram ? `@${lead.telegram}` : null) || 'Lid'
      await notifyLead(lead.assigned_to, 'Rahbar izohi', `${who}\n${note}`, id)
    }
    return NextResponse.json({ ok: true })
  }
  // Biriktirilmagan lid bilan ishlagan menejer — uni o'ziga oladi
  // (rahbar lid olmaydi — u yozsa ham lid unga biriktirilmaydi)
  const claim = !lead.assigned_to && !isSup && ['manager', 'uv'].includes(String(actor!.role).toLowerCase()) ? { assigned_to: me } : {}

  // ── Qo'ng'iroq / Telegram'da yozish tugmasi bosildi — aloqa tarixiga; birinchi aloqa vaqti (javob tezligi)
  if (action === 'contact') {
    const via = body.via === 'telegram' ? 'Telegram' : body.via === 'instagram' ? 'Instagram' : "Qönğiroq"
    // Tugma bosilişi — faqat tarixga. "Birinçi aloqa" (javob tezligi, "kutyapti" sanoği) natija belgilanganda
    // qöyiladi (move): kompyuterda "Qönğiroq" hech kimga qönğiroq qilmaydi, faqat raqamni körsatadi (L2)
    await db.from('leads').update({ updated_at: now, ...claim }).eq('id', id)
    await leadEvent({ leadId: id, actorId: me, type: 'call', note: via, details: { via: body.via || 'phone' } })
    return NextResponse.json({ ok: true })
  }

  // ── Suhbatga yozish (L23): Telegram — kompaniya akkaunti nomidan (Telegram Business). Instagram — hali yo'q
  if (action === 'send_message') {
    const text = String(body.text ?? '').trim().slice(0, 4000)
    // Fayl yoki rasm (faqat Telegram): brauzer avval R2 ga yuklaydi (/api/crm/chats/upload), bu yerga `media` keladi
    const media = body.media && typeof body.media === 'object' && body.channel === 'telegram' ? outMedia(body.media) : null
    if (body.media && !media) return bad('Fayl notöğri')
    if (!text && !media) return bad('Xabar böş')
    const { data: emp } = me ? await db.from('employees').select('full_name').eq('id', me).maybeSingle() : { data: null }
    const by = (emp as { full_name?: string } | null)?.full_name ?? null
    if (media) {
      const { error: merr, msg } = await sendBusinessMediaToChat(lead.telegram_chat_id ?? null, lead.telegram_bc_id ?? null, media, text, by)
      if (merr || !msg) return bad(merr || 'Yuborilmadi', 409)
      await appendMessage(id, msg)
      await db.from('leads').update({ first_contact_at: lead.first_contact_at ?? now, updated_at: now, ...claim }).eq('id', id)
      return NextResponse.json({ ok: true })
    }
    if (body.channel === 'instagram') {
      // ManyChat API orqali; yozilgandan keyin bot shu mijozga BOT_PAUSE_HOURS jim turadi (menejer suhbatni oldi)
      if (!lead.manychat_contact_id) return bad("Bu lid ManyChat suhbatiga hali boğlanmagan — mijoz Instagram'da yana yozgaç boğlanadi", 409)
      const ierr = await sendInstagramText(String(lead.manychat_contact_id), text)
      if (ierr) return bad(ierr, 409)
      const msg = { text, at: now, from: 'manager' as const, channel: 'instagram' as const, by }
      await appendMessage(id, msg)
      await db.rpc('append_mc_message', { p_contact: String(lead.manychat_contact_id), p_ig: null, p_name: null, p_msg: msg })
      await db.from('leads').update({
        bot_paused_until: new Date(Date.now() + BOT_PAUSE_HOURS * 3600_000).toISOString(),
        first_contact_at: lead.first_contact_at ?? now, updated_at: now, ...claim,
      }).eq('id', id)
      return NextResponse.json({ ok: true })
    }
    if (body.channel !== 'telegram') return bad('Kanal notöğri')
    const err = await sendBusinessText(
      { id, telegram_chat_id: lead.telegram_chat_id ?? null, telegram_bc_id: lead.telegram_bc_id ?? null },
      text, by,
    )
    if (err) return bad(err, 409)
    // Birinçi javob — lid bilan boğlanildi (javob tezligi)
    await db.from('leads').update({ first_contact_at: lead.first_contact_at ?? now, updated_at: now, ...claim }).eq('id', id)
    return NextResponse.json({ ok: true })
  }

  // ── Lidni butunlay öçiriş (karta ustidagi öng tugma menyusi; brauzer avval tasdiq söraydi). Aloqa tarixi (lead_events)
  //    lid bilan birga öçadi; ManyChat/Telegram suhbat yozuvlari qoladi — faqat lidga boğliqligi uziladi. Qaytarib bo'lmaydi
  if (action === 'delete') {
    // Faqat admin (nazorat, REJA-CRM-nazorat.md 2-bölim): menejer muddati ötgan lidni öçirib, kechikişni yashira olmasin.
    // Menejer keraksiz/spam lidni "Bekor" (sabab: "Notöğri raqam yoki spam") qiladi
    if (!seesAllLeads(actor!)) return bad("Lidni faqat admin öçira oladi. Keraksiz yoki spam bo'lsa — «Bekor»ga ötkazing", 403)
    if (lead.order_id) return bad("Bu lidga buyurtma boğlangan — öçirib bo'lmaydi. Arxivga ötkazing", 409)
    const { error: e } = await db.from('leads').delete().eq('id', id)
    if (e) return bad(e.message, 500)
    console.info('lead deleted', { id, by: me, phone: lead.phone, telegram: lead.telegram, instagram: lead.instagram })
    return NextResponse.json({ ok: true })
  }

  // ── Instagram suhbatini qo'lda bog'lash (suhbat yozilishidan oldin tushgan lid): ManyChat suhbati manzili bo'yicha
  if (action === 'link_manychat') {
    if (lead.manychat_contact_id) return bad("Lid allaqaçon Instagram suhbatiga boğlangan", 409)
    const err = await linkManychatManually(id, String(body.contact ?? ''))
    if (err) return bad(err, 409)
    await leadEvent({ leadId: id, actorId: me, type: 'note', note: "Instagram suhbati (ManyChat) qölda boğlandi" })
    return NextResponse.json({ ok: true })
  }

  // ── Instagram boti: menejer suhbatni oldi (jim) yoki botga qaytardi (L23)
  if (action === 'bot') {
    const paused = body.paused === true
    await db.from('leads').update({
      bot_paused_until: paused ? new Date(Date.now() + BOT_PAUSE_HOURS * 3600_000).toISOString() : null, updated_at: now, ...claim,
    }).eq('id', id)
    await leadEvent({ leadId: id, actorId: me, type: 'note', note: paused ? `Instagram boti ${BOT_PAUSE_HOURS} soatga töxtatildi` : 'Instagram boti qayta yoqildi' })
    return NextResponse.json({ ok: true })
  }

  // ── Izoh
  if (action === 'note') {
    const note = String(body.note ?? '').trim().slice(0, 2000)
    if (!note) return bad('Izoh böş')
    await db.from('leads').update({ updated_at: now, ...claim }).eq('id', id)
    await leadEvent({ leadId: id, actorId: me, type: 'note', note })
    return NextResponse.json({ ok: true })
  }

  // ── Boşqa menejerga biriktiriş (faqat admin)
  if (action === 'assign') {
    if (!seesAllLeads(actor!) && !(await supervisorAccess(actor!))?.supervisor) return bad("Lidni faqat admin yoki rahbar boşqaga ötkaza oladi", 403)
    const to = body.employeeId ? String(body.employeeId) : null
    if (to && !UUID_RE.test(to)) return bad('Xodim notöğri')
    await db.from('leads').update({ assigned_to: to, updated_at: now }).eq('id', id)
    await leadEvent({ leadId: id, actorId: me, type: 'assign', details: { from: lead.assigned_to, to } })
    // Yangi mas'ulga — lid unga o'tdi (o'zi o'zini tayinlasa — kerak emas)
    if (to && to !== me && to !== lead.assigned_to) {
      await notifyLead(to, 'Sizga lid berildi', [lead.phone || (lead.instagram ? `@${lead.instagram}` : null) || (lead.telegram ? `@${lead.telegram}` : null), lead.first_message].filter(Boolean).join('\n'), id)
    }
    return NextResponse.json({ ok: true })
  }

  // ── So'rov tafsiloti va kontaktni tahrirlaş
  if (action === 'update') {
    const patch: Record<string, unknown> = { updated_at: now, ...claim }
    if (body.request && typeof body.request === 'object') {
      // Maydonlar — kompaniya sozlamasidan (lib/crm/fields.ts); sozlamada yo'q kalit e'tiborga olinmaydi
      const r = body.request as Record<string, unknown>
      const next: Record<string, unknown> = { ...(lead.request || {}) }
      for (const f of (await getLeadForm()).fields) {
        if (r[f.key] === undefined) continue
        const c = cleanFieldValue(f, r[f.key])
        if ('error' in c) return bad(c.error)
        next[f.key] = c.value
      }
      patch.request = next
    }
    // Kontakt (L7): böş — öçiriladi; notöğri yozilgan bo'lsa — jimgina öçirilmaydi, xato qaytadi
    const filled = (v: unknown) => String(v ?? '').trim() !== ''
    if (body.phone !== undefined) {
      patch.phone = normalizePhone(body.phone)
      if (filled(body.phone) && !patch.phone) return bad('Telefon raqami notöğri')
    }
    if (body.telegram !== undefined) {
      patch.telegram = normalizeHandle(body.telegram)
      if (filled(body.telegram) && !patch.telegram) return bad('Telegram username notöğri')
    }
    if (body.instagram !== undefined) {
      patch.instagram = normalizeHandle(body.instagram)
      if (filled(body.instagram) && !patch.instagram) return bad('Instagram username notöğri')
    }
    const next = { phone: 'phone' in patch ? patch.phone : lead.phone, telegram: 'telegram' in patch ? patch.telegram : lead.telegram, instagram: 'instagram' in patch ? patch.instagram : lead.instagram }
    if (!next.phone && !next.telegram && !next.instagram && !lead.contact_raw) return bad("Telefon, Telegram yoki Instagram'dan kamida bittasi qolişi kerak")
    const { error: e } = await db.from('leads').update(patch).eq('id', id)
    if (e) return bad(e.message)
    // Telegram username kiritildi/özgardi — shu username'ning Telegram chati (bor bo'lsa) lidga boğlanadi
    if (patch.telegram && patch.telegram !== lead.telegram) await linkTelegramChat(id, String(patch.telegram))
    return NextResponse.json({ ok: true })
  }

  // ── Buyurtmaga bog'laş (mavjud buyurtma) → Jarayon
  if (action === 'link_order') {
    const orderId = String(body.orderId || '')
    if (!UUID_RE.test(orderId)) return bad('Buyurtma notöğri')
    const { data: order } = await db.from('orders').select('id, order_number, client_id').eq('id', orderId).maybeSingle()
    if (!order) return bad('Buyurtma topilmadi', 404)
    await db.from('leads').update({
      order_id: order.id, client_id: order.client_id ?? lead.client_id, stage: 'in_progress', updated_at: now,
      first_contact_at: lead.first_contact_at ?? now, reason_id: null, reason_note: null, next_contact_at: null, ...claim,
    }).eq('id', id)
    await leadEvent({ leadId: id, actorId: me, type: 'order_link', fromStage: lead.stage, toStage: 'in_progress', note: order.order_number })
    return NextResponse.json({ ok: true })
  }

  // ── Xato köçirişni qaytariş (10 soniyalik "Qaytariş", L10): faqat özi qilgan OXIRGI köçiriş, 3 daqiqa içida,
  //    lid hali öşa bosqiçda bölsa. Oldingi holat (bosqiç, urinişlar soni, sabab, sana) brauzer yuborgan nusxadan
  if (action === 'undo_move') {
    const p = (body.prev && typeof body.prev === 'object' ? body.prev : {}) as Record<string, unknown>
    const prevStage = String(p.stage || '') as LeadStage
    if (!(LEAD_STAGES as readonly string[]).includes(prevStage)) return bad('Bosqiç notöğri')
    const { data: last } = await db.from('lead_events').select('type, to_stage, actor_id, created_at')
      .eq('lead_id', id).order('created_at', { ascending: false }).limit(1).maybeSingle()
    const l = last as { type: string; to_stage: string | null; actor_id: string | null; created_at: string } | null
    if (!l || l.type !== 'stage' || l.to_stage !== lead.stage || l.actor_id !== me || Date.now() - new Date(l.created_at).getTime() > 3 * 60_000) {
      return bad("Qaytariş vaqti ötib ketdi yoki lid boşqa joyda özgargan. Bosqiçni qölda tanlang.", 409)
    }
    const attempts = Math.max(0, Math.min(Number(lead.attempts) || 0, Math.floor(Number(p.attempts) || 0)))
    const reasonId = typeof p.reason_id === 'string' && UUID_RE.test(p.reason_id) ? p.reason_id : null
    const date = typeof p.next_contact_at === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.next_contact_at) ? p.next_contact_at : null
    const iso = (v: unknown) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null)
    const { error: e } = await db.from('leads').update({
      stage: prevStage, attempts, last_attempt_at: iso(p.last_attempt_at), reason_id: reasonId,
      reason_note: typeof p.reason_note === 'string' ? p.reason_note.slice(0, 1000) : null,
      next_contact_at: date, first_contact_at: iso(p.first_contact_at), updated_at: now,
      result: prevStage === 'won' ? 'won' : null,
      substage: typeof p.substage === 'string' && p.substage ? p.substage : null,
    }).eq('id', id)
    if (e) return bad(e.message, 500)
    await leadEvent({ leadId: id, actorId: me, type: 'stage', fromStage: lead.stage, toStage: prevStage, note: 'Xato köçiriş qaytarildi' })
    return NextResponse.json({ ok: true })
  }

  // ── Arxivga (qölda; asosan "Bekor" lidlar — egasi 28.11: avtomatik arxiv yöq, L13) va arxivdan qaytariş
  if (action === 'archive' || action === 'unarchive') {
    // Menejer faqat yopilgan ("Bekor" yoki "Buyurtma berdi") lidni arxivlaydi — ishdagi lidni arxivga yashirib bo'lmaydi (nazorat). Admin — istalganini
    if (action === 'archive' && lead.stage !== 'lost' && lead.stage !== 'won' && !seesAllLeads(actor!)) {
      return bad("Arxivga faqat yopilgan lid ötkaziladi. Avval natijani belgilang", 403)
    }
    const { error: e } = await db.from('leads').update({ archived_at: action === 'archive' ? now : null, updated_at: now }).eq('id', id)
    if (e) return bad(e.message, 500)
    await leadEvent({ leadId: id, actorId: me, type: 'note', note: action === 'archive' ? 'Arxivga ötkazildi' : 'Arxivdan qaytarildi' })
    return NextResponse.json({ ok: true })
  }

  // ── Birlaştiriş: bitta odamning ikki lidi (masalan biri telefon, biri Instagram orqali) — şu lid qoladi, ikkinçisi unga qöşiladi.
  // Yozişma, aloqa tarixi, vazifalar va suhbat boğlamalari ötadi; qolgan lidda böş bölgan maydonlar ikkinçisidan töladi.
  if (action === 'merge') {
    const otherId = String(body.from || '')
    if (otherId === id) return bad('Lidni özi bilan birlaştirib bölmaydi')
    const o = await loadOwned(actor!, otherId)
    if (!o.lead) return bad(o.err!, o.err === 'Lid topilmadi' ? 404 : 403)
    const other = o.lead
    if ((lead.line === 'uv') !== (other.line === 'uv')) return bad('Lidlar turli yönalişda — birlaştirib bölmaydi')
    if (lead.order_id && other.order_id && lead.order_id !== other.order_id) return bad('Ikkala lidga ham buyurtma boğlangan — birlaştirib bölmaydi')
    if (lead.client_id && other.client_id && lead.client_id !== other.client_id) return bad('Lidlar turli mijozlarga boğlangan — birlaştirib bölmaydi')

    // Yozişma: ikkalasi vaqt böyiça, takrorsiz, oxirgi 300 tasi (lid xabarlari çegarasi bilan bir xil)
    type Msg = { text?: string; at?: string; from?: string; ext?: string }
    const seen = new Set<string>()
    const messages = [...((lead.messages as Msg[]) || []), ...((other.messages as Msg[]) || [])]
      .filter((m) => { const k = m.ext || `${m.at}|${m.from}|${m.text}`; if (seen.has(k)) return false; seen.add(k); return true })
      .sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')))
      .slice(-300)
    const clean = (r: unknown) => Object.fromEntries(Object.entries((r && typeof r === 'object' ? r : {}) as Record<string, unknown>).filter(([, v]) => v !== null && v !== '' && v !== undefined))
    const earliest = (a: unknown, b: unknown) => [a, b].filter(Boolean).map(String).sort()[0] ?? null
    const latest = (a: unknown, b: unknown) => [a, b].filter(Boolean).map(String).sort().pop() ?? null

    // 1) Boğlangan yozuvlar qolgan lidga ötadi (eslatmalar — yöq: ular qayta hisoblanadi, ikkinçi lid bilan birga öçadi)
    for (const table of ['lead_events', 'crm_tasks', 'manychat_contacts', 'tg_business_chats', 'crm_penalties', 'design_requests']) {
      const { error: e } = await db.from(table).update({ lead_id: id }).eq('lead_id', otherId)
      if (e) return bad(`${table}: ${e.message}`, 500)
    }
    // 2) Qolgan lid: böş maydonlar ikkinçisidan töladi
    const { error: upErr } = await db.from('leads').update({
      phone: lead.phone ?? other.phone, telegram: lead.telegram ?? other.telegram, instagram: lead.instagram ?? other.instagram,
      contact_raw: lead.contact_raw ?? other.contact_raw, first_message: lead.first_message ?? other.first_message,
      messages, request: { ...clean(other.request), ...clean(lead.request) },
      client_id: lead.client_id ?? other.client_id, order_id: lead.order_id ?? other.order_id,
      telegram_chat_id: lead.telegram_chat_id ?? other.telegram_chat_id, telegram_bc_id: lead.telegram_bc_id ?? other.telegram_bc_id,
      manychat_contact_id: lead.manychat_contact_id ?? other.manychat_contact_id,
      repeat_count: (Number(lead.repeat_count) || 0) + (Number(other.repeat_count) || 0),
      first_contact_at: earliest(lead.first_contact_at, other.first_contact_at),
      last_inbound_at: latest(lead.last_inbound_at, other.last_inbound_at),
      updated_at: now, ...claim,
    }).eq('id', id)
    if (upErr) return bad(upErr.message, 500)
    // 3) Ikkinçi lid öçadi
    const { error: delErr } = await db.from('leads').delete().eq('id', otherId)
    if (delErr) return bad(delErr.message, 500)
    const otherTitle = other.phone || (other.instagram ? `@${other.instagram}` : other.telegram ? `@${other.telegram}` : 'lid')
    await leadEvent({ leadId: id, actorId: me, type: 'note', note: `Lid birlaştirildi: ${otherTitle}` })
    return NextResponse.json({ ok: true })
  }

  // ── Lidni bazadagi mijozga boğlaş (yoki boğlanişni olib taşlaş: clientId = null). Mijoz kartasidagi sotuv tarixi şu boğlanişdan
  if (action === 'link_client') {
    const cid = body.clientId ? String(body.clientId) : null
    if (cid && !UUID_RE.test(cid)) return bad('Mijoz notöğri')
    let label: string | null = null
    if (cid) {
      const { data: c } = await db.from('clients').select('id, client_code, first_name, last_name, company_name').eq('id', cid).maybeSingle()
      if (!c) return bad('Mijoz topilmadi', 404)
      label = formatClientLabel(c, (c as { client_code?: string }).client_code || '—')
    }
    if ((lead.client_id ?? null) === cid) return NextResponse.json({ ok: true })
    const { error: e } = await db.from('leads').update({ client_id: cid, updated_at: now, ...claim }).eq('id', id)
    if (e) return bad(e.message, 500)
    await leadEvent({ leadId: id, actorId: me, type: 'note', note: cid ? `Mijozga boğlandi: ${label}` : 'Mijoz boğlanişi olib taşlandi', details: { clientId: cid, from: lead.client_id ?? null } })
    return NextResponse.json({ ok: true, clientId: cid })
  }

  // ── Qöşimça bosqiç: asosiy bosqiç özgarmaydi, lid faqat boşqa ustunga ötadi (masalan Jarayon → Taklif yuborildi)
  if (action === 'substage') {
    const sub = body.substage ? String(body.substage) : null
    const cfg = await getStageConfig()
    const target = sub ? cfg.custom.find((c) => c.key === sub) : null
    if (sub && (!target || target.base !== lead.stage)) return bad('Bosqiç notöğri')
    const { error: e } = await db.from('leads').update({ substage: sub, updated_at: now, ...claim }).eq('id', id)
    if (e) return bad(e.message, 500)
    await leadEvent({ leadId: id, actorId: me, type: 'stage', fromStage: lead.stage, toStage: lead.stage, note: `→ ${target ? target.label : cfg.labels[lead.stage as LeadStage]}` })
    return NextResponse.json({ ok: true })
  }

  // ── Bosqiçni özgartiriş (sudraş yoki menyu)
  if (action === 'move') {
    const to = String(body.toStage || '') as LeadStage
    if (!(LEAD_STAGES as readonly string[]).includes(to)) return bad('Bosqiç notöğri')
    const reasonId = body.reasonId ? String(body.reasonId) : null
    const reasonNote = String(body.reasonNote ?? '').trim().slice(0, 1000) || null
    const note = String(body.note ?? '').trim().slice(0, 2000) || null
    // Qöşimça bosqiç (kompaniya sozlamasidan): faqat öz asosiy bosqiçiga mos bölsa saqlanadi; aks holda tozalanadi
    const sub = body.substage ? String(body.substage) : null
    const subOk = sub ? (await getStageConfig()).custom.some((c) => c.key === sub && c.base === to) : false
    if (sub && !subOk) return bad('Bosqiç notöğri')
    // "Buyurtma berdi" — sotuv yopildi: result = 'won' (takroriy murojaat yangi lid bo'ladi), summa so'rov tafsilotiga yoziladi.
    // Boshqa bosqichga qaytsa — result tozalanadi
    const patch: Record<string, unknown> = { stage: to, substage: sub, result: to === 'won' ? 'won' : null, updated_at: now, first_contact_at: lead.first_contact_at ?? (to !== 'new' ? now : null), ...claim }
    let amount: number | null = null
    if (to === 'won' && body.amount !== undefined && body.amount !== null && String(body.amount).trim() !== '') {
      amount = Math.round(Number(String(body.amount).replace(/[\s,]/g, '')))
      if (!Number.isFinite(amount) || amount < 0) return bad('Summa notöğri')
      patch.request = { ...(lead.request || {}), amount: amount || null }
    }
    // Sotuv yopildi, lid hali mijozga boğlanmagan — bazada telefon yoki Telegram bo'yiça mos mijoz bölsa, unga boğlanadi
    // (mijoz kartasidagi sotuv tarixi uçun). Topilmasa — brauzer "Mijozlar bazasiga qöşiş"ni taklif qiladi
    let clientId: string | null = lead.client_id ?? null
    if (to === 'won' && !clientId) {
      clientId = await matchClient({ phone: lead.phone ?? null, telegram: lead.telegram ?? null })
      if (clientId) patch.client_id = clientId
    }

    if (to === 'thinking' || to === 'lost') {
      if (!reasonId || !UUID_RE.test(reasonId)) return bad(to === 'lost' ? 'Bekor sababini tanlang' : 'Sababni tanlang')
      const { data: reason } = await db.from('lead_reasons').select('id, kind').eq('id', reasonId).maybeSingle()
      if (!reason || reason.kind !== to) return bad('Sabab bu bosqiçga mos emas')
      patch.reason_id = reasonId
      patch.reason_note = reasonNote
    } else {
      patch.reason_id = null
      patch.reason_note = null
    }
    if (to === 'thinking') {
      const d = String(body.nextContactAt || '')
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return bad("Keyingi aloqa sanasini tanlang")
      patch.next_contact_at = d
    } else {
      patch.next_contact_at = null
    }
    // Telefonni ko'tarmadi — har ötkaziş bitta urinish, lekin oldingisidan kamida 2 soat ötgan bo'lsa (nazorat).
    // "Kötarmadi"da turgan lidga 2 soat içida qayta bosilsa — rad etiladi; boşqa bosqiçdan kelsa — bosqiç özgaradi, urinish sanalmaydi
    if (to === 'no_answer') {
      if (attemptCounts(lead.last_attempt_at)) {
        patch.attempts = (Number(lead.attempts) || 0) + 1
        patch.last_attempt_at = now
      } else if (lead.stage === 'no_answer') {
        return bad(`Keyingi uriniş oldingisidan ${LEAD_RULES.minAttemptGapHours} soat ötgaç sanaladi`, 409)
      }
    }
    // Aloqa belgisi: natijadan oldin "Qönğiroq"/Telegram/Instagram tugmasi bosilganmi yoki saytdan yozilganmi (oxirgi 24 soat).
    // Telefoniya yöq — qönğiroqni tekşirib bo'lmaydi; hisobotda "tasdiqlanmagan aloqa" sifatida körinadi (nazorat reja, 2-bölim)
    const since = new Date(Date.now() - 86_400_000).toISOString()
    const { count: calls } = await db.from('lead_events').select('id', { count: 'exact', head: true })
      .eq('lead_id', id).eq('type', 'call').gte('created_at', since)
    const wrote = ((lead.messages as { from?: string; at?: string }[]) || []).some((m) => m.from === 'manager' && (m.at || '') >= since)
    const contacted = (calls || 0) > 0 || wrote
    const { error: e } = await db.from('leads').update(patch).eq('id', id)
    if (e) return bad(e.message, 500)
    await leadEvent({
      leadId: id, actorId: me, type: 'stage', fromStage: lead.stage, toStage: to,
      note: [amount ? `Summa: ${amount.toLocaleString('ru-RU').replace(/,/g, ' ')} söm` : null, reasonNote, note].filter(Boolean).join(' — ') || null,
      details: { amount, reasonId, nextContactAt: patch.next_contact_at ?? null, attempts: patch.attempts ?? null, contacted, ...(patch.client_id ? { clientMatched: patch.client_id } : {}) },
    })
    return NextResponse.json({ ok: true, clientId })
  }

  return bad("Notöğri amal")
}

// Javobga server vaqti (Tizim 5, lib/perf/serverTiming.ts)
export const GET = timed(handleGET)
