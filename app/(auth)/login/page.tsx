'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { forgetAppPush } from '@/lib/push/app'
import Link from 'next/link'
import { ArrowLeft, Eye, EyeOff, Loader2 } from 'lucide-react'
import { MODULES } from '@/lib/modules'
import { m } from 'motion/react'
import { MotionProvider } from '@/components/motion/MotionProvider'
import { sectionItem, sectionParent } from '@/lib/motion/variants'
import { markLoginPass } from '@/lib/auth/pinSession'
import { COMPANY_SLUG_RE, companyLoginEmail } from '@/lib/company/tenant'

/** Oxirgi kiritilgan kompaniya kodi — shu brauzerda eslab qolinadi */
const COMPANY_KEY = 'tz.company'

const field =
  'w-full h-12 lg:h-11 px-3.5 rounded-lg border border-slate-200 bg-white text-base lg:text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-colors focus:border-slate-400'

export default function LoginPage() {
  const [company, setCompany] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [moved, setMoved] = useState(false)
  // Bosh ekrandagi bölim kartochkasidan kelgan (?bolim=crm) — kirgandan keyin öşa bölim oçiladi
  const [section, setSection] = useState<(typeof MODULES)[number] | null>(null)

  // Kompaniya kodi: ?kod=… (eski saytdan yo'naltirilganda) yoki shu brauzerda oxirgi kiritilgani.
  // ?kochdi=1 — tizim yangi manzilga ko'chgani haqida izoh
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    setSection(MODULES.find((m) => m.id === q.get('bolim')) ?? null)
    const kod = (q.get('kod') || '').trim().toLowerCase()
    if (COMPANY_SLUG_RE.test(kod)) setCompany(kod)
    else try { setCompany(localStorage.getItem(COMPANY_KEY) || '') } catch { /* jim */ }
    setMoved(q.get('kochdi') === '1')
  }, [])
  // Telefon app'ida tizimdan chiqilgan bo'lsa — telefon push'dan ajratiladi (avvalgi xodim bildirishnomalari kelmasin)
  useEffect(() => { forgetAppPush() }, [])
  // Xodim yozuvi yöq yoki bloklangan akkaunt kirgan bölsa — izoh chiqadi va sessiya yopiladi (boşqa login bilan kiriş uçun)
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('e') !== 'noaccess') return
    setError("Bu akkauntga tizimga kiriş ruxsati yöq. Administratorga murojaat qiling.")
    createClient().auth.signOut({ scope: 'local' }).catch(() => {})
  }, [])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)

    // Login kompaniya ichida: ali + kompaniya kodi → ali@<kod>.1tzm.com (lib/company/tenant.ts). To'liq email ham qabul qilinadi
    const trimmedInput = email.trim()
    const code = company.trim().toLowerCase()
    let resolvedEmail = trimmedInput
    if (!resolvedEmail.includes('@')) {
      if (!COMPANY_SLUG_RE.test(code)) {
        setError("Kompaniya kodini yozing")
        setLoading(false)
        return
      }
      resolvedEmail = companyLoginEmail(code, resolvedEmail)
    }

    try {
      const supabase = createClient()
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: resolvedEmail,
        password: password.trim(),
      })

      if (authError) {
        setError(/invalid login credentials/i.test(authError.message) ? "Kompaniya kodi, login yoki parol notöğri" : authError.message)
        setLoading(false)
        return
      }
      try { if (code) localStorage.setItem(COMPANY_KEY, code) } catch { /* jim */ }

      // Login va parol bilan kirildi — shu vkladkada PIN so'ralmaydi
      markLoginPass()
      // Qayta kirildi — chiqqan belgisini olib tashlaymiz
      document.cookie = 'pf_logged_out=; Max-Age=0; path=/'
      // replace — "Orqaga" login sahifasiga emas, bölimlar ekraniga qaytaradi
      window.location.replace(section ? `/?bolim=${section.id}` : '/')
    } catch (err: any) {
      setError(err.message || 'Tizimga kirişda xatolik yuz berdi')
      setLoading(false)
    }
  }

  return (
    <MotionProvider>
      {/* Ikki ustun: chapda brend paneli (logo, oq), o'ngda kirish formasi. Telefonda faqat forma + rangli logo */}
      <div className="min-h-screen min-h-[100dvh] flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] bg-white">
        {/* Telefon/planşet: kompyuterdagi to'q brend panelining ixcham bandi — kiçik oq logo, şior va bölimlarga qaytiş.
            Forma pastdagi qolgan joyning örtasida turadi (oldin katta logo va keng oraliqlar ekranni böşliq bilan to'ldirardi) */}
        <header className="lg:hidden bg-[#373435] text-white px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-6">
          <div className="flex items-center justify-between">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/birtizim-logo-white.svg" alt="1tizim" className="h-7 w-auto" />
            <Link href="/" className="-mr-2 inline-flex h-10 items-center gap-1.5 rounded-md px-2 text-sm text-white/70 hover:text-white transition-colors outline-none focus-visible:ring-2 focus-visible:ring-white/60">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />Bölimlar
            </Link>
          </div>
          <p className="mt-6 text-[length:calc(26*var(--px))] font-semibold leading-[1.1] tracking-tight">Butun biznes<br />bitta tizimda.</p>
        </header>
        <aside className="hidden lg:flex flex-col justify-between bg-[#373435] text-white px-14 py-12" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/birtizim-logo-white.svg" alt="" className="w-[calc(200*var(--px))] h-auto" />
          <div className="max-w-md">
            <p className="text-4xl font-semibold leading-[1.1] tracking-tight">Butun biznes bitta tizimda.</p>
            <p className="mt-4 text-sm text-white/65">Işlab çiqariş, sotuv, savdo, ombor, xodimlar va marketing.</p>
          </div>
          <p className="text-xs text-white/45">© {new Date().getFullYear()} 1tizim</p>
        </aside>

        <main className="flex flex-1 items-center justify-center px-5 py-8 sm:px-8 lg:py-10">
          <m.div className="w-full max-w-sm" variants={sectionParent} initial="hidden" animate="show">
            <m.div variants={sectionItem}>
              <Link href="/" className="max-lg:hidden inline-flex items-center gap-1.5 rounded-md text-sm text-slate-500 hover:text-slate-900 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-slate-400">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />Bölimlar
              </Link>
              <h1 className="lg:mt-4 text-2xl font-semibold tracking-tight text-slate-900">
                {section ? `${section.name} bölimiga kiriş` : 'Tizimga kiriş'}
              </h1>
              <p className="mt-1 text-sm text-slate-500">Kompaniya kodi, login va parolingizni kiriting</p>
              {moved && (
                <p role="status" className="mt-5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-700">
                  Tizim yangi manzilga köçdi. Eski login va parolingiz bilan kiring.
                </p>
              )}
            </m.div>

            <m.form variants={sectionItem} onSubmit={handleLogin} className="mt-6 lg:mt-8 space-y-4 lg:space-y-5">
              <div>
                <label htmlFor="login-company" className="block text-sm font-medium text-slate-800 mb-1.5">
                  Kompaniya kodi
                </label>
                <input
                  id="login-company"
                  type="text"
                  value={company}
                  onChange={(e) => setCompany(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                  placeholder="masalan: kompaniyam"
                  autoCapitalize="none"
                  autoCorrect="off"
                  autoComplete="organization"
                  spellCheck={false}
                  className={field}
                />
              </div>
              <div>
                <label htmlFor="login-name" className="block text-sm font-medium text-slate-800 mb-1.5">
                  Login
                </label>
                <input
                  id="login-name"
                  type="text"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Ism Familiya"
                  autoCapitalize="none"
                  autoCorrect="off"
                  autoComplete="username"
                  spellCheck={false}
                  className={field}
                />
              </div>

              <div>
                <label htmlFor="login-password" className="block text-sm font-medium text-slate-800 mb-1.5">
                  Parol
                </label>
                {/* Ko'zcha: bosilsa parol ko'rinadi, yana bosilsa yashirinadi */}
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    autoComplete="current-password"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    aria-describedby={error ? 'login-error' : undefined}
                    className={`${field} pr-12 [&::-ms-reveal]:hidden`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Parolni yaşiriş' : 'Parolni körsatiş'}
                    aria-pressed={showPassword}
                    aria-controls="login-password"
                    title={showPassword ? 'Parolni yaşiriş' : 'Parolni körsatiş'}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-[calc(18*var(--px))] h-[calc(18*var(--px))]" aria-hidden="true" /> : <Eye className="w-[calc(18*var(--px))] h-[calc(18*var(--px))]" aria-hidden="true" />}
                  </button>
                </div>
              </div>

              {error && (
                <p id="login-error" role="alert" className="text-sm text-rose-600">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="!mt-6 w-full h-12 lg:h-11 rounded-lg bg-[#373435] hover:bg-[#4a4748] disabled:opacity-50 text-white text-base lg:text-sm font-medium inline-flex items-center justify-center gap-1.5 transition-colors focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 outline-none"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Kirilmoqda...</span>
                  </>
                ) : (
                  <span>Kiriş</span>
                )}
              </button>
              <p className="text-xs text-slate-500">Login va parolni administrator beradi. Parolni Profil sahifasida özgartirasiz.</p>
            </m.form>
          </m.div>
        </main>
      </div>
    </MotionProvider>
  )
}
