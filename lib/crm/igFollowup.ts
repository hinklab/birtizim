import 'server-only'
import { serviceClient } from '@/lib/storage/access'
import type { ChatMessage } from '@/lib/crm/telegramBusiness'
import { companyServices } from '@/lib/company/integrations'
import { aiBot, botPaused, recordMessages, sendInstagramText } from '@/lib/crm/manychat'

// Instagram: jim qolgan mijozga BITTA eslatma (L23, 2026-12-01, egasi: "talab bor taklif yo'q").
// Mijoz raqam/Telegram qoldirmagan, oxirgi so'z botda, ~1 soat javob yo'q → Worker /followup suhbatga mos matn yozadi
// (mijoz "kerak emas" degan bo'lsa — SKIP) → ManyChat sendContent orqali yuboriladi → CRM suhbatiga bot xabari bo'lib yoziladi.
// pg_cron `ig-followup` (20261218) har 10 daqiqada, har kuni 09:00–20:59 Toshkent çaqiradi.

/** Mijozning oxirgi xabaridan shuncha vaqt o'tgach */
const AFTER_MS = 60 * 60_000
/** Instagram: mijozning oxirgi xabaridan 24 soat o'tsa erkin yozib bo'lmaydi — zaxira bilan */
const WINDOW_MS = 23 * 60 * 60_000
/** Bir mijozga keyingi eslatma — kamida shuncha vaqtdan keyin (yangi jimlik bo'lsa ham) */
const REPEAT_MS = 7 * 24 * 60 * 60_000
/** Bir çaqiruvda ko'pi bilan (Vercel vaqti — 30 s) */
const PER_RUN = 6

/** Mijoz xabarida telefon raqami yoki @username (Telegram) — kontakt qoldirgan (igReport.ts ham ishlatadi) */
export const CONTACT_RE = /(?:\+?998[\s\-()]*)?\(?\d{2}\)?[\s-]*\d{3}[\s-]*\d{2}[\s-]*\d{2}|(?:^|[^\w])@[A-Za-z][A-Za-z0-9_]{3,31}/

type Row = { contact_id: string; ig_username: string | null; name: string | null; lead_id: string | null; messages: ChatMessage[] | null; followup_at?: string | null }
export type FollowupCandidate = { contactId: string; name: string | null; lastClient: string; minutes: number }

/** Tashkent soati 09:00–20:59 mi */
export function followupHours(now: number): boolean {
  const h = new Date(now + 5 * 3600_000).getUTCHours()
  return h >= 9 && h < 21
}

/** Kimga eslatma vaqti keldi (yozmaydi) */
export async function followupCandidates(now = Date.now()): Promise<FollowupCandidate[]> {
  const since = new Date(now - WINDOW_MS).toISOString()
  const { data, error } = await serviceClient().from('manychat_contacts').select('*')
    .is('lead_id', null).gte('updated_at', since).order('updated_at', { ascending: true }).limit(500)
  if (error) throw new Error(error.message)
  const out: FollowupCandidate[] = []
  for (const c of (data || []) as Row[]) {
    if (!/^\d+$/.test(c.contact_id)) continue
    const msgs = c.messages || []
    const last = msgs[msgs.length - 1]
    if (!last || last.from !== 'bot') continue
    const client = msgs.filter((m) => m.from === 'client')
    const lastClient = client[client.length - 1]
    if (!lastClient) continue
    const ago = now - new Date(lastClient.at).getTime()
    if (!(ago >= AFTER_MS && ago <= WINDOW_MS)) continue
    if (client.some((m) => CONTACT_RE.test(m.text || ''))) continue
    if (msgs.some((m) => m.from === 'manager')) continue
    if (c.followup_at && now - new Date(c.followup_at).getTime() < REPEAT_MS) continue
    out.push({ contactId: c.contact_id, name: c.name, lastClient: lastClient.text || '', minutes: Math.round(ago / 60_000) })
  }
  return out
}

/** Worker'dan eslatma matni. dry — Worker tarixiga yozmaydi */
async function workerFollowup(contactId: string, dry: boolean): Promise<{ reply: string; skip?: string }> {
  const bot = await aiBot()
  if (!bot) return { reply: '', skip: 'AI bot ulanmagan' }
  const r = await fetch(bot.followupUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-bot-secret': bot.secret || '' },
    body: JSON.stringify({ contact_id: contactId, dry }),
    signal: AbortSignal.timeout(14_000),
  })
  const j = await r.json().catch(() => null)
  if (!r.ok) return { reply: '', skip: `worker ${r.status}` }
  return { reply: String(j?.reply || '').trim(), skip: j?.skip }
}

export type FollowupResult = { contactId: string; sent: boolean; text?: string; skip?: string; error?: string }

/**
 * Eslatmalarni yuborish. dry — hech narsa yozmaydi va yubormaydi (Worker matni ko'rsatiladi).
 * Yuborishdan OLDIN followup_at qo'yiladi (ikki çaqiruv bir mijozga ikki marta yozmasin); xato bo'lsa ham qayta urinmaydi
 */
export async function runFollowups(opts: { dry?: boolean; now?: number } = {}): Promise<FollowupResult[]> {
  const now = opts.now ?? Date.now()
  // Kompaniyada AI bot yoki ManyChat API kaliti yo'q — eslatma yozilmaydi va mijozlar "eslatildi" deb belgilanmaydi
  const svc = await companyServices()
  if (!svc.aiBotUrl || !svc.manychatApiKey) return []
  const db = serviceClient()
  const out: FollowupResult[] = []
  for (const c of (await followupCandidates(now)).slice(0, PER_RUN)) {
    if (await botPaused(c.contactId).catch(() => false)) { out.push({ contactId: c.contactId, sent: false, skip: 'bot_paused' }); continue }
    if (!opts.dry) {
      const { data: claimed } = await db.from('manychat_contacts').update({ followup_at: new Date(now).toISOString() })
        .eq('contact_id', c.contactId).or(`followup_at.is.null,followup_at.lt.${new Date(now - REPEAT_MS).toISOString()}`)
        .select('contact_id')
      if (!claimed?.length) continue
    }
    let w: { reply: string; skip?: string }
    try { w = await workerFollowup(c.contactId, !!opts.dry) } catch (e: any) { w = { reply: '', skip: `worker: ${e?.message || e}` } }
    if (!w.reply) { out.push({ contactId: c.contactId, sent: false, skip: w.skip || 'empty' }); continue }
    if (opts.dry) { out.push({ contactId: c.contactId, sent: false, text: w.reply, skip: 'dry' }); continue }
    const err = await sendInstagramText(c.contactId, w.reply)
    if (err) { console.error('ig followup send:', c.contactId, err); out.push({ contactId: c.contactId, sent: false, text: w.reply, error: err }); continue }
    await recordMessages({ id: c.contactId, ig_username: null, name: c.name, text: null },
      [{ text: w.reply, at: new Date().toISOString(), from: 'bot', channel: 'instagram' }]).catch((e) => console.error('ig followup record:', e?.message || e))
    out.push({ contactId: c.contactId, sent: true, text: w.reply })
  }
  return out
}
