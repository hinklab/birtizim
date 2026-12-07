import 'server-only'

/**
 * Javob foydalanuvchiga ketgandan keyin bajariladigan iş (bildirişnoma, Tarix, Telegram, bonus).
 * Foydalanuvchi ular tugashini kutmaydi — "Bajarildi"/köçiriş tezroq javob beradi.
 *
 *   await afterResponse('track', () => Promise.allSettled([notifyNewWork(...), notifyClient(...)]))
 *
 * Qayerda qanday:
 *  • Vercel — so'rov konteksti orqali `waitUntil`: funksiya iş tugaguncha yopilmaydi (@vercel/functions xuddi şunday qiladi).
 *  • Doimiy server (lokal `next dev`/`next start`) — jarayon yaşaydi, iş fonda davom etadi.
 *  • Vercel, lekin kontekst topilmadi — avvalgidek kutiladi (iş yöqolib qolmasin).
 */
type RequestContext = { waitUntil?: (p: Promise<unknown>) => void }

export async function afterResponse(label: string, task: () => Promise<unknown>): Promise<void> {
  const run = () => task().catch((e: any) => console.error(`afterResponse(${label}):`, e?.message || e))
  const holder = (globalThis as Record<symbol, { get?: () => RequestContext | undefined } | undefined>)[Symbol.for('@vercel/request-context')]
  const ctx = holder?.get?.()
  if (ctx?.waitUntil) {
    ctx.waitUntil(run())
    return
  }
  if (!process.env.VERCEL) {
    void run()
    return
  }
  await run()
}
