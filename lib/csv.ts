// Excel bilan almashish: CSV yozish va o'qish (brauzerda). Alohida kutubxonasiz.
// Yozish: UTF-8 BOM + nuqtali vergul — O'zbekiston/Rossiya sozlamasidagi Excel ustunlarni to'g'ri ajratadi.
// O'qish: ajratuvchi (; , yoki tab) birinchi qatordan aniqlanadi; qo'shtirnoq ichidagi ajratuvchi va qator uzilishi saqlanadi.

const cell = (v: unknown) => {
  const s = v == null ? '' : String(v)
  // Formula in'yeksiyasidan himoya: =, +, -, @ bilan boshlangan matn Excel'da formula bo'lib ishlamasin (telefon +998… bundan mustasno)
  const safe = /^[=@]/.test(s) || (/^[+-]/.test(s) && !/^[+-]?[\d\s().-]+$/.test(s)) ? `'${s}` : s
  return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  return '﻿' + [headers, ...rows].map((r) => r.map(cell).join(';')).join('\r\n')
}

export function downloadCsv(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** CSV matni → qatorlar (birinchi qator — sarlavha). Bo'sh qatorlar tashlanadi. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '')
  const first = src.split(/\r?\n/, 1)[0] || ''
  const count = (ch: string) => first.split(ch).length - 1
  const sep = count('\t') > count(';') && count('\t') > count(',') ? '\t' : count(';') >= count(',') ? ';' : ','
  const rows: string[][] = []
  let row: string[] = [], cur = '', quoted = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cur += '"'; i++ }
      else if (c === '"') quoted = false
      else cur += c
    } else if (c === '"') quoted = true
    else if (c === sep) { row.push(cur); cur = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(cur); cur = ''
      if (row.some((x) => x.trim())) rows.push(row)
      row = []
    } else cur += c
  }
  row.push(cur)
  if (row.some((x) => x.trim())) rows.push(row)
  return rows.map((r) => r.map((x) => x.trim()))
}
