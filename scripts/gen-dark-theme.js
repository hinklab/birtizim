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
const N_BG = { 50: '#0f1729', 100: '#1a2438', 200: '#243049', 300: '#334155', 400: '#475569' }
// Kontrast: to'q shisha fonida (~#1e2840) 500 — 6:1, 400 — 4,6:1, 300 — bezak/ajratgich (3:1)
const N_TEXT = { 950: '#f1f5f9', 900: '#e8edf4', 800: '#dce2eb', 700: '#c8d1dd', 600: '#b3bfce', 500: '#9eabbe', 400: '#8a98ad', 300: '#718198', 200: '#3f4b60' }
const LINE = '148,163,184'
const N_BORDER = { 50: 0.08, 100: 0.10, 200: 0.16, 300: 0.26, 400: 0.36, 500: 0.5 }

function decl(c) {
  const { variant, prop, fam, shade, alpha } = c
  const a = alpha ?? 1
  const neutral = NEUTRAL.includes(fam)
  if (fam === 'black') return null // qora qatlamlar (modal fon, video) o'zgarmaydi
  if (fam === 'white') {
    if (prop === 'bg') {
      if (variant === 'hover' || variant === 'focus' || variant === 'focus-visible' || variant === 'active') return `background-color: ${rgba('255,255,255', 0.06 * Math.min(1, a * 4))}`
      return alpha != null && alpha < 0.95 ? `background-color: ${rgba('17,26,46', Math.max(0.35, a))}` : 'background-color: #111a2e'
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
      if (variant === 'hover' || variant === 'group-hover') return shade >= 600 ? 'color: #f1f5f9' : null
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
      if (shade <= 300) return `${prop}: ${N_BG[Math.max(200, shade)] || '#334155'}`
      if (shade >= 700) return `${prop}: #cbd5e1`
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
html.dark body { background-color: #0b1120; color: #e2e8f0; }
html.theme-switching *, html.theme-switching *::before, html.theme-switching *::after { transition: none !important; }
`
const footer = `
/* ── Orqa fon, shisha va to'q elementlar ── */
html.dark .dashboard-bg {
  background-image:
    linear-gradient(180deg, rgba(8, 13, 26, 0.88) 0%, rgba(8, 13, 26, 0.8) 140px, rgba(8, 13, 26, 0.72) 50%, rgba(8, 13, 26, 0.86) 100%),
    var(--dash-bg, url('/bg/dashboard-bg.jpg'));
}
html.dark .liquid-glass:not(#app-sidebar *),
html.dark .app-glass :is(div, section, article, aside, form, nav, header, ul)[class*="rounded-"].bg-white:is(.border, [class*="shadow"]):not(.tech-card):not(#app-sidebar *) {
  background: linear-gradient(150deg, rgba(30, 41, 66, 0.72) 0%, rgba(17, 26, 46, 0.6) 55%, rgba(22, 32, 56, 0.68) 100%);
  border-color: rgba(255, 255, 255, 0.09);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.10),
    inset 0 0 0 1px rgba(255, 255, 255, 0.03),
    0 12px 32px -16px rgba(0, 0, 0, 0.6);
}
html.dark .liquid-glass::after {
  background: radial-gradient(140% 70% at 0% 0%, rgba(148, 197, 255, 0.10) 0%, rgba(148, 197, 255, 0) 55%);
}
html.dark .liquid-glass:not(#app-sidebar *):hover {
  background: linear-gradient(150deg, rgba(38, 52, 82, 0.8) 0%, rgba(22, 32, 56, 0.7) 55%, rgba(28, 40, 68, 0.76) 100%);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 16px 36px -14px rgba(0, 0, 0, 0.7);
}
html.dark .liquid-glass.border-white\\/70, html.dark .liquid-glass:hover { border-color: rgba(255, 255, 255, 0.1); }
html.dark .kanban-glass-col { border-color: rgba(255, 255, 255, 0.07); box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.05); }
html.dark .app-glass .border-b:has(> [role="tablist"], > .tab-strip, > div > [role="tablist"]):not([class*="rounded-"].bg-white .border-b):not(#app-sidebar *) {
  background: linear-gradient(150deg, rgba(30, 41, 66, 0.7) 0%, rgba(17, 26, 46, 0.58) 100%);
  border-color: rgba(255, 255, 255, 0.08);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 8px 24px -14px rgba(0, 0, 0, 0.6);
}
html.dark .app-glass [class*="rounded-"].bg-white:is(.border, [class*="shadow"]) :is(.bg-slate-50, .bg-gray-50):not(#app-sidebar *) { background-color: rgba(148, 163, 184, 0.06); }
html.dark .app-glass [class*="rounded-"].bg-white:is(.border, [class*="shadow"]) :is(li, tr, td, a, div, section).bg-white:not([class*="rounded-"]):not(#app-sidebar *) { background-color: transparent; }
html.dark .app-glass [class*="rounded-"].bg-white:is(.border, [class*="shadow"]) :is(.border-slate-100, .border-slate-200, .divide-slate-100 > *):not(#app-sidebar *) { border-color: rgba(148, 163, 184, 0.12); }
html.dark .app-glass :is(.border-white\\/60, .border-white\\/70, .border-white\\/80) { border-color: rgba(255, 255, 255, 0.08); }
html.dark .app-glass :is(.bg-white\\/25, .bg-white\\/30):not(#app-sidebar *) { background-color: rgba(17, 26, 46, 0.35); }
/* Asosiy to'q tugmalar va sarlavha ikonkalari — qorong'i fonda ko'rinsin: menyudan bir pog'ona ochroq ko'k */
html.dark .app-glass :is(.bg-slate-900, .bg-gray-900):not(.tech-card *):not(#app-sidebar *) {
  background-color: #22345c;
  background-image: linear-gradient(180deg, rgba(147, 197, 253, 0.16) 0%, rgba(59, 130, 246, 0.04) 60%, rgba(15, 23, 42, 0) 100%);
  box-shadow: inset 0 1px 0 rgba(191, 219, 254, 0.18), 0 0 0 1px rgba(147, 197, 253, 0.12);
}
html.dark .app-glass :is(.hover\\:bg-slate-700, .hover\\:bg-slate-800, .hover\\:bg-gray-800):not(#app-sidebar *):hover { background-color: #2c4272; }
html.dark .app-glass .border-slate-900:not(.tech-card *):not(#app-sidebar *) { border-color: #93c5fd; }
html.dark .glass-bar {
  background: linear-gradient(150deg, rgba(30, 41, 66, 0.82) 0%, rgba(17, 26, 46, 0.72) 100%);
  border-color: rgba(255, 255, 255, 0.09);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 12px 32px -14px rgba(0, 0, 0, 0.7);
}
/* Kuchsiz kompyuter (lite-glass): qorong'i panellar zichroq, xiralashtirishsiz */
html.dark.lite-glass .liquid-glass:not(#app-sidebar *),
html.dark.lite-glass .glass-bar,
html.dark.lite-glass .app-glass [class*="rounded-"].bg-white:not(.tech-card):not(#app-sidebar *) { background: rgba(17, 26, 46, 0.94) !important; }
html.dark.lite-glass .kanban-glass-col:not(#app-sidebar *) { background-color: rgba(15, 23, 41, 0.86) !important; }
html.dark .kanban-glass-col .liquid-glass:not(#app-sidebar *) { background: linear-gradient(150deg, rgba(30, 41, 66, 0.9) 0%, rgba(17, 26, 46, 0.82) 100%); }
/* Shakl maydonlari */
html.dark :is(input, textarea, select):not([type="checkbox"]):not([type="radio"]):not(.tech-card *):not(.bg-transparent) { background-color: rgba(11, 17, 32, 0.6); color: #e2e8f0; }
/* Fonsiz maydonlar (qidiruv chizig'i va h.k.) — fon qo'shilmaydi, faqat matn rangi */
html.dark :is(input, textarea).bg-transparent:not(.tech-card *) { color: #e2e8f0; }
html.dark .search-underline:hover { border-bottom-color: rgba(148, 163, 184, 0.35); }
html.dark .search-underline:focus, html.dark .search-underline:focus-visible { border-bottom-color: #93c5fd; }
html.dark .search-underline::placeholder { color: #8a98ad; }
html.dark :is(input, textarea)::placeholder { color: #7a8aa0; }
html.dark ::-webkit-scrollbar-thumb { background-color: rgba(148, 163, 184, 0.25); }
}
`
fs.writeFileSync(ROOT + 'app/theme-dark.css', header + rules.join('\n') + '\n' + footer)
console.log('classes:', found.size, 'rules:', rules.length)
