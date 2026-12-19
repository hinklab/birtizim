import { describe, expect, it } from 'vitest'
import { dupKey, isNetworkEvent, mergeInteractions, requestParts } from '@/lib/perf/classify'

// Namunalar — 18–19.12 dagi haqiqiy diagnostika yozuvlari
const req = (duration_ms: number, detail: string, rtt: number | null = 250, downlink: number | null = 1.4) =>
  ({ kind: 'request', duration_ms, detail, rtt, downlink })

describe('requestParts', () => {
  it('kutish, yuklash, navbat va server vaqtini ajratadi', () => {
    const p = requestParts('/api/crm/chats · kutiş 2061 ms, yuklaş 1 ms, navbat 900 ms · server: mw-auth 7, mw-company 739, app 647, cold 11, leads 300')
    expect(p).toMatchObject({ wait: 2061, down: 1, queue: 900, server: 7 + 739 + 647, known: true, hasApp: true })
  })
  it('boshqa domen (Supabase) uchun vaqtlar yo\'q', () => {
    expect(requestParts('vlfqsjksajmfaubjbmeo.supabase.co/rest/v1/orders').known).toBe(false)
  })
})

describe('isNetworkEvent — internet', () => {
  it('internet uzilgan: Supabase so\'rovi 93 s osilib turgan', () => {
    expect(isNetworkEvent(req(92942, 'vlfqsjksajmfaubjbmeo.supabase.co/rest/v1/orders', 300, 1.3))).toBe(true)
  })
  it('brauzer internetni juda sekin deb baholagan (javob 1,8 s, 0,25 Mbit/s)', () => {
    expect(isNetworkEvent(req(5179, 'vlfqsjksajmfaubjbmeo.supabase.co/rest/v1/orders', 1800, 0.25))).toBe(true)
  })
  it('server 0,9 s da javob bergan, brauzerga 6,8 s da yetgan', () => {
    expect(isNetworkEvent(req(6861, '/api/employees/workers · kutiş 6839 ms, yuklaş 20 ms · server: mw-auth 4, mw-company 341, app 563', 750))).toBe(true)
  })
  it('oldindan yuklash navbatda turgan (eski yozuv: navbat yozilmagan)', () => {
    expect(isNetworkEvent(req(2191, '/profile · kutiş 346 ms, yuklaş 4 ms · server: mw-auth 3, mw-company 0'))).toBe(true)
    expect(isNetworkEvent(req(7771, '/orders/x/tech-card · kutiş 998 ms, yuklaş 31 ms · server: mw-auth 4, mw-company 286'))).toBe(true)
  })
  it('yangi yozuv: navbat aniq yozilgan', () => {
    expect(isNetworkEvent(req(4000, '/rating · kutiş 800 ms, yuklaş 200 ms, navbat 3000 ms · server: mw-auth 3, mw-company 0'))).toBe(true)
  })
})

describe('isNetworkEvent — sayt', () => {
  it('server kodi sekin: chat soni 9 s, shundan 8,7 s serverda', () => {
    expect(isNetworkEvent(req(9132, '/api/crm/chats · kutiş 9126 ms, yuklaş 2 ms · server: mw-auth 4, mw-company 2203, app 6546', 150, 6.95))).toBe(false)
  })
  it('server vaqti o\'lchanmagan so\'rov (buyurtma yaratish 6 s) — saytga yoziladi', () => {
    expect(isNetworkEvent(req(6098, '/api/orders/create · kutiş 6094 ms, yuklaş 2 ms · server: mw-auth 5, mw-company 188'))).toBe(false)
  })
  it('sahifa serverda uzoq yig\'ilgan', () => {
    expect(isNetworkEvent(req(2498, '/dashboard · kutiş 380 ms, yuklaş 2110 ms · server: mw-auth 3, mw-company 0'))).toBe(false)
  })
  it('Supabase so\'rovi 2–5 s (sababi noma\'lum) — saytga yoziladi', () => {
    expect(isNetworkEvent(req(3273, 'vlfqsjksajmfaubjbmeo.supabase.co/rest/v1/orders'))).toBe(false)
  })
  it('qotish va bosishga kech javob hech qachon internet emas', () => {
    expect(isNetworkEvent({ kind: 'longtask', duration_ms: 12_000, detail: 'js 100', rtt: 2000, downlink: 0.1 })).toBe(false)
    expect(isNetworkEvent({ kind: 'input', duration_ms: 500, detail: 'click', rtt: 2000 })).toBe(false)
  })
  it('internet bahosi yo\'q (eski brauzer) — xato bermaydi', () => {
    expect(isNetworkEvent({ kind: 'request', duration_ms: 2500, detail: '/api/x · kutiş 2400 ms, yuklaş 1 ms' })).toBe(false)
  })
})

describe('dupKey', () => {
  it('bir xil yozuv — bir xil kalit; vaqti farq qilsa — boshqa', () => {
    const a = { employee_id: 'e1', kind: 'request', page: '/dashboard', duration_ms: 28776, detail: 'x' }
    expect(dupKey(a)).toBe(dupKey({ ...a }))
    expect(dupKey(a)).not.toBe(dupKey({ ...a, duration_ms: 28777 }))
  })
})

describe('mergeInteractions — bitta harakat bitta sanaladi', () => {
  const at = '2026-12-19T10:02:07.1+00:00'
  const inp = (detail: string, duration_ms: number, created_at = at) => ({ employee_id: 'e1', kind: 'input', page: '/dashboard', duration_ms, detail, created_at })
  it('19.12, 15:02: bitta tugma 3 ta yozuv edi — bitta qoladi, eng uzuni', () => {
    const out = mergeInteractions([inp('keydown', 1152), inp('keypress', 1152), inp('keyup', 976)])
    expect(out).toHaveLength(1)
    expect(out[0].duration_ms).toBe(1152)
  })
  it('pointerup + click — bitta', () => {
    expect(mergeInteractions([inp('pointerup', 440), inp('click', 440)])).toHaveLength(1)
  })
  it('bir to\'plamdagi ikki xil bosish (davomiyligi uzoq farq qiladi) — ikkalasi qoladi', () => {
    expect(mergeInteractions([inp('click', 400), inp('click', 1500)])).toHaveLength(2)
  })
  it('boshqa vaqt yoki boshqa tur — birlashtirilmaydi', () => {
    expect(mergeInteractions([inp('keydown', 500), inp('keyup', 500, '2026-12-19T10:03:00+00:00')])).toHaveLength(2)
    expect(mergeInteractions([inp('keydown', 500), inp('click', 500)])).toHaveLength(2)
  })
})
