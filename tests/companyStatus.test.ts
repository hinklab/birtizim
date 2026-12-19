import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { companyPaused, forgetCompanyStatus } from '@/lib/company/status'
import { BIRTIZIM_COMPANY_ID } from '@/lib/company/tenant'

// Kompaniya to'xtatilganmi tekshiruvi: eslab qolish, orqa fonda yangilash, yozish so'rovida qat'iy tekshiruv
const ID = '11111111-1111-4111-8111-111111111111'
let status = 'active'
let calls = 0
let fail = false

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://db.test'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'k'
  status = 'active'; calls = 0; fail = false
  forgetCompanyStatus(ID)
  vi.useFakeTimers()
  vi.stubGlobal('fetch', vi.fn(async () => {
    calls++
    if (fail) throw new Error('tarmoq')
    return new Response(JSON.stringify([{ status }]), { status: 200 })
  }))
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('companyPaused', () => {
  it('birtizim hech qachon to\'xtatilmaydi va bazaga bormaydi', async () => {
    expect(await companyPaused(BIRTIZIM_COMPANY_ID)).toBe(false)
    expect(calls).toBe(0)
  })

  it('birinchi so\'rov bazadan o\'qiydi, 30 soniya ichida qayta so\'ramaydi', async () => {
    expect(await companyPaused(ID)).toBe(false)
    vi.advanceTimersByTime(29_000)
    expect(await companyPaused(ID)).toBe(false)
    expect(calls).toBe(1)
  })

  it('eskirgan qiymat: o\'qish so\'rovi kutmaydi, yangisi orqa fonda olinadi', async () => {
    await companyPaused(ID)
    status = 'paused'
    vi.advanceTimersByTime(60_000)
    const deferred: Promise<unknown>[] = []
    expect(await companyPaused(ID, { defer: (p) => deferred.push(p) })).toBe(false) // eski qiymat
    expect(deferred).toHaveLength(1)
    await deferred[0]
    expect(await companyPaused(ID, { defer: (p) => deferred.push(p) })).toBe(true) // yangilangan
    expect(calls).toBe(2)
  })

  it('yozish so\'rovi eskirgan qiymatga ishonmaydi', async () => {
    await companyPaused(ID)
    status = 'paused'
    vi.advanceTimersByTime(60_000)
    expect(await companyPaused(ID, { strict: true, defer: () => {} })).toBe(true)
  })

  it('juda eski qiymat (6 soatdan ortiq) — o\'qish so\'rovi ham kutadi', async () => {
    await companyPaused(ID)
    status = 'paused'
    vi.advanceTimersByTime(7 * 3600_000)
    expect(await companyPaused(ID, { defer: () => {} })).toBe(true)
  })

  it('bazaga ulanib bo\'lmasa — oxirgi ma\'lum qiymat, u yo\'q bo\'lsa false', async () => {
    fail = true
    expect(await companyPaused(ID)).toBe(false)
    fail = false; status = 'paused'
    expect(await companyPaused(ID)).toBe(true)
    fail = true
    vi.advanceTimersByTime(60_000)
    expect(await companyPaused(ID, { strict: true })).toBe(true)
  })

  it('bir vaqtdagi so\'rovlar bazaga bir marta boradi', async () => {
    const [a, b, c] = await Promise.all([companyPaused(ID), companyPaused(ID), companyPaused(ID)])
    expect([a, b, c]).toEqual([false, false, false])
    expect(calls).toBe(1)
  })
})
