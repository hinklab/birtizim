import 'server-only'
import { createHash } from 'node:crypto'
import type { NextRequest } from 'next/server'
import { companyBySecret } from '@/lib/company/integrations'
import type { LeadLine } from '@/lib/crm/leads'
import type { ChatMessage } from '@/lib/crm/telegramBusiness'

// Tashqi bot (Instagram ko'prigi, sayt formasi) — lid qabul qilish (/api/leads/ingest) va suhbatga yozish (/api/leads/chat)
// uchun umumiy: kalit va xabarlar formati.

/**
 * Kalit qaysi kompaniya va liniyaniki: kompaniyaning lid kaliti (Sozlamalar → Tashqi ulanishlar) yoki eski LEADS_INGEST_SECRET —
 * asosiy liniya; UV kaliti (LEADS_INGEST_SECRET_UV) — UV liniyasi. Mos kelmasa — null
 */
export async function ingestAuth(req: NextRequest): Promise<{ companyId: string; line: LeadLine } | null> {
  const got = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '') || req.headers.get('x-leads-secret') || ''
  const main = await companyBySecret('ingest', got)
  if (main) return { companyId: main, line: 'main' }
  const uv = await companyBySecret('ingest_uv', got)
  if (uv) return { companyId: uv, line: 'uv' }
  return null
}

const FROM: Record<string, ChatMessage['from']> = {
  client: 'client', user: 'client', customer: 'client',
  bot: 'bot', assistant: 'bot',
  manager: 'manager',
}

/**
 * Botdan kelgan xabarlar ro'yxati. Element — matn (eski format: mijoz xabari, vaqti — hozir) yoki
 * { text, from: 'client'|'bot'|'manager', at: ISO } (to'liq suhbat). `from` yoki `at` berilgan xabar "tuzilgan" hisoblanadi:
 * unga takrorlanmaslik belgisi (ext) qo'yiladi — o'sha xabar qayta yuborilsa suhbatga ikki marta tushmaydi.
 */
export function parseChatItems(raw: unknown, channel: ChatMessage['channel'], now: string, max = 100) {
  let structured = false
  const items: ChatMessage[] = []
  for (const m of Array.isArray(raw) ? raw : []) {
    const obj = m && typeof m === 'object' ? (m as { text?: unknown; from?: unknown; role?: unknown; at?: unknown }) : null
    const text = String((obj ? obj.text : m) ?? '').trim().slice(0, 4000)
    if (!text) continue
    const role = obj ? String(obj.from ?? obj.role ?? '').toLowerCase() : ''
    const atRaw = obj?.at ? new Date(String(obj.at)) : null
    const at = atRaw && !Number.isNaN(atRaw.getTime()) ? atRaw.toISOString() : now
    if (obj && (role || atRaw)) {
      structured = true
      const from = FROM[role] ?? 'client'
      const ext = `ext:${from}:${at}:${createHash('sha1').update(text).digest('hex').slice(0, 12)}`
      items.push({ text, at, from, channel, ext })
    } else {
      items.push({ text, at, from: 'client', channel })
    }
  }
  return { items: items.slice(-max), structured }
}
