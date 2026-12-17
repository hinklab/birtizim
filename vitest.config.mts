import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

// Avtomatik testlar (Tizim 7, 2026-12-17): faqat sof hisob-kitob funksiyalari — baza va tarmoqqa tegmaydi.
// Ishga tushirish: npm test
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./', import.meta.url)),
      // Next.js'ning "faqat serverda" belgisi testda bo'sh modul
      'server-only': fileURLToPath(new URL('./tests/stubs/empty.ts', import.meta.url)),
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
})
