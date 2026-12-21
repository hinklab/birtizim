import { loadPdfJs } from '@/lib/pdf/loadPdfJs'

/**
 * Kompyuterdagi PDF faylni pdf.js bilan ochadi — BUTUN faylni xotiraga o'qimasdan.
 *
 * Oldin fayl `blob:` havola bilan berilardi: bunday havolada pdf.js kerakli bo'laklarni so'ray olmaydi va
 * faylni boshidan oxirigacha o'qiydi. 280 MB lik kitob PDF'i to'liq RAM'ga tushar, sahifa soni va 1-bet rasmi
 * uchun ikki marta. Bir buyurtmada 5 ta shunday fayl bo'lsa, kuchsiz kompyuter (monoblok) qotib qolardi.
 *
 * Endi pdf.js'ga o'z "uzatgichimiz" beriladi: u faqat so'ragan bo'laklarni (boshi, oxiridagi xref jadvali,
 * kerakli bet obyektlari) `file.slice()` bilan oladi — odatda bir necha MB.
 * Qaytgan hujjatni ishlatib bo'lgach `closePdf(doc)` bilan yopish kerak (pdf.js 6 da `doc.destroy()` yo'q).
 */
export async function openLocalPdf(file: File): Promise<any> {
  const pdfjs = await loadPdfJs()
  const size = file.size
  const headEnd = Math.min(size, 256 * 1024)
  const head = new Uint8Array(await file.slice(0, headEnd).arrayBuffer())
  const transport = new pdfjs.PDFDataRangeTransport(size, head)
  transport.requestDataRange = (begin: number, end: number) => {
    file.slice(begin, end).arrayBuffer()
      .then((buf) => transport.onDataRange(begin, new Uint8Array(buf)))
      .catch(() => { /* pdf.js o'zi xato beradi */ })
  }
  return pdfjs.getDocument({
    range: transport,
    length: size,
    // Faqat so'ralgan bo'laklar: oldindan butun faylni olib qo'yish va oqim bilan o'qish o'chiq
    disableAutoFetch: true,
    disableStream: true,
    isEvalSupported: false,
  }).promise
}
