// Takroriy yuborishdan himoya (Tizim 4): javob yo'lda yo'qolsa (internet uzildi), xodim tugmani qayta bosadi —
// server shu raqam bo'yicha "bu allaqachon yozilgan" ekanini biladi (lib/activity/requestOnce.ts).
// Ma'lumot o'zgarsa — yangi raqam (bu endi boshqa amal). Muvaffaqiyatdan keyin ref.current = null qilinadi:
// xuddi shunday ikkinchi kirim ataylab kiritilsa, u takror deb hisoblanmasin.

export type RequestRef = { current: { key: string; id: string } | null }

export function requestIdFor(ref: RequestRef, payload: unknown): string {
  const key = JSON.stringify(payload)
  if (ref.current?.key !== key) ref.current = { key, id: crypto.randomUUID() }
  return ref.current!.id
}
