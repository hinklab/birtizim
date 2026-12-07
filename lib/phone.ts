// O'zbekiston telefon raqami: yozish paytida "+998 90 123 45 67" ko'rinishiga keltiriladi.
// Faqat raqamlar qabul qilinadi (harf va boshqa belgilar tushib qoladi), bo'sh joylar o'zi qo'yiladi.

/** Formatlanmagan 9 ta mahalliy raqam (operator kodi + raqam) */
export function uzPhoneDigits(input: string): string {
  const raw = String(input || '')
  let digits = raw.replace(/\D/g, '')
  // "+998 ..." yoki to'liq 12 xonali raqam — davlat kodi olib tashlanadi.
  // "998" bilan boshlangan 9 xonali mahalliy raqam (masalan 99 8xx xx xx) — tegilmaydi.
  if (digits.startsWith('998') && (raw.trim().startsWith('+') || digits.length > 9)) digits = digits.slice(3)
  return digits.slice(0, 9)
}

/** "901234567" / "+998901234567" → "+998 90 123 45 67". Oxirida bo'sh joy qoldirmaydi (Backspace qotib qolmasin) */
export function formatUzPhone(input: string): string {
  const d = uzPhoneDigits(input)
  if (!d) return ''
  const groups = [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean)
  return `+998 ${groups.join(' ')}`
}

/**
 * Telefon maydonining onChange'i uchun: formatlangan qiymatni qaytaradi va kursorni joyida saqlaydi
 * (o'rtadan tahrirlaganda oxiriga sakramaydi). Ishlatish: onChange={(e) => setPhone(phoneInput(e))}
 */
export function phoneInput(e: { target: HTMLInputElement }): string {
  const el = e.target
  let raw = el.value
  let caret = el.selectionStart ?? raw.length
  // Backspace bo'sh joyni o'chirgan bo'lsa (raqamlar o'zgarmagan) — undan oldingi raqam o'chadi,
  // aks holda formatlagich bo'sh joyni qaytarib qo'yadi va Backspace "ishlamay" qoladi
  const prev = el.dataset.phonePrev ?? ''
  if (prev && raw.length === prev.length - 1 && caret > 0 && uzPhoneDigits(raw) === uzPhoneDigits(prev)) {
    let i = caret - 1
    while (i >= 0 && !/\d/.test(raw[i])) i--
    if (i >= 0 && i >= (raw.startsWith('+998') ? 4 : 0)) {
      raw = raw.slice(0, i) + raw.slice(i + 1)
      caret = i
    }
  }
  const next = formatUzPhone(raw)
  el.dataset.phonePrev = next
  // Kursorgacha nechta "mahalliy" raqam bor edi — formatlangandan keyin shuncha raqamdan keyin qo'yiladi
  const before = formatUzPhone(raw.slice(0, caret))
  const digitsBefore = before ? uzPhoneDigits(before).length : 0
  // React qiymatni yozib bo'lgach (kursor oxiriga ketadi) — joyiga qaytaramiz
  setTimeout(() => {
    if (document.activeElement !== el) return
    let pos = next.startsWith('+998') ? 4 : 0
    for (let seen = 0; pos < next.length && seen < digitsBefore; pos++) if (/\d/.test(next[pos])) seen++
    el.setSelectionRange(pos, pos)
  }, 0)
  return next
}
