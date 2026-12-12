import { NextResponse, type NextRequest } from 'next/server'
import { runAsCompany } from '@/lib/storage/access'
import { companyBySecret } from '@/lib/company/integrations'
import { moizvonkiCreds, mzListCalls } from '@/lib/telephony/moizvonki'
import { ingestMzCall } from '@/lib/telephony/calls'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// Moi zvonki → sayt: qo'ng'iroq tugadi (call.finish). Manzildagi kalit — kompaniyaning `moizvonki_hook` kaliti
// (Sozlamalar → Tashqi ulanishlar → Moi zvonki → «Saytga ulash» yaratadi va Moi zvonki'ga yozadi).
// Moi zvonki xabarida imzo yo'q, shuning uchun xabardagi ma'lumotga ishonilmaydi: qo'ng'iroq db_call_id bo'yicha
// Moi zvonki API'sidan qayta olinadi va o'shandan saqlanadi. Har doim 200 qaytariladi (Moi zvonki qayta yubormasin).

export async function POST(req: NextRequest, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params
  const companyId = await companyBySecret('moizvonki_hook', key || '')
  if (!companyId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const body = await req.json().catch(() => null)
  const ev = body?.event
  const action = String(body?.webhook?.action || '')
  if (!ev || (action && action !== 'call.finish') || !ev.db_call_id) return NextResponse.json({ ok: true, skipped: true })

  return runAsCompany(companyId, async () => {
    try {
      const cr = await moizvonkiCreds(companyId)
      if (!cr) return NextResponse.json({ ok: true, skipped: 'not-configured' })
      const id = Number(ev.db_call_id)
      // Qo'ng'iroq boshlangan vaqtdan 5 daqiqa oldindan qidiriladi (vaqt kelmasa — oxirgi 2 soat)
      const start = Number(ev.start_time) > 0 ? Number(ev.start_time) : Math.floor(Date.now() / 1000) - 7200
      const list = await mzListCalls(cr, start - 300, { maxPages: 3 })
      const call = list.find((c) => Number(c.db_call_id) === id)
      if (!call) return NextResponse.json({ ok: true, skipped: 'not-found' })
      const res = await ingestMzCall(call)
      return NextResponse.json({ ok: true, recording: res.recording })
    } catch (e: any) {
      console.error('moizvonki hook:', e?.message || e)
      return NextResponse.json({ ok: false })
    }
  })
}
