import { NextResponse, type NextRequest } from 'next/server'
import { timed } from '@/lib/perf/serverTiming'
import { UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'
import { advanceOrder } from '@/lib/orders/advanceOrder'
import { bookPages, parseSpec } from '@/lib/orders/bookSpec'
import { createClient } from '@/lib/supabase/server'
import { SHOP_FLOOR_ROLES, allowedWorkers } from '@/lib/kpi/workers'
import { specFactor } from '@/lib/kpi/points'
import { logActivity } from '@/lib/activity/log'
import { notifyNewWork } from '@/lib/notify/notify'
import { BONUS_TRACK, awardReadyBonus, notifyPoints, trackLabel } from '@/lib/kpi/award'
import { notifyClient } from '@/lib/clientBot/notify'
import { afterResponse } from '@/lib/server/afterResponse'
import { syncCompanyFeatures } from '@/lib/company/configServer'
import { consumeBookTrack, restoreBookTrack } from '@/lib/wms/autoConsume'
import type { User } from '@supabase/supabase-js'
import {
  boardPostpress,
  expectedPrintTracks,
  isPostpressOp,
  isPrintTrack,
  nextStageFor,
  postpressReady,
  postpressBlockedMessage,
} from '@/lib/orders/workflow'

export const dynamic = 'force-dynamic'

const ACTIONS = ['done', 'reopen', 'issue', 'clear_issue', 'start'] as const
/** "Bajarildi"ni qaytariş ("Qaytariş" tugmasi) ishlaydigan vaqt */
const UNDO_WINDOW_MS = 3 * 60_000
type Action = (typeof ACTIONS)[number]

/**
 * POST { orderId, track, action }
 *   track: 'pechat' | 'muqova'  (Bosma PDF / Bosma Muqova — "print" bosqichi)
 *        | 'rezka1' | 'tikish' | 'laminatsiya' | 'begovka' | 'termokley' | 'prujina' | 'rezka' | 'qadoqlash' (Bosmadan keyingi jarayon)
 *   action: 'done' | 'reopen' | 'issue' | 'clear_issue'
 * Bosqichdagi hamma ish bajarilgach buyurtma avtomatik keyingi bosqichga o'tadi:
 *   print → cutting (kitob) yoki ready;  cutting → ready.
 */
async function handlePOST(req: NextRequest) {
  // Kompaniya qo'shimchalari (mes_books) — nextStageFor/isSimpleFlow shunga qaraydi. Usiz kitobli kompaniyada
  // ham "oddiy oqim" deb hisoblanib, bosma tugagach buyurtma keyingi bosqichga o'tmay qolardi (12-dek, db5c6e5)
  const [actor] = await Promise.all([getFileActor(), syncCompanyFeatures()])
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json().catch(() => null)
  const orderId = String(body?.orderId ?? '')
  const track = String(body?.track ?? '')
  const action = String(body?.action ?? '') as Action
  // "Muammo bor" — izoh majburiy (nima noto'g'ri ekanini dizayner/menejer bilishi kerak)
  const note = String(body?.note ?? '').trim().slice(0, 2000)
  // KPI: "Bajarildi" (bosmadan keyingi jarayon) — kim ishlagani. Bo'sh bo'lsa — tugmani bosgan xodim
  const participants: string[] = Array.isArray(body?.participants)
    ? Array.from(new Set((body.participants as unknown[]).map(String).filter((x) => UUID_RE.test(x)))).slice(0, 20)
    : []
  // Tikish: har bir ishtirokchi nechta kitob qilgani { [employeeId]: son }
  const counts: Record<string, number> = {}
  if (body?.counts && typeof body.counts === 'object') {
    for (const [k, v] of Object.entries(body.counts as Record<string, unknown>)) {
      const n = Math.floor(Number(v))
      if (UUID_RE.test(k) && n > 0 && n < 1_000_000) counts[k] = n
    }
  }
  if (action === 'issue' && note.length < 3) return NextResponse.json({ error: 'Muammoni qisqaça yozing (kamida 3 ta belgi)' }, { status: 400 })
  if (!UUID_RE.test(orderId)) return NextResponse.json({ error: "orderId notöğri" }, { status: 400 })
  if (!isPrintTrack(track) && !isPostpressOp(track)) return NextResponse.json({ error: "track notöğri" }, { status: 400 })
  if (!ACTIONS.includes(action)) return NextResponse.json({ error: "action notöğri" }, { status: 400 })

  const db = serviceClient()
  const { data: order } = await db
    .from('orders')
    .select('id, order_number, quantity, stage, intake_type, tracks_expected, tracks_done, postpress_expected, postpress_done, tracks_started, has_issue, issue_topic, updated_at, order_items(spec, quantity)')
    .eq('id', orderId)
    .maybeSingle()
  if (!order) return NextResponse.json({ error: 'Buyurtma topilmadi' }, { status: 404 })

  const isPrint = isPrintTrack(track)
  // "Qaytariş": xato bosilgan "Bajarildi" — faqat uni bosgan xodimning özi, 3 daqiqa içida.
  // Buyurtma şu iş bilan avtomatik keyingi bosqiçga (Tayyor ham) ötgan bölsa — işning bosqiçiga qaytadi.
  const undo = action === 'reopen' && body?.undo === true
  if (undo) {
    const since = new Date(Date.now() - UNDO_WINDOW_MS).toISOString()
    const { count } = await db.from('activity_log').select('id', { count: 'exact', head: true })
      .eq('order_id', orderId).eq('track', track).eq('action', 'track_done')
      .eq('actor_id', actor.employeeId ?? '00000000-0000-0000-0000-000000000000').gte('created_at', since)
    if (!count) return NextResponse.json({ error: "Qaytariş vaqti ötib ketdi (yoki işni boşqa xodim belgilagan). Admin yoki menejerga ayting." }, { status: 409 })
    if (!(isPrint ? order.tracks_done : order.postpress_done || [])?.includes(track)) {
      return NextResponse.json({ error: 'Bu iş allaqaçon qayta oçilgan' }, { status: 409 })
    }
  }
  const undoFromReady = undo && order.stage === 'ready'

  // ── Kim nima qila oladi (B5, 2026-11-26) ──
  //  • "Bajarildi" / "Boşladim" — seh xodimi (bosmaçi, işçi) yoki ofis (admin, menejer, sotuv). Kimga ball yoziliş —
  //    "Kim işladi?" ro'yxati (pastda şu işga biriktirilganlar bilan tekşiriladi).
  //  • Bajarilgan işni qayta oçiş — faqat admin/menejer: u şu işdagi hamma xodimlarning ballarini bekor qiladi.
  //    Özi xato bosgan bölsa — 10 soniyalik "Qaytariş" (undo) ishlaydi.
  //  • Bajarilgan iş bo'yiça "Muammo bor" — ham ballarni bekor qiladi, şuning uçun faqat admin/menejer.
  const actorRole = String(actor.role || '').toLowerCase()
  const isBoss = actorRole === 'admin' || actorRole === 'manager'
  const isOffice = isBoss || actorRole === 'sales'
  const isShop = SHOP_FLOOR_ROLES.includes(actorRole)
  const alreadyDone = ((isPrint ? order.tracks_done : order.postpress_done) || []).includes(track)
  if ((action === 'done' || action === 'start') && !(isShop || isOffice)) {
    return NextResponse.json({ error: 'Işni seh xodimi yoki admin/menejer belgilaydi' }, { status: 403 })
  }
  if (action === 'reopen' && !undo && !isBoss) {
    return NextResponse.json({ error: "Bajarilgan işni faqat admin yoki menejer qayta oça oladi. Özingiz xato bosgan bölsangiz — pastda çiqadigan «Qaytariş» tugmasidan foydalaning." }, { status: 403 })
  }
  if (action === 'issue' && alreadyDone && !isBoss) {
    return NextResponse.json({ error: "Bajarilgan iş bo'yiça muammoni admin yoki menejer belgilaydi" }, { status: 403 })
  }
  // Nusxalar soni buyurtmadagidan oşmasin (aks holda ball ortiqça hisoblanadi)
  const orderQty = Number((order as any).quantity) || 0
  if (action === 'done' && orderQty > 0 && Object.keys(counts).length) {
    const sum = Object.values(counts).reduce((a, b) => a + b, 0)
    if (Object.values(counts).some((n) => n > orderQty) || sum > orderQty) {
      return NextResponse.json({ error: `Jami ${sum} ta körsatildi, buyurtmada esa ${orderQty} nusxa. Sonlarni tuzating.` }, { status: 400 })
    }
  }
  if (isPrint && !['print', 'cutting'].includes(order.stage) && !undoFromReady) {
    return NextResponse.json({ error: "Bosma işlari faqat 'Bosma' bosqiçida belgilanadi" }, { status: 409 })
  }
  // Bosmadan keyingi ish — faqat navbati kelganda (oldingi ishlari tugagan bo'lsa) "Bajarildi" qilinadi.
  // Qayta oçiş / muammo — navbatga qaramaydi.
  if (!isPrint && isPostpressOp(track)) {
    if (!['print', 'cutting'].includes(order.stage) && !undoFromReady) {
      return NextResponse.json({ error: "Bu iş faqat 'Bosmadan keyingi jarayon' bosqiçida belgilanadi" }, { status: 409 })
    }
    if (action === 'done' && !postpressReady(order, track)) {
      return NextResponse.json({ error: postpressBlockedMessage(order, track) }, { status: 409 })
    }
  }

  // Tashqi seh (qattiq muqova tashqarida yig'iladi): qaytganini faqat admin yoki menejer belgilaydi
  if (track === 'tashqi' && action !== 'start' && !['admin', 'manager'].includes(String(actor.role || '').toLowerCase())) {
    return NextResponse.json({ error: "Tashqi sehdan qaytganini admin yoki menejer belgilaydi" }, { status: 403 })
  }

  const doneField = isPrint ? 'tracks_done' : 'postpress_done'
  const done = new Set<string>((isPrint ? order.tracks_done : order.postpress_done) || [])
  // Ikki marta bosilsa (yoki ikki xodim bir vaqtda) — ball ikki marta yozilmasin
  if (action === 'done' && done.has(track)) {
    return NextResponse.json({ error: 'Bu iş allaqaçon bajarilgan' }, { status: 409 })
  }
  // Ish boshlandi (pechatnik faylni yuklab oldi): "Bosilmoqda" — kim va qachon. Birinchi boshlagan qoladi.
  // tracks_started ustuni hali bo'lmasa (bazani yangilash kerak) — jim o'tadi, boshqa amallarga ta'sir qilmaydi
  if (action === 'start') {
    if (done.has(track)) return NextResponse.json({ ok: true, skipped: 'done' })
    const { data: st, error: stErr } = await db.from('orders').select('tracks_started').eq('id', orderId).maybeSingle()
    if (stErr) return NextResponse.json({ ok: false, error: 'Bazani yangilash kerak (tracks_started)' }, { status: 409 })
    const cur = ((st as { tracks_started?: Record<string, unknown> } | null)?.tracks_started || {}) as Record<string, unknown>
    if (cur[track]) return NextResponse.json({ ok: true, already: cur[track] })
    const { data: me } = actor.employeeId
      ? await db.from('employees').select('full_name').eq('id', actor.employeeId).maybeSingle()
      : { data: null as { full_name: string | null } | null }
    const entry = { by: actor.employeeId, name: me?.full_name ?? null, at: new Date().toISOString() }
    const { error: upErr } = await db.from('orders').update({ tracks_started: { ...cur, [track]: entry }, updated_at: new Date().toISOString() }).eq('id', orderId)
    if (upErr) return NextResponse.json({ ok: false, error: upErr.message }, { status: 500 })
    // Tarix — javobdan keyin (3 ta so'rov: foydalanuvçi uni kutmaydi)
    await afterResponse('track-start', () => logActivity({ actor, action: 'track_start', orderId, track, fromStage: order.stage ?? null }))
    return NextResponse.json({ ok: true, started: entry })
  }

  // "Kim ishladi?" — tanlanganlar iş belgilanishidan OLDIN tekshiriladi: shu işga biriktirilmagan (yoki faol bo'lmagan)
  // xodim bo'lsa, iş "bajarildi" bo'lmaydi va hech kimga ball yozilmay qolmaydi
  let kpiWorkers: string[] | null = null
  if (action === 'done' && participants.length) {
    const ids = track === 'laminatsiya' ? participants.slice(0, 2) : participants
    const only = await allowedWorkers(db, track)
    let q = db.from('employees').select('id').in('id', ids).eq('is_active', true)
    q = only ? q.in('id', only) : q.in('role', SHOP_FLOOR_ROLES)
    const { data: okRows } = await q
    const ok = new Set((okRows || []).map((e: { id: string }) => e.id))
    if (ids.some((x) => !ok.has(x))) {
      return NextResponse.json({ error: "Tanlangan xodim bu işni bajaruvçilar röyxatida yöq. Oynani yopib, qayta oçing." }, { status: 400 })
    }
    kpiWorkers = ids
  }
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
  // Javob ketgandan keyin bajariladigan işlar (bildirişnomalar, Telegram, bonus)
  const background: (() => Promise<unknown>)[] = []
  let moveBackToPrint = false
  let moveBackToCutting = false
  // Bosma (PDF / Muqova) muammosi — fayl muammosi: buyurtma dizaynerga, "Dizayn TY" bosqichiga qaytadi
  const backToDesign = action === 'issue' && isPrint

  if (action === 'done') {
    done.add(track)
    if (order.has_issue && order.issue_topic === track) {
      patch.has_issue = false
      patch.issue_topic = null
    }
  } else if (action === 'reopen') {
    done.delete(track)
    moveBackToPrint = isPrint && (order.stage === 'cutting' || undoFromReady)
    moveBackToCutting = !isPrint && undoFromReady
  } else if (action === 'issue') {
    done.delete(track)
    patch.has_issue = true
    patch.issue_topic = track
    moveBackToPrint = isPrint && order.stage === 'cutting'
  } else {
    patch.has_issue = false
    patch.issue_topic = null
  }

  patch[doneField] = Array.from(done)
  // Iş tugadi / qaytarildi / muammo — "Bosilmoqda" belgisi şu yangilaşning özida olib tashlanadi (alohida 2 ta so'rov edi)
  {
    const started = (order as { tracks_started?: Record<string, unknown> | null }).tracks_started
    if (action !== 'clear_issue' && started && started[track]) {
      const { [track]: _gone, ...rest } = started
      patch.tracks_started = rest
    }
  }
  if (isPrint && !(order.tracks_expected || []).includes(track)) {
    patch.tracks_expected = Array.from(new Set([...expectedPrintTracks(order), track]))
  }
  if (backToDesign) {
    patch.stage = 'design_ready'
    patch.status = 'approval'
  } else if (moveBackToPrint) {
    patch.stage = 'print'
    patch.status = 'printing'
  } else if (moveBackToCutting) {
    patch.stage = 'cutting'
    patch.status = 'finishing'
  }

  // Muammo izohi — buyurtma tarixiga (kartada va dizayner kartasida ko'rsatiladi).
  // Buyurtmani yangilashdan OLDIN yoziladi: Kanban realtime orqali darhol qayta so'raganda izoh tayyor bo'lsin.
  if (action === 'issue') {
    const { error: logErr } = await db.from('order_history').insert({
      order_id: orderId,
      from_status: order.stage,
      to_status: 'issue',
      changed_by: actor.employeeId,
      comment: `[${track}] ${note}`,
    })
    if (logErr) console.error('track issue note log error:', logErr)
  }

  // Bir vaqtda ikki xodim (yoki ikki marta bosiş): yangilaş faqat buyurtma öqilgandan beri özgarmagan bölsa ötadi.
  // Aks holda biri ikkinçisining belgisini öçirib yuborardi yoki ball ikki marta yozilardi (B6, 2026-11-26)
  const { data: updRows, error: updErr } = await db.from('orders').update(patch)
    .eq('id', orderId).eq('updated_at', (order as any).updated_at).select('id')
  if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 })
  if (!updRows?.length) {
    return NextResponse.json({ error: "Bu buyurtma şu payt boşqa joyda özgardi. Bir soniyadan keyin qayta bosing." }, { status: 409 })
  }
  // Ball yozilmay qolsa — iş belgisi ham bekor qilinadi (xodim qayta bosa oladi, ball yöqolmaydi)
  const rollbackMark = async () => {
    const back: Record<string, unknown> = {
      [doneField]: (isPrint ? order.tracks_done : order.postpress_done) || [],
      has_issue: order.has_issue ?? false,
      issue_topic: order.issue_topic ?? null,
      updated_at: new Date().toISOString(),
    }
    if ('tracks_started' in patch) back.tracks_started = (order as any).tracks_started ?? {}
    await db.from('orders').update(back).eq('id', orderId)
  }

  // ── KPI: ish jurnali — bosma (Bosma PDF, Bosma Muqova) va bosmadan keyingi jarayon. Xato bo'lsa ham asosiy amal to'xtamaydi ──
  {
    try {
      if (action === 'done' && track !== 'tashqi') {
        // Tashqi seh — bizning xodim ishi emas, ball yozilmaydi
        // "Kim ishladi?" — barcha ishlarda tanlanadi (Laminatsiya — ko'pi bilan 2 kishi). Tanlanganlar shu ishga
        // biriktirilgan xodimlardan (Sozlamalar → KPI), bo'lmasa — seh xodimlaridan. Tanlanmagan bo'lsa — tugmani bosgan xodim
        // Tanlanganlar yuqorida tekshirilgan (kpiWorkers); tanlanmagan bo'lsa — tugmani bosgan xodim
        const ids = kpiWorkers ?? (actor.employeeId ? [actor.employeeId] : [])
        const { data: emps } = kpiWorkers
          ? { data: kpiWorkers.map((id) => ({ id })) }
          // Ball faqat seh xodimlariga (bosmachi, ishchi): tugmani admin, menejer yoki dizayner bossa — ball yozilmaydi
          : ids.length ? await db.from('employees').select('id').in('id', ids).eq('is_active', true).in('role', SHOP_FLOOR_ROLES) : { data: [] as { id: string }[] }
        const valid = (emps || []).map((e) => e.id)
        // Muqova tashqarida chiqadi (muqova sifatida rasm yuklangan) — Bosma Muqova uchun ball yozilmaydi
        // (ish belgilanadi, faqat ball 0). Qoida: lib/orders/externalCover.ts
        let noPoints = false
        if (valid.length && track === 'muqova') {
          const { count: imgCovers } = await db.from('order_files').select('id', { count: 'exact', head: true })
            .eq('order_id', orderId).eq('kind', 'cover').eq('status', 'uploaded').is('deleted_at', null).like('content_type', 'image/%')
          noPoints = Boolean(imgCovers)
        }
        if (valid.length) {
          const item = (order as any).order_items?.[0]
          const spec = (item?.spec || {}) as { pages?: number | null; format?: string | null }
          // Har kim nechta chiqargan bo'lsa — ulush shunga qarab (Laminatsiyadan tashqari); aks holda teng
          const counted = track !== 'laminatsiya' && valid.length > 1 && valid.every((id) => (counts[id] || 0) > 0)
          const countSum = counted ? valid.reduce((s, id) => s + counts[id], 0) : 0
          const shareOf = (id: string) => Math.max(0.0001, Math.round(((counted ? counts[id] / countSum : 1 / valid.length)) * 10000) / 10000)
          const logQty = Number((order as any).quantity) || Number(item?.quantity) || null
          const logPages = bookPages(parseSpec(spec)) || Number(spec.pages) || null
          // Qattiq muqova B5/A4 — Bosma PDF ×1,5 (lib/kpi/points.ts): ball shu yerda hisoblanadi, trigger faqat null bo'lsa hisoblaydi
          const factor = noPoints ? 1 : specFactor(track, spec as { coverType?: string | null; format?: string | null })
          let basePoints: number | null = null
          if (factor !== 1) {
            const { data: bp, error: bpErr } = await db.rpc('kpi_points', { p_track: track, p_qty: logQty, p_pages: logPages })
            if (!bpErr && bp != null) basePoints = Number(bp) * factor
          }
          // Ball darhol beriladi (tasdiqlangan) — kutish yo'q; brak bo'lsa qaytarib olinadi
          const { data: logged, error: logErr } = await db.from('work_logs').insert(valid.map((employee_id) => ({
            confirmed_at: new Date().toISOString(),
            order_id: orderId,
            order_number: (order as any).order_number ?? null,
            stage: isPrint ? 'print' : 'cutting',
            track,
            employee_id,
            share: shareOf(employee_id),
            quantity: logQty,
            pages: logPages,
            format: spec.format || null,
            marked_by: actor.employeeId,
            // Begovka — faqat ruchnoy stavka
            ...(track === 'begovka' ? { rate_key: 'begovka_ruchnoy' } : {}),
            // 0 berilsa baza triggeri ballni hisoblamaydi (faqat null bo'lsa hisoblaydi)
            ...(noPoints ? { points: 0 } : basePoints != null ? { points: Math.round(basePoints * shareOf(employee_id) * 100) / 100 } : {}),
          }))).select('employee_id, points')
          if (logErr) {
            console.error('work_logs insert:', logErr.message)
            await rollbackMark()
            return NextResponse.json({ error: "Ball yozilmadi, iş belgilanmadi. Qayta bosing." }, { status: 500 })
          }
          // Xodimga yashil bildirishnoma: necha ball, nima uchun (javobdan keyin, fonda)
          const pointsNotes = ((logged || []) as { employee_id: string; points: number | null }[]).filter((l) => Number(l.points) > 0).map((l) => ({
            employee_id: l.employee_id, points: Number(l.points) || 0, reason: `${trackLabel(track)} bajarildi`,
            orderId, orderNumber: (order as any).order_number ?? null,
          }))
          background.push(() => notifyPoints(pointsNotes))
        }
      } else if (action === 'reopen' || action === 'issue') {
        // Ish qayta ochildi — oldingi yozuvlar bekor (o'chirilmaydi, tarix qoladi)
        const { error: voidErr } = await db.from('work_logs').update({ voided_at: new Date().toISOString() })
          .eq('order_id', orderId).eq('track', track).is('voided_at', null)
        if (voidErr) console.error('work_logs void:', voidErr.message)
      }
    } catch (e: any) {
      console.error('work_logs:', e?.message || e)
    }
  }

  const who = `web:${actor.email ?? actor.userId}`
  if (backToDesign || moveBackToPrint || moveBackToCutting) {
    await db.from('order_stage_history').insert({ order_id: orderId, stage: patch.stage, changed_by: who })
  }
  // Tayyor'dan qaytdi — şu iş bilan berilgan +1 Tayyor bonusi bekor (yana Tayyor bölganda qayta beriladi)
  if (undoFromReady) {
    const { error: bErr } = await db.from('work_logs').update({ voided_at: new Date().toISOString() })
      .eq('order_id', orderId).eq('track', BONUS_TRACK).is('voided_at', null)
    if (bErr) console.error('undo bonus void:', bErr.message)
  }

  // Bosqichdagi barcha ishlar bajarildimi → avtomatik keyingi bosqich
  const updated = { ...order, ...patch } as typeof order
  let stage: string = (patch.stage as string) ?? order.stage
  if (action === 'done') {
    const required: string[] = isPrint ? expectedPrintTracks(updated) : boardPostpress(updated)
    const allDone = required.every((t) => done.has(t))
    const fromStage = isPrint ? 'print' : 'cutting'
    if (allDone && order.stage === fromStage) {
      const target = nextStageFor(updated)
      if (target) {
        // Foydalanuvçi allaqaçon aniqlangan — advanceOrder Auth'ga va xodimlar jadvaliga qayta bormaydi
        const res = await advanceOrder((await createClient()), orderId, target, {
          actor: { user: { id: actor.userId, email: actor.email ?? undefined, app_metadata: {}, user_metadata: {} } as unknown as User, role: actor.role },
        })
        if (res.success) stage = target
        // Tayyor — buyurtmada ishlagan har bir xodimga +1 ball (fonda)
        if (res.success && target === 'ready') background.push(() => awardReadyBonus(orderId))
        else if (!res.success) console.error('auto-advance failed:', orderId, fromStage, '→', target, res.error)
      }
    }
  }


  // Ombor (kitob hisoblagichi): bosma «Bajarildi» — qoğoz ombordan çiqadi; qayta oçilsa / muammo — qaytadi.
  // Fonda va xatosiz: ombor hisobi sex işini hech qaçon töxtatmaydi (lib/wms/autoConsume.ts)
  if (isPrint && action === 'done') background.push(() => consumeBookTrack(orderId, track, actor))
  else if (isPrint && alreadyDone && (action === 'reopen' || action === 'issue')) background.push(() => restoreBookTrack(orderId, track, actor))

  // Bildirishnoma: bu ish tugagach boshlasa bo'ladigan bo'lgan ishlar (yoki keyingi bosqich), muammo — dizaynerga.
  // Mijozga Telegram xabari: iş bajarildi / keyingi bosqich (holat o'zgarmasa yuborilmaydi). Ikkalasi — fonda
  background.push(
    () => notifyNewWork(orderId, order as any, actor.employeeId, action === 'issue' && backToDesign ? { issueNote: note } : undefined),
    () => notifyClient(orderId),
  )

  // Tarix: kim, qachon, qaysi ish; Bajarildi — kim ishlagani va nusxa soni; bosqich o'zgargan bo'lsa — qayerga.
  // Javobdan keyin (fonda): logActivity 3 ta ketma-ket so'rov — "Bajarildi" ularni kutmaydi (HOLAT.md T2)
  const activityStage = stage
  background.push(() => logActivity({
    actor,
    action: action === 'done' ? 'track_done' : action === 'reopen' ? 'track_reopen' : action === 'issue' ? 'issue' : 'issue_clear',
    orderId,
    track,
    fromStage: order.stage ?? null,
    toStage: activityStage !== order.stage ? activityStage : null,
    details: {
      ...(action === 'done' && kpiWorkers ? { workers: kpiWorkers.map((id) => ({ id, count: counts[id] ?? null })) } : {}),
      ...(action === 'issue' ? { note } : {}),
      ...(undo ? { note: 'Xato bosilgan «Bajarildi» qaytarildi' } : {}),
    },
  }))

  await afterResponse('track', () => Promise.allSettled(background.map((f) => f())))
  return NextResponse.json({ ok: true, done: Array.from(done), stage })
}

// Javobga server vaqti (Tizim 5, lib/perf/serverTiming.ts)
export const POST = timed(handlePOST)
