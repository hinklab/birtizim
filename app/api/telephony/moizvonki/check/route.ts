import { NextResponse } from 'next/server'
import { getFileActor } from '@/lib/storage/access'
import { moizvonkiCreds, mzCall, mzListCalls, MzError } from '@/lib/telephony/moizvonki'

export const dynamic = 'force-dynamic'

// Moi zvonki ulanishini tekshirish (faqat admin, hech narsa yozmaydi):
//  — kalit ishlayaptimi; — qo'ng'iroq xabarlari (webhook) hozir qaysi manzillarga ketyapti (masalan, eski CRM'ga);
//  — kabinetdagi xodimlar; — oxirgi 30 kundagi qo'ng'iroqlar va yozuvlar soni.

const shortUrl = (u: string) => { try { const x = new URL(u); return `${x.host}${x.pathname}` } catch { return u.slice(0, 80) } }

export async function GET() {
  const actor = await getFileActor()
  if (!actor || String(actor.role || '').toLowerCase() !== 'admin') return NextResponse.json({ error: 'Faqat admin' }, { status: 403 })
  const cr = await moizvonkiCreds()
  if (!cr) return NextResponse.json({ error: 'Moi zvonki manzili, email va API kaliti qöyilmagan' }, { status: 400 })

  try {
    const since = Math.floor(Date.now() / 1000) - 30 * 86400
    const [hooks, employees, calls] = await Promise.all([
      mzCall<any>(cr, 'webhook.list').catch((e) => ({ error: e.message })),
      mzCall<any>(cr, 'company.list_employee').catch((e) => ({ error: e.message })),
      mzListCalls(cr, since, { maxPages: 10 }),
    ])

    // webhook.list javobi: { event: url } yoki [{ event, url }] — ikkalasini ham o'qiymiz
    const hookRows: { event: string; url: string }[] = []
    const h = hooks?.hooks ?? hooks?.results ?? hooks
    if (Array.isArray(h)) for (const x of h) hookRows.push({ event: String(x.event ?? x.action ?? ''), url: shortUrl(String(x.url ?? x.hook ?? '')) })
    else if (h && typeof h === 'object' && !h.error) for (const [event, url] of Object.entries(h)) if (typeof url === 'string') hookRows.push({ event, url: shortUrl(url) })

    const empRaw = employees?.results ?? employees?.employees ?? employees
    const empList = Array.isArray(empRaw) ? empRaw.map((e: any) => ({
      name: String(e.name ?? e.full_name ?? e.user_name ?? '').trim() || null,
      email: String(e.user_name ?? e.email ?? e.account ?? '') || null,
      active: e.active === undefined ? null : Boolean(Number(e.active)),
    })) : []

    const byUser = new Map<string, number>()
    for (const c of calls) byUser.set(c.user_account || '—', (byUser.get(c.user_account || '—') || 0) + 1)
    const last = calls.reduce((m, c) => Math.max(m, Number(c.start_time) || 0), 0)

    return NextResponse.json({
      ok: true,
      hooks: hookRows,
      hooksError: hooks?.error || null,
      employees: empList,
      employeesError: employees?.error || null,
      calls: {
        total: calls.length,
        answered: calls.filter((c) => Number(c.answered) === 1).length,
        withRecording: calls.filter((c) => c.recording).length,
        incoming: calls.filter((c) => Number(c.direction) === 0).length,
        outgoing: calls.filter((c) => Number(c.direction) === 1).length,
        lastAt: last ? new Date(last * 1000).toISOString() : null,
        byUser: Array.from(byUser.entries()).map(([user, count]) => ({ user, count })),
      },
    })
  } catch (e: any) {
    const status = e instanceof MzError && e.status >= 400 && e.status < 500 ? 400 : 502
    return NextResponse.json({ error: e?.message || String(e) }, { status })
  }
}
