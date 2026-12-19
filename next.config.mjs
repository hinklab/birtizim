// Baza ulanmagan muhitda (NEXT_PUBLIC_SUPABASE_URL yo'q — masalan yangi Vercel loyihasi) sayt demo rejimda
// yig'iladi: login'siz, bo'sh ma'lumot bilan (lib/dev/demo.ts). Haqiqiy manzil qo'yilgan zahoti demo o'zi o'chadi.
const demoEnv = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? {}
  : {
      DEV_DEMO: '1',
      DEMO_PUBLIC: '1',
      NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'demo',
      SUPABASE_SERVICE_ROLE_KEY: 'demo',
    }

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Sayt versiyasi (commit'ning 7 belgisi) — Diagnostika har o'lçov qaysi versiyada bo'lganini biladi (Tizim 11)
  env: { ...demoEnv, NEXT_PUBLIC_BUILD: (process.env.VERCEL_GIT_COMMIT_SHA || 'lokal').slice(0, 7) },
  // Lokal tekshiruv uchun alohida papkaga build (dev server .next ni ishlatib turganda): NEXT_DIST_DIR=.next-build
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // GitHub Pages demo nusxasi sayt ildizida emas, /birtizim ostida turadi (scripts/pages-demo.sh)
  basePath: process.env.NEXT_BASE_PATH || undefined,
  eslint: {
    ignoreDuringBuilds: true,
  },
  images: {
    unoptimized: true,
  },
  // Himoya sarlavhalari (Tizim 3): sahifani begona sayt ichiga joylab bo'lmaydi, fayl turi taxmin qilinmaydi
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      ],
    }];
  },
  experimental: {
    optimizePackageImports: ['lucide-react'],
    // Router keshi (HOLAT.md N1/N2): menyu bo'limlari fonda oldindan yuklanadi (sidebar.tsx) va 30 daqiqa saqlanadi —
    // bo'limga o'tish serverni kutmaydi. 5 daqiqa (standart) bo'lsa har faol xodim 5 daqiqada ~8 ta server render
    // qilardi — Vercel Hobby'dagi 4 soatlik Active CPU limiti uchun juda qimmat (2026-11-27 o'lchovi).
    // Eski ma'lumot ko'rinib qolmaydi: sahifalar ochilganda 15 s dan eski server ma'lumotini fonda yangilaydi
    // (lib/perf/freshness.ts). dynamic — oldindan yuklanmagan sahifalar uchun, standart 30 s qoladi.
    staleTimes: { dynamic: 30, static: 1800 },
  },
  webpack: (config, { dev }) => {
    // Lokalda (`next dev`) kesh yoqiq — sahifalar qayta ochilganda qaytadan kompilyatsiya qilinmaydi
    if (!dev) config.cache = false;
    return config;
  },
};

export default nextConfig;
