'use client'

// Saytdagi BARCHA telefon maydonlari uchun bitta maydon (2026-11-26):
//  • boshida doim "+998" turadi — u yozuv maydonining bir qismi emas (o'chirib bo'lmaydi, kursor unga kirmaydi);
//  • raqam yozilganda "90 123 45 67" ko'rinishiga o'zi keltiriladi, faqat raqamlar;
//  • istalgan ko'rinishdagi raqam joylansa yoki brauzer takliflaridan tanlansa ("+998 90…", "998901234567",
//    "90 123 45 67") — to'g'ri tushadi;
//  • qiymat: "+998 90 123 45 67", raqam bo'lmasa '' (bo'sh) — tekshiruvlar avvalgidek ishlaydi.
//
// Kursorga dasturiy tegilmaydi (fokus/bosish/strelkalarda) — brauzerning saqlangan raqamlar ro'yxati
// (avtoto'ldirish) yopilib-ochilib qotib qolmaydi.
//
//   <PhoneInput id="x" value={phone} onValueChange={setPhone} className="…" />

import { useRef } from 'react'
import { uzPhoneDigits } from '@/lib/phone'
import { cn } from '@/lib/utils'

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'defaultValue'> & {
  value: string | null | undefined
  onValueChange: (v: string) => void
}

/** 9 ta mahalliy raqam → "90 123 45 67" */
function local(d: string) {
  return [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean).join(' ')
}

export function PhoneInput({ value, onValueChange, className, placeholder, autoComplete, disabled, ...rest }: Props) {
  const digits = /\d/.test(String(value ?? '')) ? uzPhoneDigits(String(value)) : ''
  const shown = local(digits)
  const prevShown = useRef(shown)
  prevShown.current = shown

  function handle(e: React.ChangeEvent<HTMLInputElement>) {
    const el = e.target
    let raw = el.value
    let caret = el.selectionStart ?? raw.length
    // Backspace bo'sh joyni o'chirgan (raqamlar o'zgarmagan) — undan oldingi raqam o'chadi,
    // aks holda formatlagich bo'sh joyni qaytaradi va Backspace "ishlamay" qoladi
    const prev = prevShown.current
    if (raw.length === prev.length - 1 && uzPhoneDigits(raw) === uzPhoneDigits(prev) && caret > 0) {
      let i = caret - 1
      while (i >= 0 && !/\d/.test(raw[i])) i--
      if (i >= 0) { raw = raw.slice(0, i) + raw.slice(i + 1); caret = i }
    }
    const allDigits = raw.replace(/\D/g, '')
    const d = uzPhoneDigits(raw)
    // "+998…"/"998…" joylanganda davlat kodi tashlanadi — kursor hisobidan ham
    const stripped = allDigits.length - d.length >= 3 && allDigits.startsWith('998') ? 3 : 0
    const before = Math.max(0, Math.min(d.length, raw.slice(0, caret).replace(/\D/g, '').length - stripped))
    const next = local(d)
    onValueChange(d ? `+998 ${next}` : '')
    // Kursor — o'sha raqamdan keyin (o'rtadan tahrirlaganda oxiriga sakramaydi)
    requestAnimationFrame(() => {
      if (document.activeElement !== el) return
      let pos = 0
      for (let seen = 0; pos < next.length && seen < before; pos++) if (/\d/.test(next[pos])) seen++
      el.setSelectionRange(pos, pos)
    })
  }

  return (
    <div
      className={cn(
        'phone-field flex items-center gap-1.5 cursor-text',
        // Maydon uslubi tashqi qobiqqa; ko'k fokus ramkasi/halqasi olib tashlanadi (fokus — globals.css .phone-field)
        (className || '').replace(/(^|\s)focus:\S+/g, ''),
        disabled && 'opacity-60 cursor-not-allowed',
      )}
      onMouseDown={(e) => {
        // "+998" ustiga bosilsa ham — maydonga fokus (kursor joyiga tegilmaydi)
        if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.phonePrefix) {
          e.preventDefault()
          ;(e.currentTarget.querySelector('input') as HTMLInputElement | null)?.focus()
        }
      }}
    >
      <span data-phone-prefix="1" className="shrink-0 select-none text-slate-500 tabular-nums" aria-hidden="true">+998</span>
      <input
        {...rest}
        disabled={disabled}
        type="tel"
        inputMode="tel"
        autoComplete={autoComplete ?? 'tel-national'}
        placeholder={placeholder ?? '90 123 45 67'}
        value={shown}
        onChange={handle}
        aria-label={rest['aria-label']}
        className="flex-1 min-w-0 h-full bg-transparent border-0 p-0 outline-none shadow-none ring-0 focus:ring-0 text-inherit placeholder:text-slate-400 tabular-nums"
      />
    </div>
  )
}
