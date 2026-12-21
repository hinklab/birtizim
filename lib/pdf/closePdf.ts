/**
 * pdf.js hujjatini yopadi (xotirani bo'shatadi).
 *
 * pdf.js 6 da `doc.destroy()` olib tashlangan — endi yuklash vazifasi (`doc.loadingTask`) yopiladi. Oldin
 * `await doc.destroy()` xato berardi va natija tashlab yuborilardi: yangi buyurtmada PDF betlari soni
 * avtomatik chiqmasdi, Bosma kartalarida ichki blokning 1-bet rasmi yasalmasdi (2026-12-17 dagi yangilanishdan beri).
 * Eski va yangi versiyada ishlaydi, hech qachon xato tashlamaydi.
 */
export async function closePdf(doc: any): Promise<void> {
  try {
    if (doc?.loadingTask?.destroy) await doc.loadingTask.destroy()
    else if (typeof doc?.destroy === 'function') await doc.destroy()
  } catch { /* yopishdagi xato natijaga ta'sir qilmaydi */ }
}
