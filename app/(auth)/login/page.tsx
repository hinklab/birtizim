'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Eye, EyeOff, Loader2 } from 'lucide-react'
import { m } from 'motion/react'
import { MotionProvider } from '@/components/motion/MotionProvider'
import { sectionItem, sectionParent } from '@/lib/motion/variants'
import { markLoginPass } from '@/lib/auth/pinSession'

/** Login ("ali") shu domen bilan to'ldiriladi — lib/employees/server.ts dagi bilan bir xil */
const LOGIN_DOMAIN = process.env.NEXT_PUBLIC_LOGIN_DOMAIN || 'birtizim.com'

const field =
  'w-full h-11 px-3.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-100'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  // Xodim yozuvi yöq yoki bloklangan akkaunt kirgan bölsa — izoh chiqadi va sessiya yopiladi (boşqa login bilan kiriş uçun)
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('e') !== 'noaccess') return
    setError("Bu akkauntga tizimga kiriş ruxsati yöq. Administratorga murojaat qiling.")
    createClient().auth.signOut().catch(() => {})
  }, [])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)

    const trimmedInput = email.trim()
    let resolvedEmail = trimmedInput
    if (!resolvedEmail.includes('@')) {
      if (resolvedEmail.toLowerCase() === 'admin') {
        resolvedEmail = `admin@${LOGIN_DOMAIN}`
      } else {
        resolvedEmail = `${resolvedEmail.toLowerCase()}@${LOGIN_DOMAIN}`
      }
    }

    try {
      const supabase = createClient()
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: resolvedEmail,
        password: password.trim(),
      })

      if (authError) {
        setError(authError.message)
        setLoading(false)
        return
      }

      // Login va parol bilan kirildi — shu vkladkada PIN so'ralmaydi
      markLoginPass()
      // Qayta kirildi — chiqqan belgisini olib tashlaymiz
      document.cookie = 'pf_logged_out=; Max-Age=0; path=/'
      window.location.href = '/'
    } catch (err: any) {
      setError(err.message || 'Tizimga kirişda xatolik yuz berdi')
      setLoading(false)
    }
  }

  return (
    <MotionProvider>
      {/* Ikki ustun: chapda brend paneli (logo, oq), o'ngda kirish formasi. Telefonda faqat forma + rangli logo */}
      <div className="min-h-screen grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] bg-white">
        <aside className="hidden lg:flex flex-col justify-between bg-[#373435] text-white px-14 py-12" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/birtizim-logo-white.svg" alt="" className="w-[200px] h-auto" />
          <div className="max-w-md">
            <p className="text-4xl font-semibold leading-[1.1] tracking-tight">Butun biznes bitta tizimda.</p>
            <p className="mt-4 text-sm text-white/65">Işlab çiqariş, sotuv, savdo, ombor, xodimlar va marketing.</p>
          </div>
          <p className="text-xs text-white/45">© {new Date().getFullYear()} birtizim</p>
        </aside>

        <main className="flex items-center justify-center px-4 py-10 sm:px-8">
          <m.div className="w-full max-w-sm" variants={sectionParent} initial="hidden" animate="show">
            <m.div variants={sectionItem}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/birtizim-logo.svg" alt="birtizim" className="lg:hidden w-[180px] h-auto" />
              <h1 className="mt-8 lg:mt-0 text-2xl font-semibold tracking-tight text-slate-900">Tizimga kiriş</h1>
              <p className="mt-1 text-sm text-slate-500">Login va parolingizni kiriting</p>
            </m.div>

            <m.form variants={sectionItem} onSubmit={handleLogin} className="mt-8 space-y-5">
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
                  placeholder="masalan: ali.valiyev"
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
                    {showPassword ? <EyeOff className="w-[18px] h-[18px]" aria-hidden="true" /> : <Eye className="w-[18px] h-[18px]" aria-hidden="true" />}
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
                className="w-full h-11 rounded-lg bg-[#0E3A8A] hover:bg-[#0B2F70] disabled:opacity-50 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 transition-colors focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:ring-offset-2 outline-none"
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
