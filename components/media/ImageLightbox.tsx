'use client'

// Rasmni katta oçib köriş oynasi (yet-another-react-lightbox). Alohida faylda: chat uni faqat rasm bosilganda
// yuklaydi (next/dynamic) — kutubxona va uning CSS'i chat oçilgan har sahifaga qöşilmasin (2026-12-14, tezlik 1-bosqiç).
//   full — bir neçta rasm: sanagiç va yuklab oliş tugmasi bilan (CRM chat); aks holda — bitta rasm, faqat kattalaştiriş.

import Lightbox, { type SlideImage } from 'yet-another-react-lightbox'
import Zoom from 'yet-another-react-lightbox/plugins/zoom'
import Counter from 'yet-another-react-lightbox/plugins/counter'
import Download from 'yet-another-react-lightbox/plugins/download'
import 'yet-another-react-lightbox/styles.css'
import 'yet-another-react-lightbox/plugins/counter.css'

export default function ImageLightbox({ slides, index = 0, close, full = false }: {
  slides: SlideImage[]; index?: number; close: () => void; full?: boolean
}) {
  if (!full) return <Lightbox open close={close} index={index} slides={slides} plugins={[Zoom]} />
  return (
    <Lightbox open index={index} close={close} slides={slides}
      plugins={[Zoom, Counter, Download]} carousel={{ finite: true }} controller={{ closeOnBackdropClick: true }}
      zoom={{ maxZoomPixelRatio: 4, scrollToZoom: true }} styles={{ container: { backgroundColor: 'rgba(15, 23, 42, 0.92)' } }} />
  )
}
