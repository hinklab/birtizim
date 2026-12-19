// Sekin so'rov sayt aybimi yoki xodimning internetimi (Tizim 10, 2026-12-19).
// 19.12 da bitta xodimning interneti 1,5 daqiqa uzildi: 10 ta so'rov 5–93 s osilib turdi va diagnostika yarim soatni
// «Yomon» deb ko'rsatdi, sayt esa ishlab turgan edi. Bunday yozuvlar alohida sanaladi va ballga kirmaydi.
// Sof funksiya (baza va tarmoqsiz) — tests/perfClassify.test.ts.

export type PerfRow = {
  kind: string
  duration_ms: number
  detail?: string | null
  /** Brauzer bahosi (navigator.connection): serverga borib-kelish, ms */
  rtt?: number | null
  /** Brauzer bahosi: tezlik, Mbit/s */
  downlink?: number | null
}

const num = (detail: string, label: string) => {
  const m = new RegExp(`${label} (\\d+)`).exec(detail)
  return m ? Number(m[1]) : 0
}

/** Yozuvdagi vaqtlar: kutiş (server javobigacha), yuklaş, navbat (so'rov ketguncha), server o'zi sarflagani */
export function requestParts(detail: string | null | undefined) {
  const d = detail || ''
  const wait = num(d, 'kutiş'), down = num(d, 'yuklaş'), queue = num(d, 'navbat')
  // «server: mw-auth 5, mw-company 739, app 647, …» — faqat umumiy qadamlar (ichki qadamlar app ichida)
  const server = num(d, 'mw-auth') + num(d, 'mw-company') + num(d, ' app')
  return { wait, down, queue, server, known: wait > 0, hasApp: / app \d+/.test(d) }
}

/**
 * true — sekinlik sababi internet yoki brauzer navbati (sayt/server emas):
 *  1. brauzer o'zi internetni juda sekin deb baholagan (javob 1 s+ yoki tezlik 0,3 Mbit/s dan past);
 *  2. so'rov 10 s+ davom etgan, server esa buning yarmini ham sarflamagan (server so'rovlari bunchalik uzoq ishlamaydi);
 *  3. vaqtning asosiy qismi so'rov ketguncha navbatda o'tgan (oldindan yuklash yoki band ulanish);
 *  4. server tez javob bergan, lekin javob brauzerga 3 s+ kech yetib kelgan.
 */
export function isNetworkEvent(r: PerfRow): boolean {
  if (r.kind !== 'request') return false
  if ((r.rtt != null && r.rtt >= 1000) || (r.downlink != null && r.downlink > 0 && r.downlink <= 0.3)) return true
  const { wait, down, queue, server, known, hasApp } = requestParts(r.detail)
  if (r.duration_ms >= 10_000 && server < r.duration_ms / 2) return true
  if (!known) return false
  const stalled = queue || Math.max(0, r.duration_ms - wait - down)
  if (stalled >= 1500 && stalled >= r.duration_ms / 2) return true
  // Faqat server vaqti o'lchangan so'rovlarda (app): o'lchanmaganida kutish serverning o'zi bo'lishi mumkin
  if (hasApp && wait - server >= 3000) return true
  return false
}

/** Bir xil yozuv ikki marta kelgani (internet uzilganda brauzer to'plamni qayta yuboradi) — kalit bo'yicha ajratiladi */
export const dupKey = (r: { employee_id?: string | null; kind: string; page: string; duration_ms: number; detail?: string | null }) =>
  `${r.employee_id || '-'}|${r.kind}|${r.page}|${r.duration_ms}|${r.detail || ''}`

/** Bitta harakatning bo'laklari: tugma (keydown/keypress/keyup) va bosish (pointerdown/pointerup/click) */
const inputFamily = (name: string | null | undefined) =>
  /^key(down|press|up)$/.test(name || '') ? 'key' : /^(pointer(down|up)|mouse(down|up)|click|touch(start|end))$/.test(name || '') ? 'tap' : null

/**
 * Eski brauzer kodi bitta harakatni bo'laklari bo'yicha 2–3 ta «kech javob» qilib yozardi (19.12 gacha). Bir to'plamda
 * (bir xil vaqt) kelgan, bitta oiladan va davomiyligi yaqin (≤ 300 ms farq) yozuvlar bitta sanaladi — eng uzuni qoladi.
 */
export function mergeInteractions<T extends { employee_id?: string | null; kind: string; page: string; duration_ms: number; detail?: string | null; created_at: string }>(rows: T[]): T[] {
  const seen = new Map<string, T[]>()
  const out: T[] = []
  for (const r of rows) {
    const fam = r.kind === 'input' ? inputFamily(r.detail) : null
    if (!fam) { out.push(r); continue }
    const k = `${r.employee_id || '-'}|${r.page}|${r.created_at}|${fam}`
    const list = seen.get(k) || []
    const twin = list.find((x) => Math.abs(x.duration_ms - r.duration_ms) <= 300)
    if (twin) { if (r.duration_ms > twin.duration_ms) twin.duration_ms = r.duration_ms; continue }
    list.push(r); seen.set(k, list); out.push(r)
  }
  return out
}
