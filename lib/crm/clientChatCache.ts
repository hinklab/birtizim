'use client'

// Mijoz oynasidagi yozişma keşi (2026-11-30). Oyna qayta ochilganda oxirgi nusxa DARHOL ko'rinadi,
// yangisi orqada yuklanadi (stale-while-revalidate). Sichqoncha mijoz qatoriga kelganda — oldindan yuklanadi.
// Xotirada + sessionStorage'da (vkladka yopilguncha; sahifa yangilansa ham qoladi), oxirgi MAX_ENTRIES mijoz.

export type CachedClientChat = {
  messages: any[]
  telegram: { chat_id: number; username: string | null; name: string | null } | null
  instagram: { contact_id: string; username: string | null; name: string | null; lead_id: string | null } | null
  telegram_handle: string | null
  lead_ids?: string[]
}

const STORE_KEY = 'pf.clientChat.v1'
const MAX_ENTRIES = 15
/** Oldindan yuklash: shundan yangi nusxa bo'lsa — qayta so'ralmaydi */
const PREFETCH_FRESH_MS = 30_000

type Entry = { data: CachedClientChat; at: number }
const mem = new Map<string, Entry>()
const inflight = new Map<string, Promise<CachedClientChat>>()
let restored = false

function restore() {
  if (restored || typeof window === 'undefined') return
  restored = true
  try {
    const raw = sessionStorage.getItem(STORE_KEY)
    if (!raw) return
    for (const [id, e] of JSON.parse(raw) as [string, Entry][]) mem.set(id, e)
  } catch { /* buzilgan bo'lsa — e'tiborsiz */ }
}

function persist() {
  try {
    sessionStorage.setItem(STORE_KEY, JSON.stringify(Array.from(mem.entries())))
  } catch {
    // Joy tugasa — eng eski yarmi tashlanadi va yana uriniladi
    const keep = Array.from(mem.entries()).sort((a, b) => b[1].at - a[1].at).slice(0, Math.ceil(mem.size / 2))
    mem.clear()
    for (const [k, v] of keep) mem.set(k, v)
    try { sessionStorage.setItem(STORE_KEY, JSON.stringify(keep)) } catch { /* bo'lmasa — faqat xotirada */ }
  }
}

function put(id: string, data: CachedClientChat) {
  mem.delete(id) // oxiriga — eng yangi
  mem.set(id, { data, at: Date.now() })
  while (mem.size > MAX_ENTRIES) mem.delete(mem.keys().next().value as string)
  persist()
}

/** Keşdagi nusxa (bo'lmasa null) */
export function getCachedClientChat(id: string): CachedClientChat | null {
  restore()
  return mem.get(id)?.data ?? null
}

/** Serverdan yuklash; bir mijoz uchun bir vaqtda faqat bitta so'rov (takror chaqiruvlar shu so'rovni kutadi) */
export function fetchClientChat(id: string): Promise<CachedClientChat> {
  restore()
  const running = inflight.get(id)
  if (running) return running
  const p = (async () => {
    const r = await fetch(`/api/clients/chat?id=${encodeURIComponent(id)}`, { cache: 'no-store' })
    const j = await r.json().catch(() => null)
    if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
    put(id, j as CachedClientChat)
    return j as CachedClientChat
  })().finally(() => inflight.delete(id))
  inflight.set(id, p)
  return p
}

/** Sichqoncha qatorga kelganda: yangi nusxa bo'lmasa — orqada yuklab qo'yadi (xatolar jim) */
export function prefetchClientChat(id: string) {
  restore()
  const e = mem.get(id)
  if (inflight.has(id) || (e && Date.now() - e.at < PREFETCH_FRESH_MS)) return
  fetchClientChat(id).catch(() => {})
}
