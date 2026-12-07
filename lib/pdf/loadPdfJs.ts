/**
 * pdf.js (public/pdfjs — loyihaga qo'yilgan nusxa) ni bir marta yuklaydi.
 * webpack'ni chetlab, brauzerning o'z ES-modul importi bilan — bundle hajmiga qo'shilmaydi.
 */
let pdfjsPromise: Promise<any> | null = null

export function loadPdfJs(): Promise<any> {
  if (!pdfjsPromise) {
    const url = '/pdfjs/pdf.min.mjs'
    pdfjsPromise = import(/* webpackIgnore: true */ url).then((m: any) => {
      m.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs'
      return m
    })
    pdfjsPromise.catch(() => { pdfjsPromise = null })
  }
  return pdfjsPromise
}
