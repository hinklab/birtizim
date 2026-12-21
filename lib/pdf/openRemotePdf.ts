import { loadPdfJs } from '@/lib/pdf/loadPdfJs'

/** Saytdagi fayl havolasidan (/api/files/<uuid>...) fayl id'si; boshqa havola bo'lsa null */
export function siteFileId(src: string): string | null {
  const m = /\/api\/files\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:[/?#]|$)/i.exec(src)
  return m ? m[1] : null
}

type Signed = { url: string; size: number }

async function sign(fileId: string): Promise<Signed> {
  const r = await fetch(`/api/files/${fileId}?inline=1&json=1`, { cache: 'no-store' })
  if (!r.ok) throw new Error(r.status === 404 ? 'fayl topilmadi' : `server xatosi (${r.status})`)
  const j = await r.json()
  if (!j?.url || !(Number(j.size) > 0)) throw new Error('fayl hajmi nomaʼlum')
  return { url: String(j.url), size: Number(j.size) }
}

/**
 * Saytdagi (R2) PDF ni pdf.js bilan BUTUN faylni yuklamasdan ochadi.
 *
 * Oldin ko'ruvchi faylni boshidan oxirigacha yuklab olmaguncha 1-betni ham ko'rsatmasdi (disableRange):
 * 200–300 MB kitob PDF'ida bu daqiqalar edi. Endi faqat kerakli bo'laklar (fayl boshi, oxiridagi xref jadvali,
 * ko'rilayotgan bet obyektlari) Range so'rovlari bilan olinadi — 1-bet bir necha soniyada chiqadi.
 *
 * R2 Content-Range sarlavhasini brauzerga ko'rsatmaydi, shuning uchun o'z uzatgichimiz ishlatiladi (hajm bazadan).
 * Imzolangan havola qisqa muddatli — muddati o'tsa (uzoq o'qiganda) yangisi so'raladi va bo'lak qayta olinadi.
 * Qaytgan hujjatni ishlatib bo'lgach `closePdf(doc)` bilan yopish kerak.
 */
export async function openRemotePdf(fileId: string, isCancelled: () => boolean): Promise<any> {
  const [pdfjs, first] = await Promise.all([loadPdfJs(), sign(fileId)])
  let signed = first
  let resigning: Promise<Signed> | null = null
  const resign = () => (resigning ??= sign(fileId).then((s) => { signed = s; return s }).finally(() => { resigning = null }))

  const getRange = async (begin: number, end: number): Promise<ArrayBuffer> => {
    for (let attempt = 0; ; attempt++) {
      const url = signed.url
      try {
        const r = await fetch(url, { headers: { Range: `bytes=${begin}-${end - 1}` }, cache: 'no-store' })
        if (r.status === 206 || r.status === 200) {
          const buf = await r.arrayBuffer()
          // 200 — server Range'ni e'tiborsiz qoldirib butun faylni berdi: kerakli qismini kesib olamiz
          return r.status === 200 && buf.byteLength > end - begin ? buf.slice(begin, end) : buf
        }
        // 403 — imzo muddati o'tgan: yangisini olib qayta urinamiz
        if ((r.status === 403 || r.status === 400) && attempt < 2) { if (signed.url === url) await resign(); continue }
        throw new Error(`R2 ${r.status}`)
      } catch (e) {
        // Tarmoq uzilishi — qisqa kutib qayta urinish (3 martagacha)
        if (attempt < 3 && !isCancelled()) { await new Promise((res) => setTimeout(res, 800 * (attempt + 1))); continue }
        throw e
      }
    }
  }

  const headEnd = Math.min(signed.size, 512 * 1024)
  const head = new Uint8Array(await getRange(0, headEnd))
  if (isCancelled()) return null
  const transport = new pdfjs.PDFDataRangeTransport(signed.size, head)
  transport.requestDataRange = (begin: number, end: number) => {
    getRange(begin, end)
      .then((buf) => { if (!isCancelled()) transport.onDataRange(begin, new Uint8Array(buf)) })
      .catch(() => { /* bo'lak olinmadi — o'sha bet chizilmay qoladi, pdf.js o'zi xato beradi */ })
  }
  return pdfjs.getDocument({
    range: transport,
    length: signed.size,
    // Faqat so'ralgan bo'laklar: butun faylni oldindan tortish o'chiq (trafik va R2 so'rovlari tejaladi)
    disableAutoFetch: true,
    disableStream: true,
    // Kichik bölak: bet obyektlari tarqoq joylaşgan PDF'da har bet uçun 256 KB emas, 64 KB tortiladi (qöşni bölaklar
    // pdf.js tomonidan bitta sörövga birlaştiriladi — katta rasmlar sekinlaşmaydi)
    rangeChunkSize: 64 * 1024,
    isEvalSupported: false,
  }).promise
}
