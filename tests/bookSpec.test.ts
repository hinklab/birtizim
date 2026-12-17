import { describe, expect, it } from 'vitest'
import { EMPTY_BOOK_SPEC, isNoCover, parseSpec, postpressFromSpec, spineFromPages, validateSpec } from '@/lib/orders/bookSpec'

// Kitob texnik ko'rsatkichlari: buyurtma formasi va server shu funksiyalar bilan tekshiradi
describe('parseSpec', () => {
  it("ro'yxatda yo'q qiymatni qabul qilmaydi", () => {
    const s = parseSpec({ title: 'Kitob', pages: '120.7', printer: 'yoq-printer', format: 'A5' })
    expect(s.title).toBe('Kitob')
    expect(s.pages).toBe(120)
    expect(s.printer).toBe('')
    expect(s.format).toBe('A5')
  })
  it("bo'sh yoki noto'g'ri kirish — bo'sh spec", () => {
    expect(parseSpec(null).title).toBe('')
    expect(parseSpec('matn').pages).toBeNull()
    expect(parseSpec({ pages: -5 }).pages).toBeNull()
  })
  it('nomni 200 belgigacha qisqartiradi va bo\'shliqni olib tashlaydi', () => {
    expect(parseSpec({ title: '  Nom  ' }).title).toBe('Nom')
    expect(parseSpec({ title: 'x'.repeat(300) }).title).toHaveLength(200)
  })
})

describe('validateSpec', () => {
  it("bo'sh spec — majburiy maydonlar xato", () => {
    const e = validateSpec(EMPTY_BOOK_SPEC)
    for (const k of ['title', 'pages', 'format', 'bookType', 'printer', 'paper']) expect(e).toHaveProperty(k)
  })
})

describe('bosmadan keyingi ishlar', () => {
  it('muqovasiz A4 — faqat qadoqlash', () => {
    const s = parseSpec({ coverType: 'none', format: 'A4' })
    expect(isNoCover(s)).toBe(true)
    expect(postpressFromSpec(s)).toEqual(['qadoqlash'])
  })
  it('muqovasiz A5 — qirqish va qadoqlash', () => {
    expect(postpressFromSpec(parseSpec({ coverType: 'none', format: 'A5' }))).toEqual(['rezka1', 'qadoqlash'])
  })
  it('har doim qadoqlash bilan tugaydi', () => {
    const ops = postpressFromSpec(parseSpec({ format: 'A5', binding: 'termokley', lamination: 'glossy' }))
    expect(ops[ops.length - 1]).toBe('qadoqlash')
  })
})

describe('umurtqa qalinligi', () => {
  it("sahifa yo'q — null, sahifa ko'p — qalinroq", () => {
    expect(spineFromPages(null)).toBeNull()
    const thin = spineFromPages(50)
    const thick = spineFromPages(400)
    expect(thin).not.toBeNull()
    expect(thick!).toBeGreaterThan(thin!)
  })
})
