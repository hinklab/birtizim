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

  useEffect(() => {
    if (!res) return
    fetch('/api/telephony/moizvonki/connect', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (j) { setMap(j.map || {}); setStaff(j.staff || []) } }).catch(() => {})
  }, [res])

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
      const r = await fetch('/api/telephony/moizvonki/connect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, days: 30 }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `Xato (${r.status})`)
      if (action === 'connect') { setNote('Ulandi: endi har qöng‘iroq tugaşi bilan saytga tuşadi.'); await run() }
      else setNote(`Moi zvonki’da ${j.total} ta qöng‘iroq. Yangi qöşildi: ${j.added}, yozuv köçirildi: ${j.saved}${j.failed ? `, köçmadi: ${j.failed}` : ''}.${j.more ? ' Qolganlari bor — tugmani yana bosing.' : ''}`)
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
          <p className="text-[15px] font-bold text-slate-900">Moi zvonki ulanişi</p>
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
