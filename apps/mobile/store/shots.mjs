// Google Play telefon skrinshotlari (2026-12-15): Edge headless + DevTools protokoli bilan haqiqiy telefon taqlidi
// (360×640, piksel zichligi 3 → 1080×1920, 9:16). Lokal dev server kerak (npm run dev) — dev login test kompaniyasiga kiradi.
// Ishga tushirish: node apps/mobile/store/shots.mjs [sahifa ...]  → apps/mobile/store/play/screen-*.png

import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const out = path.join(here, 'play')
const BASE = 'http://localhost:3000'
const PAGES = process.argv.slice(2).length ? process.argv.slice(2) : ['/leads', '/orders', '/finance', '/dashboard']
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const PORT = 9333
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 birtizim-app'

const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'play-shots-'))
const edge = spawn(EDGE, ['--headless=new', '--disable-gpu', `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`, '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let ws
for (let i = 0; i < 40 && !ws; i++) {
  await sleep(300)
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
    const page = list.find((t) => t.type === 'page')
    if (page) ws = new WebSocket(page.webSocketDebuggerUrl)
  } catch { /* hali ochilmagan */ }
}
if (!ws) { edge.kill(); throw new Error('Edge ochilmadi') }
await new Promise((r) => ws.addEventListener('open', r, { once: true }))
let id = 0
const pending = new Map()
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) } })
const cdp = (method, params = {}) => new Promise((res, rej) => { const n = ++id; pending.set(n, (m) => (m.error ? rej(new Error(m.error.message)) : res(m.result))); ws.send(JSON.stringify({ id: n, method, params })) })

await cdp('Page.enable')
await cdp('Emulation.setDeviceMetricsOverride', { width: 360, height: 640, deviceScaleFactor: 3, mobile: true })
await cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
await cdp('Emulation.setUserAgentOverride', { userAgent: UA, platform: 'Android' })

// Dev login (test kompaniyasi) — cookie shu profilda qoladi
await cdp('Page.navigate', { url: `${BASE}/api/dev/login?next=/` })
await sleep(8000)

fs.mkdirSync(out, { recursive: true })
let n = 1
for (const p of PAGES) {
  await cdp('Page.navigate', { url: BASE + p })
  await sleep(9000) // ma'lumot yuklanishi uchun
  const { data } = await cdp('Page.captureScreenshot', { format: 'png' })
  const file = path.join(out, `screen-${n++}-${p.replace(/\W+/g, '') || 'home'}.png`)
  fs.writeFileSync(file, Buffer.from(data, 'base64'))
  console.log(file)
}
ws.close()
edge.kill()
