// Omborchi (2026-12-22, Ombor 6-bosqich): alohida rol emas — LAVOZIM. Xodimning bazadagi roli o'zgarmaydi (odatda «işçi»),
// lavozimi nomi «Ombor…» bilan boshlansa (Omborchi, Ombor mudiri) menyuda faqat Ombor (va Darsliklar) ko'rinadi va
// omborni yurita oladi. Admin hamisha admin bo'lib qoladi. Baza o'zgarmaydi — call center operatori bilan bir xil yo'l.
// Pulga tegadigan amal (xarid) — faqat Moliyaga kirishi bor xodimda (admin, menejer, hisobchi).

export const WAREHOUSE_ROLE = 'warehouse'
export const isWarehousePosition = (name: string | null | undefined) => /^ombor/i.test(String(name || '').trim())
