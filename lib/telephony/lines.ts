// Umumiy raqamlar (2026-12-12): kompaniyaning bitta telefon raqamidan bir necha xodim gaplashadi (masalan BF'da
// 77 010 66 00 — Alisher va Hafizullo). Bunday raqamdagi qo'ng'iroq bitta xodimga emas, JAMOA qatoriga yoziladi
// (Analitikadagi jamoa qatori, crm_settings 'sales_plan' → rows) va qatorning har a'zosi gaplashgan hisoblanadi.
//
// Sozlama: integrations.moizvonki_lines — { '<raqamning oxirgi 9 raqami>': 'row:<qator id>' | '<xodim id>' }.
// Qo'ng'iroq yozuvida: calls.raw.src_number — Moi zvonki bergan raqam, raw.line — kalit, raw.team — qator id.

/** Raqam kaliti: oxirgi 9 raqam (+998 77 010 66 00, 998770106600, 770106600 — hammasi bitta kalit) */
export function lineKey(n: unknown): string | null {
  const d = String(n ?? '').replace(/\D/g, '')
  return d.length >= 9 ? d.slice(-9) : d.length >= 7 ? d : null
}

export const TEAM_PREFIX = 'row:'

/** Raqam kimga tegishli: jamoa qatori yoki xodim (sozlanmagan bo'lsa — hech kim) */
export function resolveLine(lines: Record<string, string> | undefined, src: unknown): { team: string | null; employeeId: string | null; line: string | null } {
  const line = lineKey(src)
  const target = line ? lines?.[line] : undefined
  if (!target) return { team: null, employeeId: null, line }
  return target.startsWith(TEAM_PREFIX) ? { team: target.slice(TEAM_PREFIX.length), employeeId: null, line } : { team: null, employeeId: target, line }
}

/** '770106600' → '+998 77 010 66 00' */
export function formatLine(n: unknown): string {
  const k = lineKey(n)
  if (!k) return String(n ?? '')
  return k.length === 9 ? `+998 ${k.slice(0, 2)} ${k.slice(2, 5)} ${k.slice(5, 7)} ${k.slice(7)}` : k
}
