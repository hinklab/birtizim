import { WmsClient } from '@/components/wms/WmsClient'

export const dynamic = 'force-dynamic'

// Ombor (WMS): materiallar, qoldiq, kirim va chiqim (1-bosqich, 2026-12-22). Ruxsat API'da tekshiriladi (lib/wms/server.ts)
export default function WmsPage() {
  return <WmsClient />
}
