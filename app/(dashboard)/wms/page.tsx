import { ModuleEmpty } from '@/components/layout/ModuleEmpty'

export default function WmsPage() {
  return (
    <ModuleEmpty
      id="wms"
      planned={[
        'Xomaşyo va tayyor mahsulot qoldig‘i',
        'Yetkazib beruvçilar va ularga buyurtma',
        'Kirim, çiqim va omborlar orasida köçiriş',
        'Inventarizatsiya va hisobdan çiqariş',
      ]}
    />
  )
}
