import type { MetadataRoute } from 'next'

// App manifesti: telefon va kompyuterda "O'rnatish" hamda Android/iOS/Windows app qobig'i
// (Capacitor, Tauri) shu nom, rang va belgilarni oladi. Belgilar — app/icon.svg dan chizilgan.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'birtizim',
    short_name: 'birtizim',
    description: 'birtizim — biznesni boshqarish tizimi',
    lang: 'uz',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#ffffff',
    theme_color: '#373435',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
