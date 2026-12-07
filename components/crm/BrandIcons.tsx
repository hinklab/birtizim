import { useId } from 'react'

// Telegram va Instagram'ning rasmiy belgilari (egasi, 2026-11-28: "rasmiylaridan foydalan").
// lucide-react 1.x da brend belgilari yo'q — rasmiy ko'rinishdagi SVG shu yerda: Telegram — ko'k doira ichida oq qog'oz
// samolyot, Instagram — rasmiy gradientli yumaloq kvadrat ichida oq kamera belgisi. Rangi o'zgarmaydi (brend qoidasi).
// Har nusxada gradient id alohida (useId) — bir sahifada bir nechta belgi bo'lsa ranglar aralashmaydi.

type Props = { className?: string; title?: string }

export function TelegramLogo({ className, title }: Props) {
  const id = useId().replace(/:/g, '')
  return (
    <svg viewBox="0 0 24 24" className={className} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <defs>
        <linearGradient id={`tg${id}`} x1="0.5" y1="0" x2="0.5" y2="1">
          <stop offset="0" stopColor="#2AABEE" />
          <stop offset="1" stopColor="#229ED9" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="12" fill={`url(#tg${id})`} />
      <path fill="#fff" d="M5.425 11.871a796.9 796.9 0 0 1 6.994-3.018c3.328-1.388 4.027-1.628 4.477-1.638.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663z" />
    </svg>
  )
}

export function InstagramLogo({ className, title }: Props) {
  const id = useId().replace(/:/g, '')
  return (
    <svg viewBox="0 0 24 24" className={className} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <defs>
        {/* Rasmiy gradient: pastki chapdan sariq → to'q sariq → pushti → binafsha */}
        <radialGradient id={`ig${id}`} cx="0.3" cy="1.07" r="1.3">
          <stop offset="0" stopColor="#FDDB5C" />
          <stop offset="0.1" stopColor="#FDCE5A" />
          <stop offset="0.5" stopColor="#F2406E" />
          <stop offset="0.68" stopColor="#D7248F" />
          <stop offset="1" stopColor="#5B4FE9" />
        </radialGradient>
      </defs>
      <rect width="24" height="24" rx="6.5" fill={`url(#ig${id})`} />
      <rect x="5" y="5" width="14" height="14" rx="4.2" fill="none" stroke="#fff" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="3.35" fill="none" stroke="#fff" strokeWidth="1.8" />
      <circle cx="16.35" cy="7.65" r="1.05" fill="#fff" />
    </svg>
  )
}
