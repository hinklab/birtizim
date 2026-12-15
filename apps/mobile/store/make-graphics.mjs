// Google Play grafikalari: belgi 512×512 va feature graphic 1024×500 (2026-12-15).
// Ishga tushirish: cd apps/mobile && node store/make-graphics.mjs  → store/play/*.png
// Manba: assets/icon-only.png (belgi), public/brand/birtizim-logo-white.svg (logotip). Ko'k rang ishlatilmaydi.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const here = path.dirname(fileURLToPath(import.meta.url))
const out = path.join(here, 'play')
fs.mkdirSync(out, { recursive: true })

// 1) Belgi 512×512
await sharp(path.join(here, '..', 'assets', 'icon-only.png')).resize(512, 512).png().toFile(path.join(out, 'icon-512.png'))

// 2) Feature graphic 1024×500 — to'q fon, oq logotip va bitta jumla
const logo = fs.readFileSync(path.join(here, '..', '..', '..', 'public', 'brand', 'birtizim-logo-white.svg'), 'utf8')
const logoW = 300
const logoH = Math.round(logoW * 3805.69 / 9665.08)
const logoPng = await sharp(Buffer.from(logo)).resize(logoW, logoH).png().toBuffer()
const FONT = "'Segoe UI', Arial, sans-serif"
const W = 1024, H = 500
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <rect width="100%" height="100%" fill="#373435"/>
  <text x="72" y="${92 + logoH + 92}" font-family="${FONT}" font-size="54" font-weight="700" fill="#FFFFFF">Kompaniyangiz ishi</text>
  <text x="72" y="${92 + logoH + 156}" font-family="${FONT}" font-size="54" font-weight="700" fill="#FFFFFF">bitta tizimda</text>
  <text x="72" y="${92 + logoH + 214}" font-family="${FONT}" font-size="26" fill="#B9B6B4">Buyurtma · Mijoz · Moliya · Xodimlar</text>
</svg>`
await sharp(Buffer.from(svg))
  .composite([{ input: logoPng, left: 72, top: 72 }])
  .png()
  .toFile(path.join(out, 'feature-1024x500.png'))

for (const f of fs.readdirSync(out)) {
  const m = await sharp(path.join(out, f)).metadata()
  console.log(f, `${m.width}×${m.height}`, `${Math.round(fs.statSync(path.join(out, f)).size / 1024)} KB`)
}
