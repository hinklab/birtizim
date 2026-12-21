'use client'

// Sozlamalar → CRM → "Tashqi ulanishlar": kompaniyaning Telegram boti, menejeri, ManyChat va AI boti (admin qo'yadi),
// hamda kiruvchi kalitlar (lid ko'prigi, ManyChat). Kalit kelgan so'rov shu kompaniyaga yoziladi (lib/company/integrations.ts).
// Yangi kiruvchi kalit faqat bir marta to'liq ko'rinadi; admin qo'ygan maxfiy kalit — faqat oxirgi 4 belgisi.

import { useCallback, useEffect, useState } from 'react'
import { Check, Copy, Loader2 } from 'lucide-react'
import { LoadError } from '@/components/ui/load-error'
import { confirmDialog } from '@/components/ui/app-dialog'
import { hasFeature } from '@/lib/company/features'
import { MoizvonkiCheck } from '@/components/company/MoizvonkiCheck'
import { cn } from '@/lib/utils'

type Kind = 'ingest' | 'ingest_uv' | 'manychat' | 'meta_verify' | 'moizvonki_hook'

const ROWS: { kind: Kind; title: string; about: string; path: string; header: string; method?: string; show: () => boolean }[] = [
  { kind: 'ingest', title: 'Lid köprigi', about: 'Instagram yoki Telegram botingiz yangi lidni şu manzilga yuboradi.', path: '/api/leads/ingest', header: 'Authorization: Bearer <kalit>', show: () => true },
  { kind: 'ingest_uv', title: 'UV lid köprigi', about: 'Ikkinçi yönaliş (UV) lidlari — alohida kalit bilan.', path: '/api/leads/ingest', header: 'Authorization: Bearer <kalit>', show: () => hasFeature('crm_lines') },
  { kind: 'manychat', title: 'ManyChat', about: 'ManyChat External Request şu manzilga yuboriladi.', path: '/api/leads/manychat', header: 'x-bot-secret: <kalit>', show: () => hasFeature('crm_manychat') },
  { kind: 'meta_verify', title: 'Meta reklama formasi — webhook', about: 'Meta ilovasi → Webhooks → Page: Callback URL va Verify token (kalit) şu; keyin «leadgen» ga obuna böling. Yuqorida sahifa id’si, sahifa tokeni va ilova siri qöyilgan bölişi kerak.', path: '/api/leads/meta', header: 'Verify token: <kalit>', method: 'Callback URL:', show: () => true },
]

type Field = 'tg_manager' | 'manychat_api_key' | 'manychat_page' | 'ai_bot_url' | 'ai_bot_secret' | 'elevenlabs_api_key' | 'meta_page_id' | 'meta_page_token' | 'meta_app_secret'
  | 'moizvonki_domain' | 'moizvonki_user' | 'moizvonki_api_key'
type Services = {
  tg_bot: { username: string | null } | null
  tg_manager: string | null
  manychat_api_key: string | null
  manychat_page: string | null
  ai_bot_url: string | null
  ai_bot_secret: string | null
  elevenlabs_api_key: string | null
  meta_page_id: string | null
  meta_page_token: string | null
  meta_app_secret: string | null
  moizvonki_domain: string | null
  moizvonki_user: string | null
  moizvonki_api_key: string | null
}
type State = { keys: Record<Kind, string | null>; services: Services; inherited: Record<'tg_bot' | Field, boolean> }

/** Kompaniya xizmatlari: admin qiymatni qo'yadi. secret — saqlangach faqat oxirgi 4 belgi ko'rinadi */
const FIELD_ROWS: { field: Field; title: string; about: string; placeholder: string; secret?: boolean; show: () => boolean }[] = [
  { field: 'tg_manager', title: 'Menejer Telegram’i', about: 'Bot mijozga «Menejerga yoziş» tugmasida şu Telegram’ni beradi.', placeholder: '@username', show: () => true },
  { field: 'manychat_api_key', title: 'ManyChat API kaliti', about: 'CRM’dan Instagram’ga javob yoziş uçun. ManyChat → Settings → API.', placeholder: 'API kaliti', secret: true, show: () => hasFeature('crm_manychat') },
  { field: 'manychat_page', title: 'ManyChat sahifasi', about: 'Lid kartasidan ManyChat suhbatini oçiş uçun. ManyChat manzilidagi fb… raqami.', placeholder: 'fb1234567890', show: () => hasFeature('crm_manychat') },
  { field: 'ai_bot_url', title: 'AI bot manzili', about: 'Instagram’ga avtomatik javob beradigan bot. Sayt mijoz xabarini şu manzilga uzatadi.', placeholder: 'https://…/reply', show: () => hasFeature('crm_manychat') },
  { field: 'ai_bot_secret', title: 'AI bot kaliti', about: 'AI bot sörovni şu kalit bilan tanib oladi (x-bot-secret).', placeholder: 'Kalit', secret: true, show: () => hasFeature('crm_manychat') },
  { field: 'meta_page_id', title: 'Meta reklama formasi: sahifa id’si', about: 'Reklama formasi ulangan Facebook sahifasi. Sahifa → About → Page ID (faqat raqamlar).', placeholder: '1234567890', show: () => true },
  { field: 'meta_page_token', title: 'Meta reklama formasi: sahifa tokeni', about: 'Lidni Meta’dan olish uçun (leads_retrieval ruxsati bilan, muddatsiz sahifa tokeni).', placeholder: 'EAA…', secret: true, show: () => true },
  { field: 'meta_app_secret', title: 'Meta reklama formasi: ilova siri', about: 'Meta yuborgan xabar haqiqiyligini tekşiriş uçun. Ilova → App settings → Basic → App secret.', placeholder: '32 belgi', secret: true, show: () => true },
  { field: 'moizvonki_domain', title: 'Moi zvonki: kabinet manzili', about: 'Qöng‘iroq yozuvlari. Kabinetga kiriladigan manzil, masalan bookfactory.moizvonki.ru.', placeholder: 'nom.moizvonki.ru', show: () => true },
  { field: 'moizvonki_user', title: 'Moi zvonki: admin email’i', about: 'Kabinetga administrator kiradigan email (API şu nomdan işlaydi).', placeholder: 'email@…', show: () => true },
  { field: 'moizvonki_api_key', title: 'Moi zvonki: API kaliti', about: 'Kabinet → Nastroyki → Integratsiya → API kaliti.', placeholder: 'API kaliti', secret: true, show: () => true },
  { field: 'elevenlabs_api_key', title: 'Ovozni matnga (ElevenLabs)', about: 'Mijozning Instagram va Telegram’dagi ovozli xabari CRM’da matn bölib körinadi, AI bot ham uni tuşunadi.', placeholder: 'ElevenLabs API kaliti', secret: true, show: () => true },
]

const input = 'h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none'
const btn = 'h-10 shrink-0 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1.5'
const INHERITED = 'Hozir umumiy (eski) sozlama işlayapti'

export function IntegrationsPanel() {
  const [state, setState] = useState<State | null>(null)
  const keys = state?.keys ?? null
  const [loadErr, setLoadErr] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [fresh, setFresh] = useState<{ kind: Kind; key: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const [err, setErr] = useState('')
  const [draft, setDraft] = useState<Partial<Record<Field | 'token', string>>>({})
  const [saved, setSaved] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoadErr('')
    try {
      const r = await fetch('/api/company/integrations', { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      setState(j)
    } catch (e: any) { setLoadErr(e?.message || 'Yuklanmadi') }
  }, [])
  useEffect(() => { void load() }, [load])

  async function post(tag: string, body: Record<string, unknown>): Promise<any | null> {
    setBusy(tag); setErr(''); setCopied(false); setSaved(null)
    try {
      const r = await fetch('/api/company/integrations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `Xato (${r.status})`)
      setState(j)
      return j
    } catch (e: any) { setErr(e?.message || 'Saqlanmadi'); return null } finally { setBusy(null) }
  }

  async function act(kind: Kind, action: 'create' | 'remove') {
    if (keys?.[kind] && !(await confirmDialog({
      title: action === 'remove' ? 'Kalit öçirilsinmi?' : 'Yangi kalit yaratilsinmi?',
      message: 'Eski kalit darhol işlamay qoladi — bot yoki ManyChat sozlamasida ham almaştirish kerak.',
      confirmLabel: action === 'remove' ? 'Öçiriş' : 'Yangi kalit', tone: 'warning',
    }))) return
    const j = await post(kind, { kind, action })
    if (j) setFresh(j.key ? { kind, key: j.key } : null)
  }

  async function setField(field: Field, value: string) {
    const j = await post(field, { action: 'set', field, value })
    if (j) { setDraft((d) => ({ ...d, [field]: '' })); setSaved(field) }
  }

  async function connectBot() {
    const token = (draft.token || '').trim()
    if (!token) return
    if (state?.services.tg_bot && !(await confirmDialog({
      title: 'Bot almaştirilsinmi?', message: 'Hozirgi bot uzilib, yangisi ulanadi.', confirmLabel: 'Almaştiriş', tone: 'warning',
    }))) return
    const j = await post('bot', { action: 'bot_connect', token })
    if (j) { setDraft((d) => ({ ...d, token: '' })); setSaved('bot') }
  }

  async function disconnectBot() {
    if (!(await confirmDialog({
      title: 'Bot uzilsinmi?', message: 'Mijozlarga buyurtma xabarlari va xodimlarga CRM xabarlari to‘xtaydi. Bot Telegram’da qoladi — keyin qayta ulaş mumkin.',
      confirmLabel: 'Uziş', tone: 'warning',
    }))) return
    await post('bot', { action: 'bot_disconnect' })
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const bot = state?.services.tg_bot

  return (
    <section aria-labelledby="crm-integrations" className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
      <h2 id="crm-integrations" className="text-lg font-bold tracking-tight text-slate-900">Taşqi ulanişlar</h2>
      <p className="mt-1 text-sm text-slate-600">Kompaniyangizning Telegram boti, Instagram va lid manbalari. Kalitlar saqlangaç qayta körsatilmaydi.</p>
      {loadErr && <LoadError className="mt-4" message={loadErr} onRetry={load} />}
      {!keys && !loadErr && <p className="mt-4 text-sm text-slate-500">Yuklanmoqda…</p>}

      {state && (
        <ul className="mt-4 divide-y divide-slate-100 border-t border-slate-100">
          <li className="py-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[length:calc(15*var(--px))] font-bold text-slate-900">Telegram bot</p>
                <p className="mt-0.5 text-sm text-slate-600">Mijozlarga buyurtma holati, xodimlarga CRM xabarlari va Telegram Business yozişmasi. Tokenni @BotFather beradi.</p>
                {!bot && state.inherited.tg_bot && <p className="mt-1 text-xs text-amber-700">{INHERITED}</p>}
              </div>
              <div className="flex items-center gap-2">
                <span className={cn('text-sm', bot ? 'font-semibold text-slate-800' : 'text-slate-400')}>{bot ? `@${bot.username || 'bot'} ulangan` : 'Ulanmagan'}</span>
                {bot && <button type="button" disabled={busy !== null} onClick={() => void disconnectBot()}
                  className="h-9 rounded-lg px-3 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50">Uziş</button>}
              </div>
            </div>
            <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); void connectBot() }}>
              <input type="password" autoComplete="off" value={draft.token || ''} onChange={(e) => setDraft((d) => ({ ...d, token: e.target.value }))}
                placeholder={bot ? 'Boşqa bot tokeni' : 'Bot tokeni (123456:ABC…)'} aria-label="Telegram bot tokeni" className={input} />
              <button type="submit" disabled={busy !== null || !(draft.token || '').trim()} className={btn}>
                {busy === 'bot' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}{bot ? 'Almaştiriş' : 'Ulaş'}
              </button>
            </form>
            {saved === 'bot' && bot && <p role="status" className="mt-2 text-sm text-emerald-700">@{bot.username} ulandi: Telegram xabarlari endi şu saytga keladi.</p>}
          </li>

          {FIELD_ROWS.filter((r) => r.show()).map((r) => {
            const cur = state.services[r.field]
            const value = draft[r.field] ?? ''
            return (
              <li key={r.field} className="py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[length:calc(15*var(--px))] font-bold text-slate-900">{r.title}</p>
                    <p className="mt-0.5 text-sm text-slate-600">{r.about}</p>
                    {!cur && state.inherited[r.field] && <p className="mt-1 text-xs text-amber-700">{INHERITED}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={cn('max-w-[16rem] truncate text-sm tabular-nums', cur ? 'font-semibold text-slate-800' : 'text-slate-400')}>
                      {cur ? (r.secret ? `Kalit ${cur}` : r.field === 'tg_manager' ? `@${cur}` : cur) : "Qöyilmagan"}
                    </span>
                    {cur && <button type="button" disabled={busy !== null} onClick={() => void setField(r.field, '')}
                      className="h-9 rounded-lg px-3 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50">Öçiriş</button>}
                  </div>
                </div>
                <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); void setField(r.field, value) }}>
                  <input type={r.secret ? 'password' : 'text'} autoComplete="off" value={value} onChange={(e) => setDraft((d) => ({ ...d, [r.field]: e.target.value }))}
                    placeholder={r.placeholder} aria-label={r.title} className={input} />
                  <button type="submit" disabled={busy !== null || !value.trim()} className={btn}>
                    {busy === r.field && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}{cur ? 'Almaştiriş' : 'Saqlaş'}
                  </button>
                </form>
                {saved === r.field && <p role="status" className="mt-2 text-sm text-emerald-700">Saqlandi</p>}
              </li>
            )
          })}
        </ul>
      )}

      {state?.services.moizvonki_api_key && state.services.moizvonki_domain && state.services.moizvonki_user && <MoizvonkiCheck />}

      {keys && (
        <ul className="divide-y divide-slate-100 border-y border-slate-100">
          {ROWS.filter((r) => r.show()).map((r) => (
            <li key={r.kind} className="py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[length:calc(15*var(--px))] font-bold text-slate-900">{r.title}</p>
                  <p className="mt-0.5 text-sm text-slate-600">{r.about}</p>
                  <p className="mt-1.5 break-all text-xs text-slate-500">{r.method || 'POST'} {origin}{r.path} · {r.header}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={cn('text-sm tabular-nums', keys[r.kind] ? 'font-semibold text-slate-800' : 'text-slate-400')}>{keys[r.kind] ? `Kalit ${keys[r.kind]}` : 'Kalit yöq'}</span>
                  <button type="button" disabled={busy !== null} onClick={() => void act(r.kind, 'create')}
                    className="h-9 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1.5">
                    {busy === r.kind && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}{keys[r.kind] ? 'Yangi kalit' : 'Kalit yaratiş'}
                  </button>
                  {keys[r.kind] && (
                    <button type="button" disabled={busy !== null} onClick={() => void act(r.kind, 'remove')}
                      className="h-9 rounded-lg px-3 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50">Öçiriş</button>
                  )}
                </div>
              </div>
              {fresh?.kind === r.kind && (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-3" role="status">
                  <code className="min-w-0 flex-1 break-all text-sm font-semibold text-slate-900">{fresh.key}</code>
                  <button type="button" onClick={() => { void navigator.clipboard?.writeText(fresh.key).then(() => setCopied(true)) }}
                    className="h-9 rounded-lg bg-[#373435] px-3 text-sm font-bold text-white hover:bg-[#4a4748] inline-flex items-center gap-1.5">
                    {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}{copied ? 'Nusxalandi' : 'Nusxalaş'}
                  </button>
                  <p className="w-full text-xs text-slate-500">Kalitni hozir bot yoki ManyChat sozlamasiga qöying — keyin u qayta körsatilmaydi.</p>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {err && <p role="alert" className="mt-3 text-sm font-medium text-rose-700">{err}</p>}
    </section>
  )
}
