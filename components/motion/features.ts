// Motion imkoniyatlari (layout, layoutId, sudraş…) — alohida faylda, MotionProvider uni DINAMIK yuklaydi.
// Muhim: `import('motion/react')` deb to'ğridan-to'ğri yuklansa, butun kutubxona (218 KB) har sahifaning umumiy
// kodiga qöşilib qolardi — statik va dinamik import bitta modulga tuşgani uçun (2026-12-14 ölçovi). Bu fayl orqali
// faqat `domMax` alohida bölak bölib, sahifa oçilgandan keyin yuklanadi.
export { domMax as default } from 'motion/react'
