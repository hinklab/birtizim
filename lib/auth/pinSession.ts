'use client'

// PIN qulfi holati brauzerda:
//  • "ochiq" belgisi faqat sahifa xotirasida — sahifa yangilansa (F5), sayt qayta ochilsa yoki yangi vkladka ochilsa,
//    PIN yoqilgan xodimdan PIN yana so'raladi. Sayt ichida bo'limdan bo'limga o'tish — qayta so'ramaydi;
//  • login va parol bilan kirilganda — bir martalik ruxsat (sessionStorage 'pf-pass-once'): kirishdan keyingi
//    birinchi ochilishda PIN so'ralmaydi, belgi darhol o'chiriladi;
//  • localStorage 'pf-pin-on' — PIN yoqilganmi (sahifa ochilishi bilan qopqoq darhol chiqishi uchun; haqiqiy holat serverda).

const PASS = 'pf-pass-once'
const HINT = 'pf-pin-on'

const safe = <T,>(fn: () => T, fallback: T): T => { try { return fn() } catch { return fallback } }

let unlocked = false

export const isUnlocked = () => unlocked
export const pinHint = () => safe(() => localStorage.getItem(HINT) === '1', false)
export function setPinHint(on: boolean) {
  safe(() => (on ? localStorage.setItem(HINT, '1') : localStorage.removeItem(HINT)), undefined)
}

export function markUnlocked() {
  unlocked = true
}

/** Chiqishda — qulflanadi */
export function clearUnlocked() {
  unlocked = false
  safe(() => sessionStorage.removeItem(PASS), undefined)
}

/** Login va parol bilan kirildi — keyingi (birinchi) ochilishda PIN so'ralmaydi */
export function markLoginPass() {
  safe(() => sessionStorage.setItem(PASS, '1'), undefined)
}

/** Bir martalik ruxsat bormi (bor bo'lsa — darhol o'chiriladi) */
export function consumeLoginPass(): boolean {
  return safe(() => {
    if (sessionStorage.getItem(PASS) !== '1') return false
    sessionStorage.removeItem(PASS)
    return true
  }, false)
}
