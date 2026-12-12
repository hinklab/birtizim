// Sayt uchun kichik ko'prik: window.birtizimDesktop. Saytga faqat shu ikki imkoniyat beriladi, boshqa hech narsa.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('birtizimDesktop', {
  /** Windows bildirishnomasi: { title, body, url } — url sayt ichidagi yo'l (/dashboard?...) */
  notify: (msg) => ipcRenderer.send('birtizim:notify', {
    title: String(msg?.title || ''),
    body: msg?.body ? String(msg.body) : '',
    url: typeof msg?.url === 'string' ? msg.url : null,
  }),
  /** Bildirishnoma bosilganda — sayt shu yo'lni ochadi */
  onOpen: (cb) => {
    const h = (_e, url) => cb(url)
    ipcRenderer.on('birtizim:open', h)
    return () => ipcRenderer.removeListener('birtizim:open', h)
  },
  /** Internetsiz ekrandagi "Qayta urinish" */
  retry: () => ipcRenderer.send('birtizim:retry'),
})
