/** @type {import('next').NextConfig} */
const nextConfig = {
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
  experimental: {
    optimizePackageImports: ['lucide-react'],
    // Router keshi (HOLAT.md N1/N2): menyu bo'limlari fonda oldindan yuklanadi (sidebar.tsx) va 30 daqiqa saqlanadi —
    // bo'limga o'tish serverni kutmaydi. 5 daqiqa (standart) bo'lsa har faol xodim 5 daqiqada ~8 ta server render
    // qilardi — Vercel Hobby'dagi 4 soatlik Active CPU limiti uchun juda qimmat (2026-11-27 o'lchovi).
    // Eski ma'lumot ko'rinib qolmaydi: sahifalar ochilganda 15 s dan eski server ma'lumotini fonda yangilaydi
    // (lib/perf/freshness.ts). dynamic — oldindan yuklanmagan sahifalar uchun, standart 30 s qoladi.
    staleTimes: { dynamic: 30, static: 1800 },
  },
  webpack: (config) => {
    config.cache = false;
    return config;
  },
};

export default nextConfig;
