import { describe, expect, it } from 'vitest'
import { fetchAllRows, selectAll, selectAllIn } from '@/lib/supabase/fetchAll'

// Baza bitta so'rovda 1000 qatordan ortiq bermaydi — sahifalab o'qish hech qatorni tashlamasligi va takrorlamasligi kerak (Tizim 2)

/** Soxta baza: n ta qator, 1000 talik chegara bilan; failAt — shu sahifa boshida xato */
function fakeTable(n: number, failAt?: number) {
  const calls: [number, number][] = []
  const page = async (from: number, to: number) => {
    calls.push([from, to])
    if (failAt !== undefined && from === failAt) return { data: null, error: { message: 'tarmoq uzildi' } }
    const end = Math.min(n - 1, to, from + 999)
    const data = from > end ? [] : Array.from({ length: end - from + 1 }, (_, i) => ({ id: from + i }))
    return { data, error: null }
  }
  return { page, calls }
}

describe('selectAll', () => {
  for (const n of [0, 1, 999, 1000, 1001, 2000, 2500, 4321]) {
    it(`${n} ta qatorni to'liq va takrorsiz o'qiydi`, async () => {
      const { page } = fakeTable(n)
      const { data, error } = await selectAll(page)
      expect(error).toBeNull()
      expect(data).toHaveLength(n)
      expect(new Set(data!.map((r) => r.id)).size).toBe(n)
    })
  }

  it("1000 tadan kam bo'lsa bitta so'rov yuboradi", async () => {
    const { page, calls } = fakeTable(250)
    await selectAll(page)
    expect(calls).toEqual([[0, 999]])
  })

  it('sahifalardan biri xato bersa — yarim ro\'yxat emas, xato qaytaradi', async () => {
    const { page } = fakeTable(3500, 2000)
    const { data, error } = await selectAll(page)
    expect(data).toBeNull()
    expect(error?.message).toBe('tarmoq uzildi')
  })

  it("birinchi so'rov xato bersa — xato", async () => {
    const { page } = fakeTable(10, 0)
    const { data, error } = await selectAll(page)
    expect(data).toBeNull()
    expect(error).not.toBeNull()
  })

  it('chegaradan oshsa — xato (cheksiz aylanmaydi)', async () => {
    const { page } = fakeTable(5000)
    const { data, error } = await selectAll(page, 3000)
    expect(data).toBeNull()
    expect(error?.message).toMatch(/3000/)
  })
})

describe('selectAllIn', () => {
  it("id'larni bo'laklab, hammasini qaytaradi", async () => {
    const ids = Array.from({ length: 400 }, (_, i) => String(i))
    const seen: number[] = []
    const { data, error } = await selectAllIn(ids, async (chunk) => {
      seen.push(chunk.length)
      return { data: chunk.map((id) => ({ id })), error: null }
    }, 150)
    expect(error).toBeNull()
    expect(seen).toEqual([150, 150, 100])
    expect(data).toHaveLength(400)
  })

  it("bo'lak xato bersa — xato", async () => {
    const { data, error } = await selectAllIn(['a', 'b', 'c'], async (chunk) =>
      chunk.includes('c') ? { data: null, error: { message: 'xato' } } : { data: chunk.map((id) => ({ id })), error: null }, 2)
    expect(data).toBeNull()
    expect(error?.message).toBe('xato')
  })

  it("bo'sh ro'yxatda so'rov yubormaydi", async () => {
    let called = false
    const { data } = await selectAllIn([], async () => { called = true; return { data: [], error: null } })
    expect(called).toBe(false)
    expect(data).toEqual([])
  })
})

describe('fetchAllRows (eski yordamchi)', () => {
  it("2500 qatorni to'liq o'qiydi", async () => {
    const { page } = fakeTable(2500)
    expect(await fetchAllRows(page)).toHaveLength(2500)
  })
  it('xatoda tashlaydi', async () => {
    const { page } = fakeTable(2500, 1000)
    await expect(fetchAllRows(page)).rejects.toThrow('tarmoq uzildi')
  })
})
