// app/theme-dark.css generatori: loyihada ishlatilgan Tailwind rang klasslarini o'qib,
// html.dark uchun qorong'i muqobilini yozadi.
const fs = require('fs')
const path = require('path')
const ROOT = path.join(__dirname, '..') + '/'

function walk(dir, out = []) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f)
    const st = fs.statSync(p)
    if (st.isDirectory()) { if (f !== 'node_modules' && !f.startsWith('.')) walk(p, out) }
    else if (/\.(tsx|ts)$/.test(f)) out.push(p)
  }
  return out
}
const files = [...walk(ROOT + 'app'), ...walk(ROOT + 'components'), ...walk(ROOT + 'lib')]
const NEUTRAL = ['slate', 'gray', 'zinc', 'neutral', 'stone']
const COLORS = {
  red: ['248,113,113', '239,68,68', '252,165,165'],
  rose: ['251,113,133', '244,63,94', '253,164,175'],
  orange: ['251,146,60', '249,115,22', '253,186,116'],
  amber: ['251,191,36', '245,158,11', '252,211,77'],
  yellow: ['250,204,21', '234,179,8', '253,224,71'],
  lime: ['163,230,53', '132,204,22', '190,242,100'],
  green: ['74,222,128', '34,197,94', '134,239,172'],
  emerald: ['52,211,153', '16,185,129', '110,231,183'],
  teal: ['45,212,191', '20,184,166', '94,234,212'],
  cyan: ['34,211,238', '6,182,212', '103,232,249'],
  sky: ['56,189,248', '14,165,233', '125,211,252'],
  blue: ['96,165,250', '59,130,246', '147,197,253'],
  indigo: ['129,140,248', '99,102,241', '165,180,252'],
  violet: ['167,139,250', '139,92,246', '196,181,253'],
  purple: ['192,132,252', '168,85,247', '216,180,254'],
  fuchsia: ['232,121,249', '217,70,239', '240,171,252'],
  pink: ['244,114,182', '236,72,153', '249,168,212'],
}
const fams = [...NEUTRAL, ...Object.keys(COLORS), 'white', 'black'].join('|')
const re = new RegExp(`(?<![\\w-])((?:hover|focus-visible|focus|active|group-hover|disabled|placeholder):)?(bg|text|border|ring|divide|fill|stroke)-(${fams})(?:-(\\d{2,3}))?(?:/(\\d{1,3}))?(?![\\w-])`, 'g')
const found = new Map()
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8')
  for (const m of src.matchAll(re)) found.set(m[0], { variant: m[1] ? m[1].slice(0, -1) : '', prop: m[2], fam: m[3], shade: m[4] ? +m[4] : null, alpha: m[5] ? +m[5] / 100 : null })
}

const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(',')
const rgba = (rgb, a) => `rgba(${rgb}, ${Math.round(a * 1000) / 1000})`

// Neytral palitra (qorong'i)
// birtizim minimalist (2026-12-09): ko'kish emas — logodagi #373435 oilasidagi iliq kulranglar
const N_BG = { 50: '#222121', 100: '#2f2d2d', 200: '#383636', 300: '#454242', 400: '#57534f' }
// Kontrast: panel fonida (#2a2828) 500 — 5,8:1, 400 — 4,7:1, 300 — bezak/ajratgich (3:1)
const N_TEXT = { 950: '#f5f4f2', 900: '#eceae8', 800: '#dfdcda', 700: '#ccc9c6', 600: '#b7b3b0', 500: '#a5a19e', 400: '#94908d', 300: '#7a7673', 200: '#4a4745' }
const LINE = '214,211,208'
/** Panel (oq kartaning qorong'i muqobili) */
const PAPER = '#2a2828'
const N_BORDER = { 50: 0.08, 100: 0.10, 200: 0.16, 300: 0.26, 400: 0.36, 500: 0.5 }

function decl(c) {
  const { variant, prop, fam, shade, alpha } = c
  const a = alpha ?? 1
  const neutral = NEUTRAL.includes(fam)
  if (fam === 'black') return null // qora qatlamlar (modal fon, video) o'zgarmaydi
  if (fam === 'white') {
    if (prop === 'bg') {
      if (variant === 'hover' || variant === 'focus' || variant === 'focus-visible' || variant === 'active') return `background-color: ${rgba('255,255,255', 0.06 * Math.min(1, a * 4))}`
      return alpha != null && alpha < 0.95 ? `background-color: ${rgba(hexRgb(PAPER), Math.max(0.35, a))}` : `background-color: ${PAPER}`
    }
    if (prop === 'border' || prop === 'divide' || prop === 'ring') return null // shisha chegaralari alohida
    return null // text-white / fill-white — o'zgarmaydi
  }
  if (neutral) {
    if (prop === 'bg') {
      if (variant === 'hover' || variant === 'focus' || variant === 'focus-visible' || variant === 'active') {
        if (shade <= 200) return `background-color: ${rgba(LINE, ({ 50: 0.08, 100: 0.12, 200: 0.18 })[shade] ?? 0.12)}`
        if (shade >= 700) return null
        return null
      }
      if (variant === 'disabled') return shade <= 200 ? `background-color: ${N_BG[200]}` : null
      if (N_BG[shade]) return `background-color: ${alpha != null ? rgba(hexRgb(N_BG[shade]), Math.max(0.5, a)) : N_BG[shade]}`
      return null // 500+ — allaqachon to'q
    }
    if (prop === 'text') {
      if (variant === 'hover' || variant === 'group-hover') return shade >= 600 ? `color: ${N_TEXT[950]}` : null
      if (variant === 'placeholder') return `color: ${N_TEXT[400]}`
      if (shade === 100 || shade === 50) return null
      return N_TEXT[shade] ? `color: ${N_TEXT[shade]}` : null
    }
    if (prop === 'border' || prop === 'divide' || prop === 'ring') {
      const key = prop === 'ring' ? '--tw-ring-color' : 'border-color'
      if (shade >= 700) return `${key}: ${rgba(LINE, 0.55)}`
      const v = N_BORDER[shade]
      return v != null ? `${key}: ${rgba(LINE, v * (variant === 'hover' ? 1.6 : 1))}` : null
    }
    if (prop === 'fill' || prop === 'stroke') {
      if (shade <= 300) return `${prop}: ${N_BG[Math.max(200, shade)] || N_BG[300]}`
      if (shade >= 700) return `${prop}: ${N_TEXT[700]}`
      return null
    }
    return null
  }
  // Rangli oilalar
  const [c400, c500, c300] = COLORS[fam]
  if (prop === 'bg') {
    if (variant === 'hover' || variant === 'focus' || variant === 'focus-visible' || variant === 'active') {
      return shade <= 200 ? `background-color: ${rgba(c500, 0.22)}` : null
    }
    if (shade === 50) return `background-color: ${rgba(c500, alpha != null ? 0.10 : 0.12)}`
    if (shade === 100) return `background-color: ${rgba(c500, 0.18)}`
    if (shade === 200) return `background-color: ${rgba(c500, 0.28)}`
    return null // 300+ to'yingan — o'zgarmaydi
  }
  if (prop === 'text') {
    if (shade >= 600) return `color: rgb(${shade === 600 ? c400 : c300})`
    // 500 to'q fonda xira (qizil ~4:1) — bir pog'ona ochroq
    if (shade === 500) return `color: rgb(${c400})`
    return null
  }
  if (prop === 'border' || prop === 'divide' || prop === 'ring') {
    const key = prop === 'ring' ? '--tw-ring-color' : 'border-color'
    if (shade != null && shade <= 300) return `${key}: ${rgba(c400, shade <= 100 ? 0.22 : 0.32)}`
    return null
  }
  return null
}

const esc = (cls) => cls.replace(/[:/.]/g, (m) => '\\' + m)
// Chap menyu (o'zi to'q) va texnik karta (qog'oz ko'rinishi) — tegilmaydi
const NOT = ':not(#app-sidebar *):not(.tech-card):not(.tech-card *)'
const STATE = { hover: ':hover', focus: ':focus', 'focus-visible': ':focus-visible', active: ':active', disabled: ':disabled' }
const rules = []
const order = { '': 0, disabled: 1, 'group-hover': 2, focus: 3, 'focus-visible': 3, hover: 4, active: 5, placeholder: 6 }
const list = [...found.entries()].sort((x, y) => (order[x[1].variant] ?? 0) - (order[y[1].variant] ?? 0))
for (const [cls, c] of list) {
  const d = decl(c)
  if (!d) continue
  let sel
  if (c.prop === 'divide') sel = `html.dark .${esc(cls)}${NOT} > :not([hidden]) ~ :not([hidden])`
  else if (c.variant === 'placeholder') sel = `html.dark .${esc(cls)}${NOT}::placeholder`
  else if (c.variant === 'group-hover') sel = `html.dark .group:hover .${esc(cls)}${NOT}`
  else sel = `html.dark .${esc(cls)}${NOT}${STATE[c.variant] || ''}`
  rules.push(`${sel} { ${d}; }`)
}

const header = `/* AVTOMATIK YARATILGAN — scripts/gen-dark-theme.js (loyihadagi rang klasslaridan).
   Qorong'i rejim: <html class="dark">. Har bir yorug' rang klassining qorong'i muqobili.
   Yangi rang klassi qo'shilsa va qorong'ida noto'g'ri ko'rinsa — shu ro'yxatga qo'shing. */
@media screen {
html.dark { color-scheme: dark; }
html.dark body { background-color: #1b1a1a; color: #e6e4e2; }
html.theme-switching *, html.theme-switching *::before, html.theme-switching *::after { transition: none !important; }
`
const footer = `
/* ── Minimalist qorong'i (2026-12-09): oq rejimning teskarisi — tekis panellar, bitta ingichka chiziq,
   shisha, gradient va soyalar yo'q. Asosiy tugma — och (oq rejimdagi to'q tugmaning teskarisi) ── */
html.dark .dashboard-bg { background-image: none; background-color: #1b1a1a; }
html.dark .liquid-glass:not(#app-sidebar *),
html.dark .glass-bar,
html.dark .app-glass :is(div, section, article, aside, form, nav, header, ul)[class*="rounded-"].bg-white:is(.border, [class*="shadow"]):not(.tech-card):not(#app-sidebar *) {
  background: ${PAPER} !important;
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
  border-color: #363433;
  box-shadow: none !important;
  transition: border-color 0.15s ease;
}
html.dark .liquid-glass::after { display: none; }
html.dark .liquid-glass:not(#app-sidebar *):hover { border-color: #4f4b49; }
html.dark .kanban-glass-col {
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
  background-color: #222121 !important;
  border-color: transparent;
  box-shadow: none;
}
/* Bo'lim tablari qatori — ramkasiz, faqat tagidagi chiziq */
html.dark .app-glass .border-b:has(> [role="tablist"], > .tab-strip, > div > [role="tablist"]):not([class*="rounded-"].bg-white .border-b):not(#app-sidebar *) {
  padding: 0;
  border: 0;
  border-bottom: 1px solid #363433;
  border-radius: 0;
  background: transparent;
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
  box-shadow: none;
}
html.dark .app-glass [class*="rounded-"].bg-white:is(.border, [class*="shadow"]) :is(.bg-slate-50, .bg-gray-50):not(#app-sidebar *) { background-color: rgba(${LINE}, 0.05); }
html.dark .app-glass [class*="rounded-"].bg-white:is(.border, [class*="shadow"]) :is(li, tr, td, a, div, section).bg-white:not([class*="rounded-"]):not(#app-sidebar *) { background-color: transparent; }
html.dark .app-glass [class*="rounded-"].bg-white:is(.border, [class*="shadow"]) :is(.border-slate-100, .border-slate-200, .divide-slate-100 > *):not(#app-sidebar *) { border-color: rgba(${LINE}, 0.12); }
html.dark .app-glass :is(.border-white\\/60, .border-white\\/70, .border-white\\/80) { border-color: #363433; }
html.dark .app-glass :is(.bg-white\\/25, .bg-white\\/30):not(#app-sidebar *) { box-shadow: none; }
/* Asosiy tugmalar va faol filtrlar: och fon, to'q yozuv (ichidagi oq/kulrang yozuvlar ham to'q bo'ladi).
   Oynalar (Modal, body'ga chiqadi) uchun xuddi shu qoida — globals.css, [role="dialog"] */
html.dark .app-glass :is(.bg-slate-900, .bg-gray-900):not(.tech-card *):not(#app-sidebar *) {
  background-color: #eceae8;
  background-image: none;
  box-shadow: none;
  color: #1b1a1a;
}
html.dark .app-glass :is(.bg-slate-900, .bg-gray-900):not(.tech-card *):not(#app-sidebar *) :is(.text-white, [class*="text-white/"], [class*="text-slate-"], [class*="text-gray-"]):not(#app-sidebar *) { color: inherit; }
html.dark .app-glass :is(.bg-slate-900, .bg-gray-900):is(.hover\\:bg-slate-700, .hover\\:bg-slate-800, .hover\\:bg-gray-800):not(#app-sidebar *):hover { background-color: #ffffff; }
html.dark .app-glass .border-slate-900:not(.tech-card *):not(#app-sidebar *) { border-color: #eceae8; }
/* Kuchsiz kompyuter (lite-glass) — xuddi shunday tekis */
html.dark.lite-glass .liquid-glass:not(#app-sidebar *),
html.dark.lite-glass .glass-bar,
html.dark.lite-glass .app-glass [class*="rounded-"].bg-white:not(.tech-card):not(.tech-card *):not(#app-sidebar *) { background: ${PAPER} !important; }
html.dark.lite-glass .kanban-glass-col:not(#app-sidebar *) { background-color: #222121 !important; }
/* Shakl maydonlari */
html.dark :is(input, textarea, select):not([type="checkbox"]):not([type="radio"]):not(.tech-card *):not(.bg-transparent) { background-color: #222121; color: #e6e4e2; }
/* Fonsiz maydonlar (qidiruv chizig'i va h.k.) — fon qo'shilmaydi, faqat matn rangi */
html.dark :is(input, textarea).bg-transparent:not(.tech-card *) { color: #e6e4e2; }
html.dark .search-underline:hover { border-bottom-color: rgba(${LINE}, 0.35); }
html.dark .search-underline:focus, html.dark .search-underline:focus-visible { border-bottom-color: #eceae8; }
html.dark .search-underline::placeholder { color: ${N_TEXT[400]}; }
html.dark :is(input, textarea)::placeholder { color: ${N_TEXT[400]}; }
html.dark ::-webkit-scrollbar-thumb { background-color: rgba(${LINE}, 0.22); }
}`
fs.writeFileSync(ROOT + 'app/theme-dark.css', header + rules.join('\n') + '\n' + footer)
console.log('classes:', found.size, 'rules:', rules.length)
