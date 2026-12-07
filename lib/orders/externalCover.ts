// "Muqova tashqarida chiqadi" qoidasi (egasi, 2026-11-27).
// Ba'zi mijozlarning muqovasi bizda emas, boshqa joyda bosiladi va tayyor holda keladi. Bunday buyurtmaga
// muqova sifatida RASM (png/jpg/webp) yuklanadi — shu o'zi belgi:
//  • kartalar tepasida "Muqova bosmasi yo'q — tashqaridan keladi" yozuvi chiqadi;
//  • Bosma Muqova uchun KPI ball yozilmaydi (Bajarildi bosilsa ham — 0);
//  • bosmaga o'tish uchun muqova Corel (.cdr) fayli talab qilinmaydi;
//  • laminatsiya, begovka, termokley va boshqa bosmadan keyingi ishlar odatdagidek (ballari ham).

/** Muqova fayli rasm ekanini aniqlash (fayl nomi bo'yicha) */
export const COVER_IMAGE_RE = /\.(png|jpe?g|webp)$/i

/** Buyurtmada muqova sifatida rasm yuklanganmi (taxta so'rovidagi `cover_imgs` bo'yicha) */
export function hasExternalCover(order: { cover_imgs?: unknown[] | null } | null | undefined): boolean {
  return Boolean(order?.cover_imgs && order.cover_imgs.length > 0)
}

export const EXTERNAL_COVER_NOTE = "Muqova bosmasi yöq — taşqaridan keladi"
