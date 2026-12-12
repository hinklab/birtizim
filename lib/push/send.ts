import 'server-only'
import { createSign, sign as edSign, createPrivateKey } from 'node:crypto'
import http2 from 'node:http2'

// Telefonga push: Android — Firebase (FCM HTTP v1), iPhone — Apple (APNs). Paketsiz, faqat node:crypto va node:http2.
//
// Vercel'dagi kalitlar (egasi kiritadi; yo'q bo'lsa — shu platformaga push o'chiq, xato bermaydi):
//   FCM_SERVICE_ACCOUNT  — Firebase → Project settings → Service accounts → yangi kalit (JSON fayl matni to'liq)
//   APNS_KEY             — Apple Developer → Keys → .p8 fayl matni (-----BEGIN PRIVATE KEY----- …)
//   APNS_KEY_ID, APNS_TEAM_ID — o'sha kalit va jamoa ID
//   APNS_BUNDLE_ID       — app ID (standart: com.birtizim.app)
//   APNS_SANDBOX=1       — Xcode'dan o'rnatilgan (TestFlight/App Store emas) app'ni sinashda

export type PushMessage = { title: string; body?: string | null; url?: string | null }
export type PushResult = 'ok' | 'gone' | 'error'

export function pushConfigured() {
  return {
    android: !!process.env.FCM_SERVICE_ACCOUNT?.trim(),
    ios: !!(process.env.APNS_KEY?.trim() && process.env.APNS_KEY_ID?.trim() && process.env.APNS_TEAM_ID?.trim()),
  }
}

const b64url = (v: Buffer | string) => Buffer.from(v).toString('base64url')

// ── Android: FCM ─────────────────────────────────────────────────────────────

let fcmToken: { value: string; until: number; project: string } | null = null

async function fcmAccess() {
  const now = Date.now()
  if (fcmToken && fcmToken.until > now) return fcmToken
  const sa = JSON.parse(process.env.FCM_SERVICE_ACCOUNT || '{}') as { client_email?: string; private_key?: string; project_id?: string; token_uri?: string }
  if (!sa.client_email || !sa.private_key || !sa.project_id) throw new Error('FCM_SERVICE_ACCOUNT notöğri')
  const aud = sa.token_uri || 'https://oauth2.googleapis.com/token'
  const iat = Math.floor(now / 1000)
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claims = b64url(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud, iat, exp: iat + 3600 }))
  const signer = createSign('RSA-SHA256')
  signer.update(`${head}.${claims}`)
  const jwt = `${head}.${claims}.${b64url(signer.sign(sa.private_key))}`
  const res = await fetch(aud, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }),
  })
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string }
  if (!res.ok || !data.access_token) throw new Error(`FCM token: ${res.status} ${data.error || ''}`)
  fcmToken = { value: data.access_token, until: now + ((data.expires_in || 3600) - 300) * 1000, project: sa.project_id }
  return fcmToken
}

async function sendAndroid(token: string, msg: PushMessage): Promise<PushResult> {
  const { value, project } = await fcmAccess()
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${project}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${value}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        token,
        notification: { title: msg.title, body: msg.body || '' },
        data: { url: msg.url || '/' },
        android: { priority: 'high', notification: { channel_id: 'birtizim', color: '#373435', default_sound: true } },
      },
    }),
  })
  if (res.ok) return 'ok'
  const text = await res.text().catch(() => '')
  // Token eskirgan / app o'chirilgan
  if (res.status === 404 || /UNREGISTERED|registration-token-not-registered/.test(text)) return 'gone'
  console.error('FCM:', res.status, text.slice(0, 300))
  return 'error'
}

// ── iPhone: APNs ─────────────────────────────────────────────────────────────

let apnsJwt: { value: string; until: number } | null = null

function apnsAuth() {
  const now = Date.now()
  if (apnsJwt && apnsJwt.until > now) return apnsJwt.value
  const key = createPrivateKey((process.env.APNS_KEY || '').replace(/\\n/g, '\n'))
  const head = b64url(JSON.stringify({ alg: 'ES256', kid: process.env.APNS_KEY_ID!.trim() }))
  const claims = b64url(JSON.stringify({ iss: process.env.APNS_TEAM_ID!.trim(), iat: Math.floor(now / 1000) }))
  const sig = edSign('sha256', Buffer.from(`${head}.${claims}`), { key, dsaEncoding: 'ieee-p1363' })
  // Apple: kalit 20–60 daqiqa ichida yangilanadi
  apnsJwt = { value: `${head}.${claims}.${b64url(sig)}`, until: now + 40 * 60 * 1000 }
  return apnsJwt.value
}

function sendIos(token: string, msg: PushMessage): Promise<PushResult> {
  const host = process.env.APNS_SANDBOX === '1' ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com'
  const payload = JSON.stringify({ aps: { alert: { title: msg.title, body: msg.body || '' }, sound: 'default' }, url: msg.url || '/' })
  return new Promise((resolve) => {
    let done = false
    const finish = (r: PushResult) => { if (!done) { done = true; resolve(r) } }
    const client = http2.connect(host)
    client.on('error', (e) => { console.error('APNs:', e.message); finish('error') })
    const req = client.request({
      ':method': 'POST',
      ':path': `/3/device/${token}`,
      authorization: `bearer ${apnsAuth()}`,
      'apns-topic': process.env.APNS_BUNDLE_ID?.trim() || 'com.birtizim.app',
      'apns-push-type': 'alert',
      'apns-priority': '10',
      'content-type': 'application/json',
    })
    let status = 0
    let body = ''
    req.setEncoding('utf8')
    req.on('response', (h) => { status = Number(h[':status']) })
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      client.close()
      if (status === 200) return finish('ok')
      if (status === 410 || /BadDeviceToken|Unregistered|DeviceTokenNotForTopic/.test(body)) return finish('gone')
      console.error('APNs:', status, body.slice(0, 300))
      finish('error')
    })
    req.on('error', (e) => { client.close(); console.error('APNs:', e.message); finish('error') })
    req.setTimeout(10000, () => { req.close(); client.close(); finish('error') })
    req.end(payload)
  })
}

export async function sendPush(platform: string, token: string, msg: PushMessage): Promise<PushResult> {
  const on = pushConfigured()
  try {
    if (platform === 'android' && on.android) return await sendAndroid(token, msg)
    if (platform === 'ios' && on.ios) return await sendIos(token, msg)
  } catch (e: any) {
    console.error('push:', e?.message || e)
    return 'error'
  }
  return 'error'
}
