import 'server-only'
import { serviceClient } from '@/lib/storage/access'
import { leadEvent } from '@/lib/crm/leads'

// Sotuv 1 (2026-12-16): mijozga buyurtma yozilganda — shu mijozning ochiq lidi bo'lsa, buyurtma lidga o'zi bog'lanadi.
// Oldin lid faqat lid kartasidagi "Buyurtma yozish" tugmasi orqali bog'lanardi: BF'da 90 kunda 315 buyurtma, 49 lid —
// birortasi bog'lanmagan, voronka va konversiya noto'g'ri chiqardi.
//
// Qoidalar:
//  - lid shu mijozga biriktirilgan (client_id) YOKI telefoni mijozning raqamlaridan biriga mos (oxirgi 9 raqam);
//  - lid hali buyurtmasiz va "Buyurtma berdi" emas. "Bekor" lid ham olinadi (ular odatda arxivda turadi — arxivdan
//    chiqariladi): mijoz baribir buyurtma berdi, demak u yo'qotilmagan. Bekor bo'lmagan arxiv lid olinmaydi;
//  - so'nggi 90 kunda kelgan, liniyasi buyurtma bilan bir xil (UV / asosiy);
//  - bir nechta bo'lsa — avval ochig'i, keyin eng yangisi. Lid kimga biriktirilgan bo'lsa, o'shanda qoladi.
// Natija lid kartasidagi qo'lda bog'lash bilan bir xil: bosqich "Jarayon", tarixga "order_link" (details.auto = true).

const WINDOW_DAYS = 90
const last9 = (v: unknown) => {
  const d = String(v ?? '').replace(/\D/g, '')
  return d.length >= 9 ? d.slice(-9) : null
}

export async function autoLinkLeadToOrder(p: {
  clientId: string | null
  orderId: string
  orderNumbers: string[]
  line: 'uv' | 'main'
  actorId: string | null
}): Promise<string | null> {
  if (!p.clientId) return null
  try {
    const db = serviceClient()
    const { data: client } = await db.from('clients').select('phone_primary, phone_secondary').eq('id', p.clientId).maybeSingle()
    const phones = new Set([last9(client?.phone_primary), last9(client?.phone_secondary)].filter(Boolean) as string[])

    const since = new Date(Date.now() - WINDOW_DAYS * 864e5).toISOString()
    let q = db
      .from('leads')
      .select('id, stage, client_id, phone, first_contact_at, created_at, archived_at')
      .or('archived_at.is.null,stage.eq.lost')
      .is('result', null)
      .is('order_id', null)
      .neq('stage', 'won')
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(500)
    q = p.line === 'uv' ? q.eq('line', 'uv') : q.neq('line', 'uv')
    const { data: leads, error } = await q
    if (error) { console.error('autoLink leads:', error.message); return null }

    const match = (leads || []).filter((l: any) => l.client_id === p.clientId || (phones.size && phones.has(last9(l.phone) || '')))
    const lead = match.find((l: any) => l.stage !== 'lost') || match[0]
    if (!lead) return null

    const now = new Date().toISOString()
    const { error: uErr } = await db.from('leads').update({
      order_id: p.orderId, client_id: p.clientId, stage: 'in_progress', substage: null, archived_at: null, updated_at: now,
      first_contact_at: lead.first_contact_at ?? now, reason_id: null, reason_note: null, next_contact_at: null,
    }).eq('id', lead.id).is('order_id', null)
    if (uErr) { console.error('autoLink update:', uErr.message); return null }
    await leadEvent({
      leadId: lead.id, actorId: p.actorId, type: 'order_link', fromStage: lead.stage, toStage: 'in_progress',
      note: p.orderNumbers.join(', '), details: { auto: true, by: lead.client_id === p.clientId ? 'client' : 'phone' },
    })
    return lead.id
  } catch (e: any) {
    // Bog'lanmasa ham buyurtma yaratilaveradi
    console.error('autoLink:', e?.message || e)
    return null
  }
}
