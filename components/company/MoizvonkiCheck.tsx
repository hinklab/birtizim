'use client'

// Moi zvonki ulanishini tekshirish (Sozlamalar → Tashqi ulanishlar). Faqat o'qiydi: kalit ishlayaptimi,
// qo'ng'iroq xabarlari hozir qayerga ketyapti (eski CRM?), kabinetdagi xodimlar, oxirgi 30 kun qo'ng'iroqlari.

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { SelectMenu } from '@/components/ui/select-menu'

type Result = {
  hooks: { event: string; url: string }[]
  hooksError: string | null
  employees: { name: string | null; email: string | null; active: boolean | null }[]
  employeesError: string | null
  calls: { total: number; answered: number; withRecording: number; incoming: number; outgoing: number; lastAt: string | null; byUser: { user: string; count: number }[] }
}

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('ru-RU', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—')

export function MoizvonkiCheck() {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [res, setRes] = useState<Result | null>(null)
  const [act, setAct] = useState<'connect' | 'import' | null>(null)
  const [note, setNote] = useState('')
  const [map, setMap] = useState<Record<string, string>>({})
  const [staff, setStaff] = useState<{ id: string; full_name: string }[]>([])
  // Umumiy raqamlar: kompaniya raqami → jamoa (bir necha xodim bitta raqamdan gaplashadi) yoki bitta xodim.
  // Moi zvonki'da login bitta bo'lgani uchun qo'ng'iroq egasi raqam bo'yicha aniqlanadi (lib/telephony/lines.ts)
  const [lines, setLines] = useState<Record<string, string>>({})
  const [teams, setTeams] = useState<{ id: string; name: string }[]>([])
  const [seenLines, setSeenLines] = useState<string[]>([])
  const [newLine, setNewLine] = useState('')
  const [newTarget, setNewTarget] = useState('')
  const [lineBusy, setLineBusy] = useState(false)

  // Raqamlar kalit kiritilmasdan ham sozlanadi — shuning uchun darhol yuklanadi (va tekshiruvdan keyin yangilanadi)
  useEffect(() => {
    fetch('/api/telephony/moizvonki/connect', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (j) { setMap(j.map || {}); setStaff(j.staff || []); setLines(j.lines || {}); setTeams(j.teams || []); setSeenLines(j.seenLines || []) } }).catch(() => {})
  }, [res])

  async function saveLine(number: string, target: string) {
    setErr(''); setNote(''); setLineBusy(true)
    try {
      const r = await fetch('/api/telephony/moizvonki/connect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'line', number, target: target || null }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || 'Saqlanmadi')
      setLines(j.lines || {})
      if (j.moved) setNote(`Şu raqamdagi ${j.moved} ta qöng‘iroq qayta biriktirildi.`)
      return true
    } catch (e: any) { setErr(e?.message || 'Saqlanmadi'); return false } finally { setLineBusy(false) }
  }
  const fmtLine = (k: string) => (k.length === 9 ? `+998 ${k.slice(0, 2)} ${k.slice(2, 5)} ${k.slice(5, 7)} ${k.slice(7)}` : k)
  const targetOptions = [
    { value: '', label: '— biriktirilmagan —' },
    ...teams.map((t) => ({ value: `row:${t.id}`, label: `Jamoa: ${t.name}` })),
    ...staff.map((e) => ({ value: e.id, label: e.full_name })),
  ]
  const lineKeys = Array.from(new Set([...Object.keys(lines), ...seenLines])).sort()

  async function saveMap(user: string, employeeId: string) {
    setErr('')
    const r = await fetch('/api/telephony/moizvonki/connect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'map', user, employeeId: employeeId || null }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) { setErr(j?.error || 'Saqlanmadi'); return }
    setMap(j.map || {})
  }

  const mzUsers = res ? Array.from(new Set([
    ...res.employees.map((e) => (e.email || '').trim().toLowerCase()).filter(Boolean),
    ...res.calls.byUser.map((u) => u.user.trim().toLowerCase()).filter((u) => u.includes('@')),
  ])) : []

  async function post(action: 'connect' | 'import') {
    setAct(action); setErr(''); setNote('')
    try {
      const call = async () => {
        const r = await fetch('/api/telephony/moizvonki/connect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, days: 30 }) })
        const j = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(j?.error || `Xato (${r.status})`)
        return j
      }
      if (action === 'connect') { await call(); setNote('Ulandi: endi har qöng‘iroq tugaşi bilan saytga tuşadi.'); await run(); return }
      // Yozuvlar 15 tadan ko'chiriladi (server vaqt chegarasi) — hammasi tugaguncha o'zi davom etadi
      let added = 0, saved = 0, failed = 0, total = 0
      for (let i = 0; i < 80; i++) {
        const j = await call()
        total = j.total; added += j.added; saved += j.saved; failed += j.failed
        setNote(`Moi zvonki’da ${total} ta qöng‘iroq. Qöşildi: ${added}, yozuv köçirildi: ${saved}${failed ? `, köçmadi: ${failed}` : ''}${j.more ? ' — davom etmoqda…' : '.'}`)
        // Hech narsa siljimasa (hammasi xato) — to'xtaymiz, aks holda cheksiz aylanadi
        if (!j.more || (j.saved === 0 && j.added === 0)) break
      }
    } catch (e: any) { setErr(e?.message || 'Bajarilmadi') } finally { setAct(null) }
  }

  async function run() {
    setBusy(true); setErr('')
    try {
      const r = await fetch('/api/telephony/moizvonki/check', { cache: 'no-store' })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `Xato (${r.status})`)
      setRes(j)
    } catch (e: any) { setErr(e?.message || 'Tekşirilmadi'); setRes(null) } finally { setBusy(false) }
  }

  const ours = (u: string) => /1tzm\.com/i.test(u)

  return (
    <div className="mt-2 mb-4 rounded-lg border border-slate-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[length:calc(15*var(--px))] font-bold text-slate-900">Moi zvonki ulanişi</p>
          <p className="mt-0.5 text-sm text-slate-600">Kalit işlayaptimi, qöng‘iroqlar hozir qaysi tizimga ketyapti va oxirgi 30 kunda nechta yozuv bor.</p>
        </div>
        <button type="button" onClick={() => void run()} disabled={busy}
          className="h-10 shrink-0 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1.5">
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}Tekşiriş
        </button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => void post('connect')} disabled={act !== null}
          className="h-10 rounded-lg bg-[#373435] px-4 text-sm font-semibold text-white hover:bg-[#4a4748] disabled:opacity-50 inline-flex items-center gap-1.5">
          {act === 'connect' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}Saytga ulaş
        </button>
        <button type="button" onClick={() => void post('import')} disabled={act !== null}
          className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1.5">
          {act === 'import' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}Oxirgi 30 kun qöng‘iroqlarini olib keliş
        </button>
      </div>
      <p className="mt-2 text-xs text-slate-500">«Saytga ulaş» — Moi zvonki qöng‘iroq tugaganini şu saytga xabar qiladi (boşqa tizimga ulangan bölsa, örnini şu sayt oladi).</p>
      {note && <p role="status" className="mt-2 text-sm text-emerald-700">{note}</p>}

      {/* Umumiy raqamlar — kalit kiritilmasdan ham sozlanadi */}
      <div className="mt-4 border-t border-slate-100 pt-4 text-sm">
        <p className="font-semibold text-slate-900">Raqamlar: kim gaplaşadi</p>
        <p className="mt-0.5 text-slate-500">Moi zvonki’da login bitta, şuning uçun qöng‘iroq kimniki ekani raqam böyiça aniqlanadi. Bir raqamdan bir neça xodim gaplaşsa — jamoani tanlang: qöng‘iroq jamoaning har a'zosiga sanaladi.</p>
        <ul className="mt-3 space-y-2">
          {lineKeys.map((k) => (
            <li key={k} className="flex flex-wrap items-center gap-2">
              <span className="w-44 shrink-0 font-medium tabular-nums text-slate-800">{fmtLine(k)}</span>
              <SelectMenu value={lines[k] || ''} onChange={(v) => void saveLine(k, v)} ariaLabel={`${fmtLine(k)} — kimniki`} className="h-9 w-64" options={targetOptions} />
            </li>
          ))}
          <li className="flex flex-wrap items-center gap-2">
            <input value={newLine} onChange={(e) => setNewLine(e.target.value)} inputMode="tel" placeholder="77 010 66 00" aria-label="Yangi raqam"
              className="h-9 w-44 shrink-0 rounded-lg border border-slate-200 bg-white px-3 text-sm tabular-nums text-slate-900 placeholder:text-slate-400" />
            <SelectMenu value={newTarget} onChange={setNewTarget} ariaLabel="Yangi raqam — kimniki" className="h-9 w-64" options={targetOptions} />
            <button type="button" disabled={lineBusy || !newTarget || newLine.replace(/\D/g, '').length < 9}
              onClick={async () => { if (await saveLine(newLine, newTarget)) { setNewLine(''); setNewTarget('') } }}
              className="h-9 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40 inline-flex items-center gap-1.5">
              {lineBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}Raqam qöşiş
            </button>
          </li>
        </ul>
      </div>
      {err && <p role="alert" className="mt-3 text-sm font-medium text-rose-700">{err}</p>}
      {res && (
        <div className="mt-4 space-y-4 text-sm" role="status">
          <p className="font-semibold text-emerald-700">Kalit işlayapti</p>

          <div>
            <p className="font-semibold text-slate-900">Qöng‘iroq xabarlari ketadigan joy</p>
            {res.hooksError ? <p className="mt-1 text-rose-700">{res.hooksError}</p>
              : res.hooks.length === 0 ? <p className="mt-1 text-slate-600">Hech qayerga ulanmagan — boşqa CRM’ga ketmayapti.</p>
              : (
                <ul className="mt-1 space-y-1">
                  {res.hooks.map((h) => (
                    <li key={h.event + h.url} className="flex flex-wrap gap-x-2">
                      <span className="text-slate-500">{h.event}</span>
                      <span className={ours(h.url) ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-700'}>{h.url}</span>
                      <span className="text-slate-500">{ours(h.url) ? '— bizning sayt' : '— boşqa tizim (eski CRM böliši mumkin)'}</span>
                    </li>
                  ))}
                </ul>
              )}
          </div>

          <div>
            <p className="font-semibold text-slate-900">Oxirgi 30 kun</p>
            <p className="mt-1 text-slate-700 tabular-nums">
              {res.calls.total} ta qöng‘iroq ({res.calls.incoming} kiruvçi, {res.calls.outgoing} çiquvçi), {res.calls.answered} tasi gaplaşilgan,
              {' '}{res.calls.withRecording} tasida yozuv bor. Oxirgisi: {when(res.calls.lastAt)}
            </p>
            {res.calls.byUser.length > 0 && (
              <p className="mt-1 text-slate-500">{res.calls.byUser.map((u) => `${u.user}: ${u.count}`).join(' · ')}</p>
            )}
          </div>

          {mzUsers.length > 0 && (
            <div>
              <p className="font-semibold text-slate-900">Kim gaplaşadi</p>
              <p className="mt-0.5 text-slate-500">Moi zvonki’dagi har bir telefon qaysi xodimniki — qöng‘iroqlari Analitikada şu xodim ostida çiqadi.</p>
              <ul className="mt-2 space-y-2">
                {mzUsers.map((u) => (
                  <li key={u} className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 truncate text-slate-700">{u}</span>
                    <SelectMenu value={map[u] || ''} onChange={(v) => void saveMap(u, v)} ariaLabel={`${u} — xodim`} className="h-9 w-56"
                      options={[{ value: '', label: '— tanlang —' }, ...staff.map((e) => ({ value: e.id, label: e.full_name }))]} />
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <p className="font-semibold text-slate-900">Kabinetdagi xodimlar</p>
            {res.employeesError ? <p className="mt-1 text-slate-500">{res.employeesError}</p>
              : res.employees.length === 0 ? <p className="mt-1 text-slate-500">Röyxat böş</p>
              : <p className="mt-1 text-slate-700">{res.employees.map((e) => [e.name, e.email].filter(Boolean).join(' — ') + (e.active === false ? ' (nofaol)' : '')).join(' · ')}</p>}
          </div>
        </div>
      )}
    </div>
  )
}
