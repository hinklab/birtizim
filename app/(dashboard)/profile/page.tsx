'use client'

import { PhoneInput } from '@/components/ui/phone-input'
import { useState, useEffect, useRef, useId } from 'react'
import {
  Shield,
  Camera,
  Trash2,
  Upload,
  Eye,
  EyeOff,
  CheckCircle2,
  Loader2,
} from 'lucide-react'
import { useRouter } from 'next/navigation'
import { m } from 'motion/react'
import { MotionProvider } from '@/components/motion/MotionProvider'
import { PinSettings } from '@/components/auth/PinSettings'
import { PerformancePanel } from '@/components/perf/PerformancePanel'
import { sectionItem, sectionParent } from '@/lib/motion/variants'
import { BackgroundPicker } from '@/components/profile/BackgroundPicker'
import { PrivacyCard } from '@/components/profile/PrivacyCard'
import { useDashboardUser } from '@/components/layout/dashboard-shell'
import { TelegramCard } from '@/components/crm/ControlReport'

interface ProfileData {
  id: string
  email: string
  fullName: string
  phone: string
  role: string
  avatarUrl: string
  employeeId: string | null
}

const roleNames: Record<string, string> = {
  admin: 'Administrator',
  manager: 'Menejer',
  sales: 'Sotuv menejeri',
  designer: 'Dizayner',
  printer: 'Print xodimi',
  accountant: 'Hisobçi',
}

const field =
  'w-full h-11 px-3.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-100'
const labelCls = 'block text-sm font-medium text-slate-800 mb-1.5'
const blockCls = 'rounded-xl border border-slate-200 bg-white'
const blockHeader = 'px-5 py-3 bg-slate-50/80 border-b border-slate-200 rounded-t-xl'

export default function ProfilePage() {
  const router = useRouter()
  const shellUser = useDashboardUser()
  const fileInputId = useId()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [loading, setLoading] = useState(true)
  const [profile, setProfile] = useState<ProfileData | null>(null)

  // Form states
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [currentAvatarUrl, setCurrentAvatarUrl] = useState('')
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [removeAvatar, setRemoveAvatar] = useState(false)

  // Password states
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  // Feedback states
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)

  useEffect(() => {
    async function loadProfile() {
      try {
        setLoading(true)
        const res = await fetch('/api/user/profile')
        if (!res.ok) throw new Error('Profil ma\'lumotlarini yuklab bölmadi')
        const data: ProfileData = await res.json()
        setProfile(data)
        setFullName(data.fullName || '')
        setPhone(data.phone || '')
        setCurrentAvatarUrl(data.avatarUrl || '')
      } catch (err: any) {
        setError(err.message || 'Xatolik yuz berdi')
      } finally {
        setLoading(false)
      }
    }
    loadProfile()
  }, [])

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl)
      }
    }
  }, [previewUrl])

  const handleFileChange = (file: File | null) => {
    if (!file) return

    if (!file.type.startsWith('image/')) {
      setError('Faqat rasm fayllari (JPG, PNG, WebP) qabul qilinadi')
      return
    }

    if (file.size > 5 * 1024 * 1024) {
      setError('Rasm hajmi 5MB dan oşmasligi kerak')
      return
    }

    setError(null)
    setSelectedFile(file)
    setRemoveAvatar(false)

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl)
    }
    const objectUrl = URL.createObjectURL(file)
    setPreviewUrl(objectUrl)
  }

  const handleRemovePhoto = () => {
    setSelectedFile(null)
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl)
    }
    setPreviewUrl(null)
    setCurrentAvatarUrl('')
    setRemoveAvatar(true)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSuccess(null)

    if (newPassword || confirmPassword) {
      if (newPassword.length < 6) {
        setError('Yangi parol kamida 6 ta belgidan iborat bölişi kerak')
        return
      }
      if (newPassword !== confirmPassword) {
        setError('Parollar bir-biriga mos kelmadi')
        return
      }
    }

    setIsSaving(true)

    try {
      const formData = new FormData()
      formData.append('fullName', fullName)
      formData.append('phone', phone)

      if (selectedFile) {
        formData.append('avatarFile', selectedFile)
      } else if (removeAvatar) {
        formData.append('removeAvatar', 'true')
      }

      if (newPassword) {
        formData.append('newPassword', newPassword)
      }

      const res = await fetch('/api/user/profile', {
        method: 'POST',
        body: formData,
      })

      const data = await res.json()

      if (!res.ok) {
        throw new Error(data.error || 'Profilni saqlaşda xatolik yuz berdi')
      }

      setSuccess('Profil ma\'lumotlari muvaffaqiyatli saqlandi!')
      setCurrentAvatarUrl(data.user.avatarUrl || '')
      setPreviewUrl(null)
      setSelectedFile(null)
      setRemoveAvatar(false)
      setNewPassword('')
      setConfirmPassword('')

      router.refresh()
    } catch (err: any) {
      setError(err.message || 'Xatolik yuz berdi')
    } finally {
      setIsSaving(false)
    }
  }

  const displayAvatar = !removeAvatar ? (previewUrl || currentAvatarUrl) : null
  // Bosh harflar faqat harflardan: "(Panel) Admin" → "PA", qavs yoki raqam olinmaydi
  const initials = ((fullName || profile?.email || 'A').match(/[A-Za-zÀ-ɏЀ-ӿ]+/g) || ['A'])
    .slice(0, 2).map(w => w[0]).join('').toUpperCase()
  const userRole = profile?.role || ''

  if (loading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
          <p className="text-sm text-slate-500">Profil ma&apos;lumotlari yuklanmoqda...</p>
        </div>
      </div>
    )
  }

  return (
    <MotionProvider>
      {/* Ekran kengligi bo'yicha (2026-12-02): juda keng ekranda (1700 px+) 3 ustun — hisob (ism, telefon, parol, Saqlash),
          PIN va ko'rinish, orqa fon; noutbuk/o'rtacha ekranda 2 ustun (orqa fon pastda, butun kenglikda); telefonda bitta */}
      <div className="px-4 sm:px-6 lg:px-8 py-5 max-w-[calc(1800*var(--px))] mx-auto">
        {/* Sarlavha */}
        {/* Telefonda menyu tugmasi (fixed, chapda) rasm ustiga tuşmasin: sarlavha öngga suriladi (2026-12-12) */}
        <header className="flex items-center gap-4 max-lg:pl-[3.75rem]">
          {/* Profil rasmi — sarlavha ikonkasi o'rnida: bosilsa yoki ustiga rasm tashlansa almashadi */}
          <button
            type="button"
            className={`relative group w-16 h-16 max-lg:w-11 max-lg:h-11 max-lg:!p-0 max-lg:!min-h-0 shrink-0 rounded-full overflow-hidden bg-slate-900 cursor-pointer transition-shadow outline-none focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:ring-offset-2 ${
              isDragging ? 'ring-2 ring-blue-500 ring-offset-2' : ''
            }`}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault()
              setIsDragging(true)
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setIsDragging(false)
              if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                handleFileChange(e.dataTransfer.files[0])
              }
            }}
            aria-label="Profil rasmini tanlaş"
            title="Rasm tanlaş uçun bosing yoki rasmni şu yerga tortib taşlang"
          >
            {displayAvatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={displayAvatar} alt="" className="w-full h-full object-cover" />
            ) : (
              <span className="w-full h-full flex items-center justify-center text-xl font-semibold text-white">{initials}</span>
            )}
            <span className="absolute inset-0 bg-slate-900/55 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
              <Camera className="w-5 h-5" aria-hidden="true" />
            </span>
          </button>
          <input
            ref={fileInputRef}
            id={fileInputId}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files[0]) {
                handleFileChange(e.target.files[0])
              }
            }}
          />
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Profil</h1>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-sm">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 transition-colors"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                {displayAvatar ? 'Rasmni almaştiriş' : 'Rasm yuklaş'}
              </button>
              {displayAvatar && (
                <button
                  type="button"
                  onClick={handleRemovePhoto}
                  className="inline-flex items-center gap-1 text-rose-600 hover:text-rose-700 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Öçiriş
                </button>
              )}
              {selectedFile && <span className="text-slate-400">Saqlaşni unutmang</span>}
            </div>
          </div>
        </header>

        <div className="mt-5 grid gap-5 lg:grid-cols-2 min-[1700px]:grid-cols-3 items-start">
        {/* 1-ustun: hisob — ism, telefon, parol; Saqlash tugmasi shu kartaning pastida (faqat shu ma'lumotlarni saqlaydi) */}
        <m.form
          onSubmit={handleSubmit}
          className={blockCls}
          variants={sectionParent}
          initial="hidden"
          animate="show"
        >
          <m.div variants={sectionItem} className={blockHeader}>
            <h2 className="text-base font-semibold text-slate-900">Şaxsiy ma&apos;lumotlar</h2>
          </m.div>
          <m.div variants={sectionItem} className="p-6 space-y-5">
              <div>
                <label htmlFor="profile-name" className={labelCls}>Töliq ism (F.I.Ş.)</label>
                <input
                  id="profile-name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ism Familiya"
                  className={field}
                  required
                />
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="profile-phone" className={labelCls}>
                    Telefon <span className="font-normal text-slate-400">(ixtiyoriy)</span>
                  </label>
                  <PhoneInput
                    id="profile-phone"
                    value={phone}
                    onValueChange={setPhone}
                    className={`${field} tabular-nums`}
                  />
                </div>

                <div>
                  <label htmlFor="profile-email" className={labelCls}>Email</label>
                  <input
                    id="profile-email"
                    type="text"
                    value={profile?.email || ''}
                    disabled
                    aria-describedby="profile-email-hint"
                    className="w-full h-11 px-3.5 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-500 cursor-not-allowed"
                  />
                  <p id="profile-email-hint" className="mt-1.5 text-xs text-slate-500">
                    Tizimga kiriş uçun, özgartirilmaydi
                  </p>
                </div>
              </div>

              <p className="flex items-center gap-1.5 text-sm text-slate-500">
                <Shield className="w-4 h-4 text-slate-400" aria-hidden="true" />
                <span>Rol: <span className="text-slate-900">{roleNames[userRole] || userRole}</span></span>
              </p>
          </m.div>
          <m.div variants={sectionItem} className="px-6 pb-6 pt-5 border-t border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">Parolni özgartiriş <span className="font-normal text-slate-400">(ixtiyoriy — özgartirmasangiz, böş qoldiring)</span></h3>
            <div className="mt-4 grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="profile-new-password" className={labelCls}>Yangi parol</label>
                <div className="relative">
                  <input
                    id="profile-new-password"
                    type={showNewPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Kamida 6 ta belgi"
                    autoComplete="new-password"
                    className={`${field} pr-11`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    aria-label={showNewPassword ? 'Parolni yaşiriş' : 'Parolni körsatiş'}
                    className="absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700"
                  >
                    {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="profile-confirm-password" className={labelCls}>Parolni tasdiqlaş</label>
                <div className="relative">
                  <input
                    id="profile-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Qayta kiriting"
                    autoComplete="new-password"
                    className={`${field} pr-11`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    aria-label={showConfirmPassword ? 'Parolni yaşiriş' : 'Parolni körsatiş'}
                    className="absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700"
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>
          </m.div>
          <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/60 rounded-b-xl flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-3">
            {error && <p role="alert" className="text-sm text-rose-600 sm:mr-auto">{error}</p>}
            {success && !error && (
              <p role="status" className="inline-flex items-center gap-1.5 text-sm text-emerald-600 sm:mr-auto">
                <CheckCircle2 className="w-4 h-4" />
                <span>{success}</span>
              </p>
            )}
            <button
              type="submit"
              disabled={isSaving}
              className="h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-700 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 transition-colors focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:ring-offset-2 outline-none"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saqlanmoqda...</span>
                </>
              ) : (
                <span>Özgarişlarni saqlaş</span>
              )}
            </button>
          </div>
        </m.form>

        {/* 2-ustun: PIN va shu kompyuterdagi ko'rinish rejimi */}
        <div className="space-y-5">
          {/* PIN kod — Sozlamalarga kira olmaydigan xodimlar (bosmaçi, işçi) ham shu yerda yoqadi */}
          <PinSettings />
          <PerformancePanel />
          {/* Maxfiylik siyosati va hisobni o'chirish — Play Market ilova ichidan yo'l talab qiladi (2026-12-15) */}
          <PrivacyCard />
        </div>

        {/* 3-ustun: orqa fon — tanlangan zahoti saqlanadi; Telegram xabarlari */}
        <div className="lg:col-span-2 min-[1700px]:col-span-1 space-y-5">
          <BackgroundPicker initialUrl={shellUser?.backgroundUrl || ''} />
          {/* CRM xabarlari Telegram'ga (Nazorat sahifasidan ko'chdi, 2026-12-12) — CRM'ga kiradigan xodimlarga; o'ng ustunda (egasi, 14.12) */}
          {['admin', 'manager', 'uv', 'cc_supervisor', 'cc_operator'].includes(String(shellUser?.role || '').toLowerCase()) && <TelegramCard />}
        </div>
        </div>
      </div>
    </MotionProvider>
  )
}
