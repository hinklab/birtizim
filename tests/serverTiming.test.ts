import { describe, expect, it } from 'vitest'
import { markStep, steps, timed } from '@/lib/perf/serverTiming'

describe('steps — handler ichidagi qadamlar vaqti', () => {
  it('qadamlarni o\'lchab, javobga Server-Timing qo\'shadi', async () => {
    const t = steps()
    const v = await t.run('leads', new Promise<number>((r) => setTimeout(() => r(7), 20)))
    t.add('joined', 0)
    const res = t.apply(new Response('ok'))
    expect(v).toBe(7)
    const h = res.headers.get('Server-Timing') || ''
    expect(h).toMatch(/^leads;dur=\d+, joined;dur=0$/)
    expect(Number(/leads;dur=(\d+)/.exec(h)![1])).toBeGreaterThanOrEqual(15)
  })
  it('qadam xato bersa ham vaqt yoziladi va xato yuqoriga chiqadi', async () => {
    const t = steps()
    await expect(t.run('x', Promise.reject(new Error('boom')))).rejects.toThrow('boom')
    expect(t.apply(new Response('')).headers.get('Server-Timing')).toMatch(/^x;dur=\d+$/)
  })
  it('qadam bo\'lmasa sarlavha qo\'shilmaydi; timed bilan birga ishlaydi', async () => {
    expect(steps().apply(new Response('')).headers.get('Server-Timing')).toBeNull()
    const res = await timed(async () => { const t = steps(); t.add('a', 5); return t.apply(new Response('')) })()
    expect(res.headers.get('Server-Timing')).toMatch(/a;dur=5, app;dur=\d+/)
  })
})

describe('markStep — so\'rov davomida yig\'iladigan belgilar (actor, db, dbn)', () => {
  it('timed ichida yig\'iladi va app dan oldin yoziladi; bir xil nom qo\'shiladi', async () => {
    const res = await timed(async () => {
      markStep('db', 30); markStep('dbn', 1)
      await new Promise((r) => setTimeout(r, 5))
      markStep('db', 20); markStep('dbn', 1); markStep('actor', 400)
      return new Response('')
    })()
    expect(res.headers.get('Server-Timing')).toMatch(/^db;dur=50, dbn;dur=2, actor;dur=400, app;dur=\d+/)
  })
  it('ikki so\'rov bir vaqtda — belgilar aralashmaydi', async () => {
    const one = (name: string, ms: number) => timed(async () => { await new Promise((r) => setTimeout(r, ms)); markStep(name, 1); return new Response('') })()
    const [a, b] = await Promise.all([one('a', 10), one('b', 1)])
    expect(a.headers.get('Server-Timing')).toMatch(/^a;dur=1, app/)
    expect(b.headers.get('Server-Timing')).toMatch(/^b;dur=1, app/)
  })
  it('timed tashqarisida xato bermaydi', () => { expect(() => markStep('x', 1)).not.toThrow() })
})
