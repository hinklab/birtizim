import 'server-only'
import { serviceClient } from '@/lib/storage/access'
import { fetchAllRows } from '@/lib/supabase/fetchAll'
import { crmWork, type CrmWork } from '@/lib/crm/obligations'
import { companyServices } from '@/lib/company/integrations'
import { syncCompanyFeatures } from '@/lib/company/configServer'
import { getLeadForm } from '@/lib/crm/leadFormConfig'
import { CONTACT_RE } from '@/lib/crm/igFollowup'
import type { ChatMessage } from '@/lib/crm/telegramBusiness'

// Instagram natijasi (2026-12-02, raqobat tahlili 1-qadami: "avval ölçaymiz"). Bot ishini raqamda körsatadi:
// suhbatlar, raqam/Telegram qoldirganlar ulushi, ish vaqtidan taşqari suhbatlar, eslatma (ig-followup) natijasi,
// Instagram lidlari → buyurtma. Bazaga hech narsa yozmaydi; manba — manychat_contacts (28.11.2026 dan) va leads.

const TZ = 5 * 3600_000
const DAY = 24 * 3600_000

export type IgPeriod = {
  from: string; to: string; days: number
  chats: number; newChats: number; withContact: number; offHours: number; offHoursContact: number; bounced: number
  followups: number; followupReplied: number; followupContact: number
  leads: number; leadsInProgress: number; leadsLost: number; leadsWithOrder: number; leadsWon: number; ordersSum: number
}
export type IgDay = { day: string; chats: number; newChats: number; contacts: number; offHours: number; followups: number }
export type IgNoContact = { contactId: string; name: string | null; lastClient: string; lastAt: string; messages: number; lastFrom: string; followupAt: string | null }
export type IgReport = {
  current: IgPeriod; previous: IgPeriod; byDay: IgDay[]; noContact: IgNoContact[]; dataSince: string | null
  /** Kompaniyaning ish vaqti (hisobotdagi "ish vaqtidan taşqari") */
  work: CrmWork
  /** Eslatma (jim mijozga bot yozadi) — AI bot va ManyChat kaliti ulangan kompaniyada */
  followupOn: boolean
}

type Contact = { contact_id: string; name: string | null; lead_id: string | null; followup_at: string | null; messages: ChatMessage[] | null }
type Lead = { id: string; created_at: string; stage: string; result: string | null; order_id: string | null; manychat_contact_id: string | null; order: { total_amount: number | null } | { total_amount: number | null }[] | null }

const dayOf = (ms: number) => new Date(ms + TZ).toISOString().slice(0, 10)
const dayStart = (day: string) => new Date(`${day}T00:00:00+05:00`).getTime()
/** Kompaniyaning ish vaqti ichidami (Toshkent; Sozlamalar → CRM nazorati) */
function inWorkHours(ms: number) {
  const d = new Date(ms + TZ), w = crmWork()
  return w.days.includes(d.getUTCDay()) && d.getUTCHours() >= w.startHour && d.getUTCHours() < w.endHour
}

function period(contacts: Contact[], leadsById: Map<string, Lead>, leads: Lead[], fromMs: number, toMs: number): IgPeriod {
  const p: IgPeriod = {
    from: dayOf(fromMs), to: dayOf(toMs - 1), days: Math.round((toMs - fromMs) / DAY),
    chats: 0, newChats: 0, withContact: 0, offHours: 0, offHoursContact: 0, bounced: 0,
    followups: 0, followupReplied: 0, followupContact: 0,
    leads: 0, leadsInProgress: 0, leadsLost: 0, leadsWithOrder: 0, leadsWon: 0, ordersSum: 0,
  }
  for (const c of contacts) {
    const msgs = c.messages || []
    const client = msgs.filter((m) => m.from === 'client')
    const inP = client.filter((m) => { const t = Date.parse(m.at); return t >= fromMs && t < toMs })
    const hasContact = Boolean(c.lead_id) || client.some((m) => CONTACT_RE.test(m.text || ''))
    if (inP.length) {
      p.chats++
      if (Date.parse(client[0].at) >= fromMs) p.newChats++
      if (hasContact) p.withContact++
      if (!inWorkHours(Date.parse(inP[0].at))) { p.offHours++; if (hasContact) p.offHoursContact++ }
      // Bir xabar yozib, bot javobidan keyin jim ketgan (kontaktsiz) — bot javobi sifati körsatkiçi
      if (client.length === 1 && !hasContact) p.bounced++
    }
    const fu = c.followup_at ? Date.parse(c.followup_at) : NaN
    if (fu >= fromMs && fu < toMs) {
      p.followups++
      const after = client.filter((m) => Date.parse(m.at) > fu)
      if (after.length) p.followupReplied++
      const lead = c.lead_id ? leadsById.get(c.lead_id) : undefined
      if (after.some((m) => CONTACT_RE.test(m.text || '')) || (lead && Date.parse(lead.created_at) > fu)) p.followupContact++
    }
  }
  for (const l of leads) {
    const t = Date.parse(l.created_at)
    if (!(t >= fromMs && t < toMs)) continue
    p.leads++
    if (l.stage === 'in_progress') p.leadsInProgress++
    if (l.stage === 'lost') p.leadsLost++
    if (l.order_id) { p.leadsWithOrder++; const o = Array.isArray(l.order) ? l.order[0] : l.order; p.ordersSum += Number(o?.total_amount || 0) }
    if (l.result === 'won') p.leadsWon++
  }
  return p
}

/** days — davr uzunligi (kun), endDay — oxirgi kun (Toshkent, kiradi). Oldingi teng davr bilan */
export async function igReport(days: number, endDay: string): Promise<IgReport> {
  const db = serviceClient()
  // Kompaniyaning ish vaqti ("ish vaqtidan taşqari" hisobi) va qöşimçalari
  // Instagram lidlari: kompaniya sozlamasidagi Instagram manbasi yoki ManyChat suhbatiga boğlangan lid
  const [, { igSource }, svc] = await Promise.all([syncCompanyFeatures(), getLeadForm(), companyServices()])
  const toMs = dayStart(endDay) + DAY
  const fromMs = toMs - days * DAY
  const prevFrom = fromMs - days * DAY
  const [contacts, leadRows] = await Promise.all([
    fetchAllRows<Contact>((a, b) => db.from('manychat_contacts').select('contact_id, name, lead_id, followup_at, messages')
      .gte('updated_at', new Date(prevFrom).toISOString()).order('contact_id').range(a, b)),
    fetchAllRows<any>((a, b) => db.from('leads').select('id, created_at, stage, result, order_id, manychat_contact_id, order:orders(total_amount)')
      .or(`source.eq."${igSource.replace(/["\\]/g, '')}",manychat_contact_id.not.is.null`).gte('created_at', new Date(prevFrom).toISOString()).order('id').range(a, b)),
  ])
  const leads = leadRows as Lead[]
  // Sinov kontaktlari (test-dry-…) — faqat raqamli ManyChat id
  const real = contacts.filter((c) => /^\d+$/.test(c.contact_id))
  const leadsById = new Map(leads.map((l) => [l.id, l]))
  // Kontakt bog'langan, lekin davrdan oldin ochilgan lidlar ham eslatma natijasi uchun kerak
  const missing = real.map((c) => c.lead_id).filter((id): id is string => Boolean(id) && !leadsById.has(id!))
  if (missing.length) {
    const { data } = await db.from('leads').select('id, created_at, stage, result, order_id, manychat_contact_id, order:orders(total_amount)').in('id', missing)
    for (const l of (data || []) as unknown as Lead[]) leadsById.set(l.id, l)
  }

  const byDay: IgDay[] = []
  for (let t = fromMs; t < toMs; t += DAY) {
    const e = t + DAY
    const d: IgDay = { day: dayOf(t), chats: 0, newChats: 0, contacts: 0, offHours: 0, followups: 0 }
    for (const c of real) {
      const client = (c.messages || []).filter((m) => m.from === 'client')
      const today = client.filter((m) => { const x = Date.parse(m.at); return x >= t && x < e })
      if (today.length) {
        d.chats++
        if (Date.parse(client[0].at) >= t) d.newChats++
        if (today.some((m) => !inWorkHours(Date.parse(m.at)))) d.offHours++
      }
      // Kontakt shu kuni paydo bo'ldi: xabarda raqam/@ birinchi marta yoki lid ochildi
      const firstC = client.find((m) => CONTACT_RE.test(m.text || ''))
      const lead = c.lead_id ? leadsById.get(c.lead_id) : undefined
      const cAt = Math.min(firstC ? Date.parse(firstC.at) : Infinity, lead ? Date.parse(lead.created_at) : Infinity)
      if (cAt >= t && cAt < e) d.contacts++
      const fu = c.followup_at ? Date.parse(c.followup_at) : NaN
      if (fu >= t && fu < e) d.followups++
    }
    byDay.push(d)
  }

  const noContact: IgNoContact[] = []
  for (const c of real) {
    const msgs = c.messages || []
    const client = msgs.filter((m) => m.from === 'client')
    const last = client[client.length - 1]
    if (!last || Date.parse(last.at) < fromMs || Date.parse(last.at) >= toMs) continue
    if (c.lead_id || client.some((m) => CONTACT_RE.test(m.text || ''))) continue
    noContact.push({ contactId: c.contact_id, name: c.name, lastClient: (last.text || '').slice(0, 160), lastAt: last.at, messages: msgs.length, lastFrom: msgs[msgs.length - 1].from, followupAt: c.followup_at })
  }
  noContact.sort((a, b) => b.lastAt.localeCompare(a.lastAt))

  const firstAt = real.flatMap((c) => (c.messages || []).slice(0, 1).map((m) => m.at)).sort()[0]
  return {
    current: period(real, leadsById, leads, fromMs, toMs),
    previous: period(real, leadsById, leads, prevFrom, fromMs),
    byDay: byDay.reverse(),
    noContact,
    dataSince: firstAt ? dayOf(Date.parse(firstAt)) : null,
    work: crmWork(),
    followupOn: Boolean(svc.aiBotUrl && svc.manychatApiKey),
  }
}
