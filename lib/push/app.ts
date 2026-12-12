// Telefon app'i (apps/mobile, Capacitor) ichida ochilganda — native push plagini bilan ishlash.
// Saytga Capacitor paketi kerak emas: app sahifaga window.Capacitor ni o'zi qo'shadi. Oddiy brauzerda hech narsa qilmaydi.

const TOKEN_KEY = 'pf-push-token'

type Listener = { remove: () => Promise<void> }
type PushPlugin = {
  checkPermissions: () => Promise<{ receive: string }>
  requestPermissions: () => Promise<{ receive: string }>
  register: () => Promise<void>
  createChannel?: (c: { id: string; name: string; importance: number; description?: string; vibration?: boolean }) => Promise<void>
  addListener: (event: string, cb: (e: any) => void) => Promise<Listener>
}

function nativePush(): { platform: 'android' | 'ios'; push: PushPlugin } | null {
  if (typeof window === 'undefined') return null
  const cap = (window as any).Capacitor
  if (!cap?.isNativePlatform?.()) return null
  const platform = cap.getPlatform?.()
  const push = cap.Plugins?.PushNotifications as PushPlugin | undefined
  if (!push || (platform !== 'android' && platform !== 'ios')) return null
  return { platform, push }
}

export const isNativeApp = () => !!nativePush()

/**
 * Kirgan xodimning telefonini push'ga ulaydi (har app ochilishida — token yangilanadi, boshqa xodim kirgan bo'lsa unga o'tadi).
 * Server kalitlari kiritilmagan platformada ruxsat ham so'ramaydi. Bildirishnoma bosilsa — onOpen(url).
 * Qaytaradi: tinglovchilarni olib tashlash funksiyasi.
 */
export async function startAppPush(onOpen: (url: string) => void): Promise<() => void> {
  const n = nativePush()
  if (!n) return () => {}
  const { platform, push } = n
  const cfg = await fetch('/api/push/register', { cache: 'no-store' }).then((r) => r.json()).catch(() => null)
  if (!cfg?.[platform]) return () => {}

  const listeners: Listener[] = []
  listeners.push(await push.addListener('registration', (t: { value: string }) => {
    if (!t?.value) return
    try { localStorage.setItem(TOKEN_KEY, t.value) } catch { /* jim */ }
    fetch('/api/push/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: t.value, platform }),
    }).catch(() => {})
  }))
  listeners.push(await push.addListener('registrationError', (e: any) => console.warn('push registration:', e?.error || e)))
  listeners.push(await push.addListener('pushNotificationActionPerformed', (a: any) => {
    const url = a?.notification?.data?.url
    if (typeof url === 'string' && url.startsWith('/')) onOpen(url)
  }))

  let perm = await push.checkPermissions()
  if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') perm = await push.requestPermissions()
  if (perm.receive === 'granted') {
    // Android: baland ovozli kanal (server shu kanalga yuboradi — lib/push/send.ts)
    if (platform === 'android') await push.createChannel?.({ id: 'birtizim', name: 'Bildirishnomalar', importance: 4, vibration: true }).catch(() => {})
    await push.register()
  }
  return () => { listeners.forEach((l) => l.remove().catch(() => {})) }
}

/** Tizimdan chiqilganda (login sahifasi): telefon avvalgi xodimning bildirishnomalarini olmasin */
export function forgetAppPush() {
  let token: string | null = null
  try { token = localStorage.getItem(TOKEN_KEY); localStorage.removeItem(TOKEN_KEY) } catch { /* jim */ }
  if (!token) return
  fetch('/api/push/unregister', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
    keepalive: true,
  }).catch(() => {})
}
