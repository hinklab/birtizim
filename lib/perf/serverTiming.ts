import 'server-only'

// Server vaqti o'lchovi (Tizim 5, 2026-12-17). Sayt jurnali (perf_events) xodimlarda so'rov 2+ soniya kutishini ko'rsatdi,
// lekin bu vaqt qayerga ketishi noma'lum edi: serverning "uyg'onishi" (cold start), kodning o'zi yoki tarmoq.
// Javobga Server-Timing sarlavhasi qo'shiladi, brauzer uni sekin so'rov yozuvi yoniga yozadi (lib/perf/report.ts):
//   app   — handler ishlagan vaqt (ms);
//   cold  — shu server nusxasining birinchi so'rovi bo'lsa: nusxa ishga tushganidan beri o'tgan vaqt (ms).
// Hech narsa yozmaydi va so'rovni sekinlashtirmaydi.

type G = { __tzBootAt?: number; __tzServed?: number }
const g = globalThis as G
g.__tzBootAt ??= Date.now()

type Handler<A extends unknown[]> = (...args: A) => Promise<Response>

/** Route handler'ni o'raydi: javobga Server-Timing qo'shadi. Xato bo'lsa — o'zgarishsiz o'tkazadi */
export function timed<A extends unknown[]>(handler: Handler<A>): Handler<A> {
  return async (...args: A) => {
    const start = Date.now()
    const first = !g.__tzServed
    g.__tzServed = (g.__tzServed || 0) + 1
    const res = await handler(...args)
    try {
      const parts = [`app;dur=${Date.now() - start}`]
      if (first) parts.push(`cold;dur=${start - (g.__tzBootAt || start)}`)
      res.headers.append('Server-Timing', parts.join(', '))
    } catch { /* o'zgartirib bo'lmaydigan javob — o'lchovsiz */ }
    return res
  }
}

/**
 * Handler ichidagi qadamlar vaqti (Tizim 10, 2026-12-19): qaysi qismi sekinligini bilish uchun.
 *   const t = steps(); const actor = await t.run('actor', getFileActor()); ... return t.apply(res)
 * Javobga Server-Timing qatori qo'shiladi (brauzer uni sekin so'rov yozuviga yozadi). Parallel qadamlar ham o'lchanadi.
 */
export function steps() {
  const marks: [string, number][] = []
  return {
    async run<T>(name: string, p: Promise<T> | PromiseLike<T>): Promise<T> {
      const s = Date.now()
      try { return await p } finally { marks.push([name, Date.now() - s]) }
    },
    add(name: string, ms: number) { marks.push([name, Math.round(ms)]) },
    apply<R extends Response>(res: R): R {
      try { if (marks.length) res.headers.append('Server-Timing', marks.map(([n, d]) => `${n};dur=${d}`).join(', ')) } catch { /* o'lchovsiz */ }
      return res
    },
  }
}
