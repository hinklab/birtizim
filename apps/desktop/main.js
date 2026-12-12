// birtizim — Windows dasturi. Ichida jonli https://www.1tzm.com ochiladi: sayt yangilansa, dastur ham yangilanadi.
// Dasturning o'zi (belgi, oyna, bildirishnoma) o'zgarsa — GitHub Releases orqali o'zi yangilanadi (electron-updater).
const { app, BrowserWindow, Notification, ipcMain, shell, session } = require('electron')
const path = require('node:path')

const SITE = 'https://www.1tzm.com'
const ALLOWED_HOSTS = new Set(['1tzm.com', 'www.1tzm.com'])
const ICON = path.join(__dirname, 'build', 'icon.png')

// Bitta nusxa: ikkinchi marta ochilsa — mavjud oyna oldinga chiqadi
if (!app.requestSingleInstanceLock()) app.quit()

// Windows bildirishnomalari dastur nomi bilan chiqishi uchun
app.setAppUserModelId('com.birtizim.app')

/** @type {BrowserWindow | null} */
let win = null

const isOurs = (url) => {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && ALLOWED_HOSTS.has(u.hostname)
  } catch {
    return false
  }
}

const openOutside = (url) => {
  try {
    const u = new URL(url)
    // Faqat oddiy havolalar tashqi brauzerda (fayl, buyruq va h.k. — yo'q)
    if (['https:', 'http:', 'mailto:', 'tel:', 'tg:'].includes(u.protocol)) shell.openExternal(url)
  } catch { /* jim */ }
}

function showOffline() {
  win?.loadFile(path.join(__dirname, 'offline.html'))
}

function createWindow() {
  win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1000,
    minHeight: 640,
    title: 'birtizim',
    icon: ICON,
    backgroundColor: '#ffffff',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // Kirish (cookie) dastur yopilsa ham saqlanadi
      partition: 'persist:birtizim',
      spellcheck: false,
    },
  })

  const wc = win.webContents
  wc.setUserAgent(`${wc.getUserAgent()} birtizim-desktop`)

  win.once('ready-to-show', () => { win.maximize(); win.show() })

  // Saytdan tashqari havolalar — Windows brauzerida
  wc.on('will-navigate', (e, url) => {
    if (isOurs(url) || url.startsWith('file:')) return
    e.preventDefault()
    openOutside(url)
  })
  wc.setWindowOpenHandler(({ url }) => {
    if (isOurs(url)) return { action: 'allow', overrideBrowserWindowOptions: { icon: ICON, autoHideMenuBar: true } }
    openOutside(url)
    return { action: 'deny' }
  })

  // Internet yo'q / sayt ochilmadi — o'zimizning ekran (-3 — foydalanuvchi to'xtatgan yuklash, xato emas)
  wc.on('did-fail-load', (_e, code, _desc, url, isMainFrame) => {
    if (isMainFrame && code !== -3 && !String(url).startsWith('file:')) showOffline()
  })

  win.on('closed', () => { win = null })
  win.loadURL(SITE)
}

// Sayt yuborgan bildirishnoma (oyna fonda bo'lganda) — Windows bildirishnomasi; bosilsa oyna ochilib, kerakli sahifa
ipcMain.on('birtizim:notify', (_e, msg) => {
  if (!Notification.isSupported() || !msg || typeof msg.title !== 'string') return
  const n = new Notification({ title: msg.title.slice(0, 200), body: String(msg.body || '').slice(0, 500), icon: ICON })
  n.on('click', () => {
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
    if (typeof msg.url === 'string' && msg.url.startsWith('/')) win.webContents.send('birtizim:open', msg.url)
  })
  n.show()
})

// Internetsiz ekrandagi "Qayta urinish"
ipcMain.on('birtizim:retry', () => { win?.loadURL(SITE) })

app.on('second-instance', () => {
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.focus()
})

app.whenReady().then(() => {
  // Sayt so'raydigan ruxsatlar: bildirishnoma, nusxalash, to'liq ekran — ha; kamera/mikrofon/joylashuv — yo'q
  session.fromPartition('persist:birtizim').setPermissionRequestHandler((wc, permission, cb) => {
    cb(isOurs(wc.getURL()) && ['notifications', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen'].includes(permission))
  })
  createWindow()

  if (app.isPackaged) {
    try {
      const { autoUpdater } = require('electron-updater')
      autoUpdater.checkForUpdatesAndNotify().catch(() => {})
    } catch { /* jim */ }
  }
})

app.on('window-all-closed', () => app.quit())
