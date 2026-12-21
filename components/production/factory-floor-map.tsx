'use client'

import React, { useState, useEffect } from 'react'
import Image from 'next/image'
import {
  Printer, Scissors, BookOpen, Layers, Video,
  Info, CheckCircle2, Clock, Sparkles,
  Warehouse, Boxes, Eye, EyeOff, Monitor,
  Users, UserCheck, ShieldCheck, HardHat, X,
  Camera, Image as ImageIcon, Utensils, Coffee,
  DoorClosed, Grid, Compass, ChevronRight, Activity
} from 'lucide-react'
import { cn } from '@/lib/utils'

export type StationId =
  | 'riso_1'
  | 'riso_2'
  | 'printer_5350'
  | 'aux_print'
  | 'cutting'
  | 'thermal_binder'
  | 'laminator'
  | 'central_tables'
  | 'finishing_tables'
  | 'ready_staging'
  | 'design_office'
  | 'reception_lounge'
  | 'dining_table'
  | 'storage_racks'
  | 'central_pillar'
  | 'camera_1'
  | 'camera_2'

export interface StationData {
  id: StationId
  name: string
  zone: string
  category: 'print' | 'finishing' | 'assembly' | 'staging' | 'office' | 'service' | 'structure' | 'security'
  color: string
  icon: typeof Printer
  description: string
  specs: { label: string; value: string }[]
  status: 'active' | 'ready' | 'idle'
  operatorRole: string
  dimensions: string
  cctvCameraId?: 'camera_1' | 'camera_2'
}

export const STATIONS: Record<StationId, StationData> = {
  riso_1: {
    id: 'riso_1',
    name: 'Riso Peçat #1',
    zone: 'Içki va muqova peçat',
    category: 'print',
    color: 'amber',
    icon: Printer,
    description: "Kitob va darsliklarning içki sahifalarini yuqori tezlikda monoxrom çop etiş uskunasi (Riso duplikator).",
    specs: [
      { label: 'Uskuna turi', value: 'Risograph Duplicator' },
      { label: 'Tezlik', value: '130 bet/daqiqa' },
      { label: 'Format', value: 'A4, A5, B5 bloklar' },
      { label: 'Joylaşuvi', value: "Şimoliy devor böylab (1-apparat)" },
    ],
    status: 'active',
    operatorRole: 'Printer xodimi',
    dimensions: '1.2m x 1.1m',
    cctvCameraId: 'camera_2',
  },
  riso_2: {
    id: 'riso_2',
    name: 'Riso Peçat #2',
    zone: 'Içki va muqova peçat',
    category: 'print',
    color: 'amber',
    icon: Printer,
    description: "Katta tirajli buyurtmalar uçun ikkinçi tezyurar risograf liniyasi. Uzluksiz rejimda işlaydi.",
    specs: [
      { label: 'Uskuna turi', value: 'Risograph Riso' },
      { label: 'Tezlik', value: '130 bet/daqiqa' },
      { label: 'Format', value: 'A4, A5, B5 içki betlar' },
      { label: 'Joylaşuvi', value: "Şimoliy devor böylab (2-apparat)" },
    ],
    status: 'active',
    operatorRole: 'Printer xodimi',
    dimensions: '1.2m x 1.1m',
    cctvCameraId: 'camera_2',
  },
  printer_5350: {
    id: 'printer_5350',
    name: '5350 Printerlar Stellaji (Klaster)',
    zone: 'Içki va muqova peçat',
    category: 'print',
    color: 'amber',
    icon: Printer,
    description: "Şimoliy devor böylab 3 bölimli 2 qavatli metall stellajga örnatilgan 5350 yuqori tezlikli raqamli printerlar klasteri. Sifatli rangli va oq-qora çop etiş liniyasi.",
    specs: [
      { label: 'Klaster tuzilişi', value: '3 ta ulanma sektsiya (12 metr kenglik)' },
      { label: 'Model', value: '5350 Digital Production System' },
      { label: 'Ruxsat', value: '1200 x 2400 DPI' },
      { label: 'Qoğoz zaxirasi', value: 'Yonida SvetoCopy / Double A qutilari' },
    ],
    status: 'active',
    operatorRole: 'Operator-texnik',
    dimensions: '12.0m x 2.0m',
    cctvCameraId: 'camera_2',
  },
  aux_print: {
    id: 'aux_print',
    name: 'Yordamçi Çop Etiş Apparatlari',
    zone: 'Içki va muqova peçat',
    category: 'print',
    color: 'amber',
    icon: Printer,
    description: "Ğarbiy devor böylab joylaşgan yordamçi va muqova printerlari, qoğoz beriş patnislari.",
    specs: [
      { label: 'Turi', value: 'Kiçik tirajli rangli printerlar' },
      { label: 'Qoğoz ziçligi', value: '80 - 300 g/m²' },
      { label: 'Joylaşuvi', value: "Ğarbiy devor" },
    ],
    status: 'ready',
    operatorRole: 'Printer ustasi',
    dimensions: '3.8m x 9.0m',
    cctvCameraId: 'camera_2',
  },
  cutting: {
    id: 'cutting',
    name: 'Qirqiş (Gilotina)',
    zone: 'Kesiş, tikiş va kleylaş',
    category: 'finishing',
    color: 'indigo',
    icon: Scissors,
    description: "Kitob bloklarini va muqovalarni belgilangan formatga (A4, A5, B5) 1 mm aniqlikda kesuvçi oğir sanoat gilotinasi.",
    specs: [
      { label: 'Uskuna turi', value: 'Elektr-gidravlik oğir gilotina' },
      { label: 'Piçoq eni', value: '680 - 920 mm' },
      { label: 'Xavfsizlik', value: 'Optik infraqizil datçik tösiqli' },
      { label: 'Dastur', value: 'Raqamli avtomatlaştirilgan ölçam' },
    ],
    status: 'active',
    operatorRole: 'Gilotina operatori',
    dimensions: '4.0m x 4.5m',
    cctvCameraId: 'camera_2',
  },
  thermal_binder: {
    id: 'thermal_binder',
    name: 'Termokley (Muqovalaş)',
    zone: 'Kesiş, tikiş va kleylaş',
    category: 'finishing',
    color: 'indigo',
    icon: BookOpen,
    description: "Kitob içki blokini orqa tomonidan frezalab, issiq polimer kley yordamida muqovaga mustahkam yopiştiruvçi maşina.",
    specs: [
      { label: 'Harorat', value: '160 - 180°C hot-melt' },
      { label: 'Unumdorlik', value: '300-450 kitob/soat' },
      { label: 'Blok qalinligi', value: '2 mm dan 50 mm gaça' },
    ],
    status: 'active',
    operatorRole: 'Muqovalaş ustasi',
    dimensions: '4.0m x 2.0m',
    cctvCameraId: 'camera_2',
  },
  laminator: {
    id: 'laminator',
    name: 'Rulonli Laminatsiya',
    zone: 'Kesiş, tikiş va kleylaş',
    category: 'finishing',
    color: 'indigo',
    icon: Sparkles,
    description: "Çop etilgan muqovalarni issiq yoki sovuq mat va glyanets himoya plyonkasi bilan qoplaş uskunasi.",
    specs: [
      { label: 'Turi', value: 'Rulonli termo-laminator' },
      { label: 'Tezlik', value: '5-15 metr/daqiqa' },
      { label: 'Plyonka turi', value: 'Matte, Glossy, Soft-touch' },
    ],
    status: 'active',
    operatorRole: 'Laminatsiya ustasi',
    dimensions: '7.7m x 3.5m',
    cctvCameraId: 'camera_2',
  },
  central_tables: {
    id: 'central_tables',
    name: "Tikiş va Yiğiş Markaziy Stollari",
    zone: 'Kesiş, tikiş va kleylaş',
    category: 'assembly',
    color: 'indigo',
    icon: Boxes,
    description: "Seh markazida joylaşgan 4 bölimli katta montaj stollari. Ustida teşiş va prujina stanoklari (yoğoç bloklar), ostida oraliq saqlaş joylari.",
    specs: [
      { label: 'Stol tuzilişi', value: "4 ta yiğiş va montaj yuzasi" },
      { label: 'Uskunalar', value: 'Metall/plastik prujina apparatlari, teşuvçi yoğoç bloklar' },
      { label: 'Siğim', value: '4-6 nafar usta bir vaqtda' },
    ],
    status: 'active',
    operatorRole: "Montaj va yiğiş ustalari",
    dimensions: '4.0m x 8.0m',
    cctvCameraId: 'camera_2',
  },
  finishing_tables: {
    id: 'finishing_tables',
    name: 'Janubiy Işlov Beriş Stollari',
    zone: 'Kesiş, tikiş va kleylaş',
    category: 'assembly',
    color: 'indigo',
    icon: Boxes,
    description: "Janubiy devor böylab davom etgan qöşimça işlov beriş, buklaş, burçak kesiş va tekşiriş stollari liniyasi.",
    specs: [
      { label: 'Tuzilişi', value: '5 ta ketma-ket iş stoli (16 metr uzunlik)' },
      { label: 'Vazifasi', value: 'Falsifikatsiya, burçak dumaloqlaş, komplektatsiya' },
    ],
    status: 'ready',
    operatorRole: 'Işlov beriş xodimlari',
    dimensions: '16.0m x 2.0m',
    cctvCameraId: 'camera_2',
  },
  ready_staging: {
    id: 'ready_staging',
    name: 'Tayyor Buyurtmalar va Qadoqlaş',
    zone: 'Tayyor buyurtmalar',
    category: 'staging',
    color: 'emerald',
    icon: Warehouse,
    description: "L-şaklidagi tayyor mahsulotlar yiğiladigan, sifat nazorati (OTK) ötkaziladigan va streyç-plyonka/karton qutilarga qadoqlanadigan hudud.",
    specs: [
      { label: 'Geometriyasi', value: 'L-şaklidagi 5 ta stol majmuasi' },
      { label: 'Vazifalari', value: 'Sifat tekşiruvi, ştrix-kod yopiştiriş, termousadka, qadoqlaş' },
      { label: 'Çiqiş yöli', value: 'Ofis orqali taşqi eşikka qulay koridor' },
    ],
    status: 'active',
    operatorRole: 'Qadoqlovçi / OTK nazoratçi',
    dimensions: '10.0m x 12.0m (L-zonasi)',
    cctvCameraId: 'camera_2',
  },
  design_office: {
    id: 'design_office',
    name: 'Dizayn va Menejerlar Bölimi',
    zone: 'Dizayn va menejerlar',
    category: 'office',
    color: 'purple',
    icon: Monitor,
    description: "Şarqiy xonada joylaşgan 5 ta iş stoli: grafik dizaynerlar, prepress mutaxassislari va sotuv menejerlarining töliq kompyuterlaştirilgan iş örni.",
    specs: [
      { label: 'Iş örinlari', value: '5 ta kompyuter stoli (iMac, dual monitor)' },
      { label: 'Dasturlar', value: 'CorelDRAW, Adobe InDesign, Illustrator, Photoshop' },
      { label: 'Aloqa', value: 'Buyurtmalar qabuli va mijozlar bilan muloqot' },
    ],
    status: 'active',
    operatorRole: 'Grafik dizaynerlar & Menejerlar',
    dimensions: '12.0m x 10.0m',
    cctvCameraId: 'camera_1',
  },
  reception_lounge: {
    id: 'reception_lounge',
    name: 'Mijoz Bilan Suhbatlaşuv Zonasi',
    zone: 'Mijoz bilan suhbatlaşuv',
    category: 'service',
    color: 'slate',
    icon: Coffee,
    description: "Ofisning şimoliy qismidagi mehmonlar kutiş va suhbatlaşuv maydoni: qulay yumşoq divan, şişa kofe stoli va 2 ta kreslo.",
    specs: [
      { label: 'Jihozlar', value: 'Divan, 2 ta yumşoq kreslo, markaziy kofe stoli' },
      { label: 'Vazifasi', value: 'Mijozlar bilan namunalar köriş va şartnomalar tuziş' },
    ],
    status: 'ready',
    operatorRole: 'Kutib oluvçi menejer',
    dimensions: '6.0m x 3.5m',
    cctvCameraId: 'camera_1',
  },
  dining_table: {
    id: 'dining_table',
    name: 'Xodimlar Ovqatlaniş Stoli',
    zone: 'Dam oliş va xizmat',
    category: 'service',
    color: 'slate',
    icon: Utensils,
    description: "Markaziy ustun yonidagi 4 bölimli keng ovqatlaniş va dam oliş stoli. Seh xodimlarining tuşlik va tanaffus hududi.",
    specs: [
      { label: 'Siğim', value: '8-10 nafar xodim' },
      { label: 'Joylaşuvi', value: 'Markaziy ustunning şarqiy tomonida' },
    ],
    status: 'ready',
    operatorRole: 'Barça xodimlar',
    dimensions: '4.0m x 7.2m',
    cctvCameraId: 'camera_2',
  },
  storage_racks: {
    id: 'storage_racks',
    name: 'Oraliq Metall Stellajlar va Şkaflar',
    zone: 'Ombor va saqlaş',
    category: 'structure',
    color: 'slate',
    icon: Warehouse,
    description: "Seh markazidagi ustun atrofini 4 tomondan örab turuvçi oraliq tokçalar hamda seh bilan ofis oraliğidagi devor şkaflari.",
    specs: [
      { label: 'Tarkibi', value: 'Ustun atrofida 4 ta javon + devor böylab 5 ta şkaf' },
      { label: 'Vazifasi', value: 'Yarim tayyor kitob bloklari, muqovalar va sarf materiallari' },
    ],
    status: 'ready',
    operatorRole: 'Omborçi',
    dimensions: 'Köp nuqtali',
    cctvCameraId: 'camera_2',
  },
  central_pillar: {
    id: 'central_pillar',
    name: 'Markaziy Beton Ustun',
    zone: 'Konstruktsiya',
    category: 'structure',
    color: 'slate',
    icon: ShieldCheck,
    description: "Bino şiftini uşlab turuvçi asosiy temir-beton konstruktiv ustun (ölçami: 2.78m x 2.78m).",
    specs: [
      { label: 'Material', value: 'Temir-beton monolit' },
      { label: 'Ölçami', value: '2775mm x 2775mm' },
    ],
    status: 'ready',
    operatorRole: 'Konstruktsiya',
    dimensions: '2.8m x 2.8m',
  },
  camera_1: {
    id: 'camera_1',
    name: 'Kamera 01 (Ofis va Dizaynerlar)',
    zone: 'Xavfsizlik va monitoring',
    category: 'security',
    color: 'amber',
    icon: Video,
    description: "Dizaynerlar va menejerlar xonasining şimoli-şarqiy burçagiga örnatilgan yuqori aniqlikdagi xavfsizlik kamerasi.",
    specs: [
      { label: 'Model', value: 'Hikvision 4K UltraHD IP Camera' },
      { label: 'Köriş burçagi', value: 'Ofis, kofe zonasi va kiriş eşigi (110° FOV)' },
      { label: 'Holati', value: 'Jonli oqim uzatilmoqda (Online 24/7)' },
    ],
    status: 'active',
    operatorRole: 'Xavfsizlik xizmati',
    dimensions: 'Burçak örnatma',
    cctvCameraId: 'camera_1',
  },
  camera_2: {
    id: 'camera_2',
    name: 'Kamera 02 (Işlab çiqariş va Stanoklar)',
    zone: 'Xavfsizlik va monitoring',
    category: 'security',
    color: 'emerald',
    icon: Video,
    description: "Işlab çiqariş sehining janubi-ğarbiy burçagiga örnatilgan kamera. Barça printerlar, gilotina, laminator va markaziy stollarni töliq nazorat qiladi.",
    specs: [
      { label: 'Model', value: 'Hikvision 4K UltraHD IP Camera' },
      { label: 'Köriş burçagi', value: 'Butun işlab çiqariş sehi (125° keng burçak)' },
      { label: 'Holati', value: 'Jonli oqim uzatilmoqda (Online 24/7)' },
    ],
    status: 'active',
    operatorRole: 'Xavfsizlik xizmati',
    dimensions: 'Burçak örnatma',
    cctvCameraId: 'camera_2',
  },
}

export function FactoryFloorMap() {
  const [selectedStationId, setSelectedStationId] = useState<StationId | null>('printer_5350')
  const [hoveredStationId, setHoveredStationId] = useState<StationId | null>(null)
  const [showCameras, setShowCameras] = useState<boolean>(true)
  const [showGrid, setShowGrid] = useState<boolean>(true)
  const [showRacks, setShowRacks] = useState<boolean>(true)

  // CCTV Modal
  const [cctvModal, setCctvModal] = useState<{ open: boolean; cameraId: 'camera_1' | 'camera_2' | 'sketch' | null }>({
    open: false,
    cameraId: null,
  })

  const selectedStation = selectedStationId ? STATIONS[selectedStationId] : null

  const handleStationClick = (id: StationId) => {
    setSelectedStationId(prev => (prev === id ? null : id))
  }

  const openCctv = (id: 'camera_1' | 'camera_2' | 'sketch') => {
    setCctvModal({ open: true, cameraId: id })
  }

  return (
    <div className="flex flex-col xl:flex-row gap-5 items-start">
      {/* ============================================================== */}
      {/* 2D VECTOR BLUEPRINT MAP CONTAINER                             */}
      {/* ============================================================== */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden flex flex-col flex-1 w-full xl:h-[calc(100vh-140px)] xl:max-h-[calc(100vh-140px)] min-h-[calc(460*var(--px))]">
        {/* Top Control Bar */}
        <div className="shrink-0 p-3 px-4 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between gap-3">
          {/* Title */}
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Mapping
            </h2>
          </div>

          {/* Quick Actions & Toggles */}
          <div className="flex items-center gap-2">
            {/* Layer Toggles */}
            <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 text-xs">
              <button
                onClick={() => setShowCameras(!showCameras)}
                className={cn(
                  "px-2.5 py-1 rounded-lg font-medium transition-colors flex items-center gap-1.5",
                  showCameras
                    ? "bg-amber-100 text-amber-800"
                    : "text-slate-500 hover:bg-slate-100"
                )}
                title="Kameralar va FOV konuslari"
              >
                <Video className="w-3.5 h-3.5" />
                <span>Kameralar</span>
              </button>
              <button
                onClick={() => setShowGrid(!showGrid)}
                className={cn(
                  "px-2.5 py-1 rounded-lg font-medium transition-colors flex items-center gap-1.5",
                  showGrid
                    ? "bg-blue-100 text-blue-800"
                    : "text-slate-500 hover:bg-slate-100"
                )}
                title="Metrli arxitektura töri"
              >
                <Grid className="w-3.5 h-3.5" />
                <span>Tör</span>
              </button>
            </div>
          </div>
        </div>

        {/* SVG Viewport */}
        <div className="relative w-full overflow-hidden bg-white p-2 sm:p-3 flex items-center justify-center flex-1 min-h-0">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="-3500 -2500 53000 35100"
            preserveAspectRatio="xMidYMid meet"
            className="w-full h-full max-h-full max-w-full block select-none"
            style={{
              shapeRendering: 'geometricPrecision',
              textRendering: 'geometricPrecision',
            }}
          >
              {/* Definitions and Patterns */}
              <defs>
                <style>{`
                  .cad-label {
                    paint-order: stroke fill;
                    stroke: #ffffff;
                    stroke-width: 200px;
                    stroke-linejoin: round;
                    stroke-linecap: round;
                  }
                  .cad-label-table {
                    paint-order: stroke fill;
                    stroke: #ffffff;
                    stroke-width: 200px;
                    stroke-linejoin: round;
                    stroke-linecap: round;
                  }
                  .cad-label-pillar {
                    paint-order: stroke fill;
                    stroke: #cbd5e1;
                    stroke-width: 200px;
                    stroke-linejoin: round;
                    stroke-linecap: round;
                  }
                `}</style>

                {/* Architectural Grid Pattern (Original dual-level: 1m minor grid + 5m major grid) */}
                <pattern id="smallGrid" x="0" y="0" width="1000" height="1000" patternUnits="userSpaceOnUse">
                  <path d="M 1000 0 L 0 0 0 1000" fill="none" stroke="currentColor" strokeWidth="35" className="text-slate-300/70" />
                </pattern>
                <pattern id="grid" x="0" y="0" width="5000" height="5000" patternUnits="userSpaceOnUse">
                  <rect width="5000" height="5000" fill="url(#smallGrid)" />
                  <path d="M 5000 0 L 0 0 0 5000" fill="none" stroke="currentColor" strokeWidth="70" className="text-slate-400" />
                </pattern>

                {/* Pillar hazard diagonal hatch */}
                <pattern id="pillarHatch" width="400" height="400" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
                  <line x1="0" y1="0" x2="0" y2="400" stroke="currentColor" strokeWidth="120" className="text-slate-400" />
                </pattern>

                {/* Storage rack shelf slats */}
                <pattern id="rackPattern" width="400" height="200" patternUnits="userSpaceOnUse">
                  <line x1="0" y1="100" x2="400" y2="100" stroke="currentColor" strokeWidth="40" className="text-slate-400" />
                </pattern>

                {/* Camera 1 Cone Gradient */}
                <linearGradient id="cam1Grad" x1="41311" y1="400" x2="36000" y2="29000" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.35" />
                  <stop offset="40%" stopColor="#f59e0b" stopOpacity="0.15" />
                  <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.02" />
                </linearGradient>

                {/* Camera 2 Cone Gradient */}
                <linearGradient id="cam2Grad" x1="400" y1="29700" x2="25000" y2="2000" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.32" />
                  <stop offset="45%" stopColor="#10b981" stopOpacity="0.14" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0.02" />
                </linearGradient>

                {/* Clip paths from Corel for camera cones */}
                <clipPath id="officeClip">
                  <path d="M41311.56 399.93l4280.65 28877.79 0 417.21 -9419.9 0 0 -16006.41 -5206.09 0 0 -13288.58 10345.34 0z" />
                </clipPath>
                <clipPath id="prodClip">
                  <path d="M399.93 399.93l30066.37 0 0 9735.61 -12357.01 7652.27 2774.75 0 0 2774.75 11901.65 -6374.13 2886.71 0 0 15506.5 -35272.46 0 0 -29294.99z" />
                </clipPath>
              </defs>

              {/* Unified Canvas & Floor Background (Single seamless surface) */}
              <rect x="-10000" y="-10000" width="75000" height="60000" className="fill-white" />
              {/* Office Zone Tint */}
              <path
                d="M30966 400 L43600 400 L43600 13300 L45600 13300 L45600 29700 L30966 29700 Z"
                className="fill-purple-50/40"
              />

              {/* Architectural Grid (Spans the drafting canvas & building floor) */}
              {showGrid && (
                <rect x="-10000" y="-10000" width="75000" height="60000" fill="url(#grid)" pointerEvents="none" />
              )}

              {/* ============================================================== */}
              {/* CAMERA ILLUMINATION CONES (FOV)                                */}
              {/* ============================================================== */}
              {showCameras && (
                <g id="CameraCones" className="transition-opacity duration-300">
                  {/* Camera 1 Cone (Office) */}
                  <g clipPath="url(#officeClip)">
                    <polygon
                      points="30966,400 45592,400 45592,29694 30966,29694"
                      fill="url(#cam1Grad)"
                      className="transition-opacity"
                    />
                  </g>
                  {/* Camera 2 Cone (Production) */}
                  <g clipPath="url(#prodClip)">
                    <polygon
                      points="400,400 30566,400 30566,29694 400,29694"
                      fill="url(#cam2Grad)"
                      className="transition-opacity"
                    />
                  </g>
                </g>
              )}

              {/* ============================================================== */}
              {/* DEVORLAR (WALLS)                                              */}
              {/* ============================================================== */}
              <path
                id="Devorlar"
                d="M44004.61 0l0 13293.69 1987.53 0 0 16801.17 -45992.14 0 0 -30094.86 44004.61 0zm-13038.39 399.93l0 13288.58 5206.09 0 0 16006.41 9419.9 0 0 -16001.31 -1987.53 0 0 -13293.69 -12638.46 0zm4706.18 29294.99l0 -15506.5 -5206.09 0 0 -13788.49 -30066.37 0 0 29294.99 35272.46 0z"
                className="fill-slate-800 stroke-slate-900 stroke-[60]"
              />

              {/* ============================================================== */}
              {/* ESHIKLAR (DOORS)                                              */}
              {/* ============================================================== */}
              <g id="Eshiklar">
                {/* Eshik-2 (Seh va Ofis oraliq eshigi) */}
                <g className="cursor-pointer">
                  <polygon
                    id="Eshik-2"
                    points="32078.13,13686.61 35136.1,13686.61 35136.1,14186.53 32078.13,14186.53"
                    className="fill-amber-400/80 stroke-amber-600 stroke-[40]"
                  />
                </g>

                {/* Eshik-1 (Ofis asosiy tashqi eshigi) */}
                <g className="cursor-pointer">
                  <polygon
                    id="Eshik-1"
                    points="43603.93,4590.72 43603.93,1532.75 44003.86,1532.75 44003.86,4590.72"
                    className="fill-blue-400/80 stroke-blue-600 stroke-[40]"
                  />
                </g>
              </g>

              {/* ============================================================== */}
              {/* USTUNLAR (STRUCTURAL PILLARS)                                 */}
              {/* ============================================================== */}
              <g id="Ustunlar">
                {/* Markaziy beton ustun (Production) */}
                <g
                  onClick={() => handleStationClick('central_pillar')}
                  className="cursor-pointer group"
                >
                  <rect
                    x="18109.3"
                    y="17787.81"
                    width="2774.75"
                    height="2774.75"
                    className="fill-slate-300 stroke-slate-600 stroke-[60]"
                  />
                  <rect
                    x="18109.3"
                    y="17787.81"
                    width="2774.75"
                    height="2774.75"
                    fill="url(#pillarHatch)"
                    opacity="0.45"
                  />
                  <text
                    x="19496"
                    y="19280"
                    textAnchor="middle"
                    className="cad-label-pillar fill-slate-800 font-bold text-[length:calc(550*var(--px))] pointer-events-none select-none"
                  >
                    USTUN
                  </text>
                </g>

                {/* Ofis ustuni */}
                <g className="cursor-default">
                  <rect
                    x="35904.78"
                    y="17787.81"
                    width="2774.75"
                    height="2774.75"
                    rx="99.98"
                    ry="99.98"
                    className="fill-slate-300 stroke-slate-500 stroke-[50]"
                  />
                  <rect
                    x="35904.78"
                    y="17787.81"
                    width="2774.75"
                    height="2774.75"
                    fill="url(#pillarHatch)"
                    opacity="0.35"
                  />
                </g>
              </g>

              {/* ============================================================== */}
              {/* JAVONLAR (STORAGE RACKS & CABINETS)                            */}
              {/* ============================================================== */}
              {showRacks && (
                <g
                  id="Javonlar"
                  onClick={() => handleStationClick('storage_racks')}
                  onMouseEnter={() => setHoveredStationId('storage_racks')}
                  onMouseLeave={() => setHoveredStationId(null)}
                  className="cursor-pointer group transition-all"
                >
                  {/* Central pillar shelves (4 surrounding units) */}
                  <rect x="17078.55" y="16783.68" width="718.22" height="3778.88" className="fill-slate-200 stroke-slate-400 stroke-[30]" />
                  <rect transform="matrix(-3.12709E-14 0.390302 -1 -8.01198E-14 21888.2 16783.7)" width="1840.16" height="3778.88" className="fill-slate-200 stroke-slate-400 stroke-[30]" />
                  <rect x="21169.96" y="17787.82" width="718.22" height="3778.88" className="fill-slate-200 stroke-slate-400 stroke-[30]" />
                  <rect transform="matrix(-3.12709E-14 0.390302 -1 -8.01198E-14 20857.4 20848.5)" width="1840.16" height="3778.88" className="fill-slate-200 stroke-slate-400 stroke-[30]" />

                  {/* Partition wall storage cabinets */}
                  <rect x="29650.21" y="9514.81" width="718.22" height="3778.88" className="fill-slate-200 stroke-slate-400 stroke-[30]" />
                  <rect x="29650.21" y="5535.95" width="718.22" height="3778.88" className="fill-slate-200 stroke-slate-400 stroke-[30]" />
                  <rect x="31066.2" y="499.91" width="718.22" height="3778.88" className="fill-slate-200 stroke-slate-400 stroke-[30]" />
                  <rect x="31066.2" y="4478.76" width="718.22" height="3778.88" className="fill-slate-200 stroke-slate-400 stroke-[30]" />
                  <rect x="31066.2" y="8457.61" width="718.22" height="3778.88" className="fill-slate-200 stroke-slate-400 stroke-[30]" />
                </g>
              )}

              {/* ============================================================== */}
              {/* OVQATLANISH STOLI (DINING AREA)                                */}
              {/* ============================================================== */}
              <g
                id="Ovqatlanish_x0020_stoli"
                onClick={() => handleStationClick('dining_table')}
                onMouseEnter={() => setHoveredStationId('dining_table')}
                onMouseLeave={() => setHoveredStationId(null)}
                className="cursor-pointer group"
              >
                <rect x="22904.57" y="21487.18" width="3999.32" height="1799.69" rx="100" className="fill-amber-50 stroke-amber-300 stroke-[40] transition-colors group-hover:fill-amber-100" />
                <rect x="22904.57" y="19687.49" width="3999.32" height="1799.69" rx="100" className="fill-amber-50 stroke-amber-300 stroke-[40] transition-colors group-hover:fill-amber-100" />
                <rect x="22904.57" y="17887.8" width="3999.32" height="1799.69" rx="100" className="fill-amber-50 stroke-amber-300 stroke-[40] transition-colors group-hover:fill-amber-100" />
                <rect x="22904.57" y="16088.1" width="3999.32" height="1799.69" rx="100" className="fill-amber-50 stroke-amber-300 stroke-[40] transition-colors group-hover:fill-amber-100" />
                <text x="24904" y="19000" textAnchor="middle" className="cad-label-table fill-amber-800 font-semibold text-[length:calc(420*var(--px))] pointer-events-none">
                  Ovqatlaniş Stoli
                </text>
              </g>

              {/* ============================================================== */}
              {/* MIJOZ BILAN SUHBAT (RECEPTION & LOUNGE)                        */}
              {/* ============================================================== */}
              <g
                id="Mijoz_x0020_bilan_x0020_suhbat"
                onClick={() => handleStationClick('reception_lounge')}
                onMouseEnter={() => setHoveredStationId('reception_lounge')}
                onMouseLeave={() => setHoveredStationId(null)}
                className="cursor-pointer group"
              >
                {/* Coffee Table */}
                <rect x="35550" y="2078.28" width="3530.92" height="1765.46" rx="1765.47" ry="429.85" className="fill-white stroke-slate-300 stroke-[40] drop-shadow-sm group-hover:stroke-blue-500" />
                {/* Sofa */}
                <rect x="35315.8" y="658.62" width="3999.32" height="1079.74" rx="1999.67" ry="262.89" className="fill-slate-200 stroke-slate-400 stroke-[35]" />
                {/* Armchair Left */}
                <rect transform="matrix(0.386906 -0.654644 0.259892 0.153601 33786.1 2679.66)" width="1840.16" height="3778.88" rx="920.08" ry="920.08" className="fill-slate-200 stroke-slate-400 stroke-[35]" />
                {/* Armchair Right */}
                <rect transform="matrix(-0.386906 -0.654644 -0.259892 0.153601 40916.7 2679.66)" width="1840.16" height="3778.88" rx="920.08" ry="920.08" className="fill-slate-200 stroke-slate-400 stroke-[35]" />
                <text x="37315" y="3000" textAnchor="middle" className="cad-label-table fill-slate-700 font-medium text-[length:calc(380*var(--px))] pointer-events-none">
                  Mijoz bilan suhbat
                </text>
              </g>

              {/* ============================================================== */}
              {/* ICHKI VA MUQOVA PECHAT (PRINTING ZONE)                         */}
              {/* ============================================================== */}
              <g id="Ichki_x0020_va_x0020_muqova">
                {/* Riso 1 */}
                <g
                  onClick={() => handleStationClick('riso_1')}
                  onMouseEnter={() => setHoveredStationId('riso_1')}
                  onMouseLeave={() => setHoveredStationId(null)}
                  className="cursor-pointer group"
                >
                  <rect
                    transform="matrix(6.84783E-14 -1.08668 0.529166 5.89014E-15 3762.84 2909.21)"
                    width="1840.16"
                    height="3778.88"
                    rx="80"
                    className={cn(
                      "fill-white stroke-[50] transition-all",
                      selectedStationId === 'riso_1'
                        ? "stroke-amber-500 fill-amber-50"
                        : "stroke-slate-300 group-hover:stroke-amber-400"
                    )}
                  />
                  <circle cx="2800" cy="1900" r="140" className="fill-emerald-500 animate-pulse" />
                  <text x="2800" y="2400" textAnchor="middle" className="cad-label-table fill-slate-800 font-bold text-[length:calc(380*var(--px))] pointer-events-none">
                    Riso #1
                  </text>
                </g>

                {/* Riso 2 */}
                <g
                  onClick={() => handleStationClick('riso_2')}
                  onMouseEnter={() => setHoveredStationId('riso_2')}
                  onMouseLeave={() => setHoveredStationId(null)}
                  className="cursor-pointer group"
                >
                  <rect
                    transform="matrix(6.84783E-14 -1.08668 0.529166 5.89014E-15 7177.91 2909.21)"
                    width="1840.16"
                    height="3778.88"
                    rx="80"
                    className={cn(
                      "fill-white stroke-[50] transition-all",
                      selectedStationId === 'riso_2'
                        ? "stroke-amber-500 fill-amber-50"
                        : "stroke-slate-300 group-hover:stroke-amber-400"
                    )}
                  />
                  <circle cx="6200" cy="1900" r="140" className="fill-emerald-500 animate-pulse" />
                  <text x="6200" y="2400" textAnchor="middle" className="cad-label-table fill-slate-800 font-bold text-[length:calc(380*var(--px))] pointer-events-none">
                    Riso #2
                  </text>
                </g>

                {/* 5350 Printerlar Stellaji (3 ta sektsiya) */}
                <g
                  onClick={() => handleStationClick('printer_5350')}
                  onMouseEnter={() => setHoveredStationId('printer_5350')}
                  onMouseLeave={() => setHoveredStationId(null)}
                  className="cursor-pointer group"
                >
                  <rect
                    x="10828.74"
                    y="909.56"
                    width="3999.32"
                    height="1999.66"
                    rx="80"
                    className={cn(
                      "fill-white stroke-[50] transition-all",
                      selectedStationId === 'printer_5350'
                        ? "stroke-amber-500 fill-amber-50"
                        : "stroke-slate-300 group-hover:stroke-amber-400"
                    )}
                  />
                  <rect
                    x="14828.05"
                    y="909.56"
                    width="3999.32"
                    height="1999.66"
                    rx="80"
                    className={cn(
                      "fill-white stroke-[50] transition-all",
                      selectedStationId === 'printer_5350'
                        ? "stroke-amber-500 fill-amber-50"
                        : "stroke-slate-300 group-hover:stroke-amber-400"
                    )}
                  />
                  <rect
                    x="18827.37"
                    y="909.56"
                    width="3999.32"
                    height="1999.66"
                    rx="80"
                    className={cn(
                      "fill-white stroke-[50] transition-all",
                      selectedStationId === 'printer_5350'
                        ? "stroke-amber-500 fill-amber-50"
                        : "stroke-slate-300 group-hover:stroke-amber-400"
                    )}
                  />
                  <circle cx="11400" cy="1400" r="140" className="fill-emerald-500 animate-pulse" />
                  <circle cx="15400" cy="1400" r="140" className="fill-emerald-500 animate-pulse" />
                  <circle cx="19400" cy="1400" r="140" className="fill-emerald-500 animate-pulse" />
                  <text x="16800" y="2100" textAnchor="middle" className="cad-label-table fill-amber-900 font-bold text-[length:calc(550*var(--px))] pointer-events-none">
                    5350 PRINTERLAR STELLAJI (KLASTER)
                  </text>
                </g>

                {/* Yordamchi chop etish / G'arbiy devor apparatlari */}
                <g
                  onClick={() => handleStationClick('aux_print')}
                  onMouseEnter={() => setHoveredStationId('aux_print')}
                  onMouseLeave={() => setHoveredStationId(null)}
                  className="cursor-pointer group"
                >
                  <rect transform="matrix(6.16305E-14 -2.17336 0.47625 1.17803E-14 499.917 13929)" width="1840.16" height="3778.88" rx="60" className="fill-white stroke-slate-300 stroke-[40] group-hover:stroke-amber-400" />
                  <rect transform="matrix(6.16305E-14 -2.17336 0.47625 1.17803E-14 499.917 17928.3)" width="1840.16" height="3778.88" rx="60" className="fill-white stroke-slate-300 stroke-[40] group-hover:stroke-amber-400" />
                  <rect transform="matrix(6.16305E-14 -2.17336 0.47625 1.17803E-14 2299.61 13929)" width="1840.16" height="3778.88" rx="60" className="fill-white stroke-slate-300 stroke-[40] group-hover:stroke-amber-400" />
                  <rect transform="matrix(6.16305E-14 -2.17336 0.47625 1.17803E-14 2299.61 17928.3)" width="1840.16" height="3778.88" rx="60" className="fill-white stroke-slate-300 stroke-[40] group-hover:stroke-amber-400" />
                  <rect transform="matrix(6.84783E-14 -2.17336 0.529166 1.17803E-14 499.917 8979.8)" width="1840.16" height="3778.88" rx="60" className="fill-white stroke-slate-300 stroke-[40] group-hover:stroke-amber-400" />
                  <text x="1800" y="11500" textAnchor="middle" transform="rotate(-90 1800 11500)" className="cad-label-table fill-slate-600 font-semibold text-[length:calc(400*var(--px))] pointer-events-none">
                    Yordamçi Peçat
                  </text>
                </g>
              </g>

              {/* ============================================================== */}
              {/* KESISH, TIKISH VA KLEYLASH (FINISHING & ASSEMBLY)              */}
              {/* ============================================================== */}
              <g id="Kesish_x002c__x0020_tikish_x0020_va_x0020_kleylash">
                {/* Qirqish (Gilotina) */}
                <g
                  onClick={() => handleStationClick('cutting')}
                  onMouseEnter={() => setHoveredStationId('cutting')}
                  onMouseLeave={() => setHoveredStationId(null)}
                  className="cursor-pointer group"
                >
                  <rect
                    x="499.92"
                    y="18770.22"
                    width="3999.32"
                    height="4468.3"
                    rx="90"
                    className={cn(
                      "fill-white stroke-[50] transition-all",
                      selectedStationId === 'cutting'
                        ? "stroke-indigo-500 fill-indigo-50"
                        : "stroke-slate-300 group-hover:stroke-indigo-400"
                    )}
                  />
                  {/* Cutting blade accent line */}
                  <line x1="1000" y1="21000" x2="4000" y2="21000" stroke="#6366f1" strokeWidth="60" strokeDasharray="150,100" />
                  <circle cx="1000" cy="19500" r="140" className="fill-emerald-500 animate-pulse" />
                  <text x="2500" y="20200" textAnchor="middle" className="cad-label-table fill-indigo-900 font-bold text-[length:calc(480*var(--px))] pointer-events-none">
                    QIRQIŞ
                  </text>
                  <text x="2500" y="22200" textAnchor="middle" className="cad-label-table fill-slate-500 font-medium text-[length:calc(340*var(--px))] pointer-events-none">
                    (Gilotina)
                  </text>
                </g>

                {/* Termokley */}
                <g
                  onClick={() => handleStationClick('thermal_binder')}
                  onMouseEnter={() => setHoveredStationId('thermal_binder')}
                  onMouseLeave={() => setHoveredStationId(null)}
                  className="cursor-pointer group"
                >
                  <rect
                    x="499.92"
                    y="23924.56"
                    width="3999.32"
                    height="1999.66"
                    rx="80"
                    className={cn(
                      "fill-white stroke-[50] transition-all",
                      selectedStationId === 'thermal_binder'
                        ? "stroke-indigo-500 fill-indigo-50"
                        : "stroke-slate-300 group-hover:stroke-indigo-400"
                    )}
                  />
                  <circle cx="1000" cy="24500" r="120" className="fill-emerald-500 animate-pulse" />
                  <text x="2500" y="25100" textAnchor="middle" className="cad-label-table fill-indigo-900 font-bold text-[length:calc(420*var(--px))] pointer-events-none">
                    KLEY (TERMOKLEY)
                  </text>
                </g>

                {/* Laminatsiya */}
                <g
                  onClick={() => handleStationClick('laminator')}
                  onMouseEnter={() => setHoveredStationId('laminator')}
                  onMouseLeave={() => setHoveredStationId(null)}
                  className="cursor-pointer group"
                >
                  <rect
                    x="499.93"
                    y="26138.86"
                    width="7671.36"
                    height="3447.78"
                    rx="90"
                    className={cn(
                      "fill-white stroke-[50] transition-all",
                      selectedStationId === 'laminator'
                        ? "stroke-indigo-500 fill-indigo-50"
                        : "stroke-slate-300 group-hover:stroke-indigo-400"
                    )}
                  />
                  {/* Roll indication lines */}
                  <line x1="1200" y1="27800" x2="7500" y2="27800" stroke="#818cf8" strokeWidth="50" />
                  <circle cx="1200" cy="26800" r="140" className="fill-emerald-500 animate-pulse" />
                  <text x="4300" y="28200" textAnchor="middle" className="cad-label-table fill-indigo-900 font-bold text-[length:calc(500*var(--px))] pointer-events-none">
                    LAMINATSIYA (RULON)
                  </text>
                </g>

                {/* Markaziy Yig'ish / Tikish Stollari Klasteri */}
                <g
                  onClick={() => handleStationClick('central_tables')}
                  onMouseEnter={() => setHoveredStationId('central_tables')}
                  onMouseLeave={() => setHoveredStationId(null)}
                  className="cursor-pointer group"
                >
                  {/* Main 4 central sections */}
                  <rect x="11258.88" y="14017.99" width="3999.32" height="1999.66" rx="60" className="fill-white stroke-slate-300 stroke-[40] group-hover:stroke-indigo-400" />
                  <rect x="11258.88" y="16017.65" width="3999.32" height="1999.66" rx="60" className="fill-white stroke-slate-300 stroke-[40] group-hover:stroke-indigo-400" />
                  <rect x="11258.88" y="18017.3" width="3999.32" height="1999.66" rx="60" className="fill-white stroke-slate-300 stroke-[40] group-hover:stroke-indigo-400" />
                  <rect x="11258.88" y="20016.96" width="3999.32" height="1999.66" rx="60" className="fill-white stroke-slate-300 stroke-[40] group-hover:stroke-indigo-400" />

                  {/* 2 Side assembly tables */}
                  <rect transform="matrix(6.84783E-14 -2.17336 0.529166 1.17803E-14 9259.22 18017.3)" width="1840.16" height="3778.88" rx="60" className="fill-white stroke-slate-300 stroke-[40] group-hover:stroke-indigo-400" />
                  <rect transform="matrix(6.84783E-14 -2.17336 0.529166 1.17803E-14 9259.22 22016.6)" width="1840.16" height="3778.88" rx="60" className="fill-white stroke-slate-300 stroke-[40] group-hover:stroke-indigo-400" />

                  {/* Wooden punch / tool blocks (from CCTV & sketch) */}
                  <rect x="11600" y="14500" width="1200" height="900" rx="40" className="fill-amber-200 stroke-amber-500 stroke-[30]" />
                  <rect x="11600" y="18500" width="1200" height="900" rx="40" className="fill-amber-200 stroke-amber-500 stroke-[30]" />

                  <circle cx="11800" cy="17000" r="140" className="fill-emerald-500 animate-pulse" />
                  <text x="13250" y="17200" textAnchor="middle" className="cad-label-table fill-indigo-950 font-bold text-[length:calc(520*var(--px))] pointer-events-none">
                    TIKIŞ & MONTAJ
                  </text>
                  <text x="13250" y="17900" textAnchor="middle" className="cad-label-table fill-slate-500 font-medium text-[length:calc(340*var(--px))] pointer-events-none">
                    (Markaziy stollar)
                  </text>
                </g>

                {/* Janubiy Ishlov Berish Stollari */}
                <g
                  onClick={() => handleStationClick('finishing_tables')}
                  onMouseEnter={() => setHoveredStationId('finishing_tables')}
                  onMouseLeave={() => setHoveredStationId(null)}
                  className="cursor-pointer group"
                >
                  <rect x="8371.25" y="25595.63" width="3999.32" height="1999.66" rx="60" className="fill-white stroke-slate-300 stroke-[40] group-hover:stroke-indigo-400" />
                  <rect x="8371.25" y="27595.29" width="3999.32" height="1999.66" rx="60" className="fill-white stroke-slate-300 stroke-[40] group-hover:stroke-indigo-400" />
                  <rect x="12370.56" y="27595.29" width="3999.32" height="1999.66" rx="60" className="fill-white stroke-slate-300 stroke-[40] group-hover:stroke-indigo-400" />
                  <rect transform="matrix(-1.63211E-13 -2.17336 0.529166 -4.46311E-14 18369.5 27595.3)" width="1840.16" height="3778.88" rx="60" className="fill-white stroke-slate-300 stroke-[40] group-hover:stroke-indigo-400" />
                  <rect x="16369.88" y="27595.29" width="3999.32" height="1999.66" rx="60" className="fill-white stroke-slate-300 stroke-[40] group-hover:stroke-indigo-400" />
                  <rect x="20369.2" y="27595.29" width="3999.32" height="1999.66" rx="60" className="fill-white stroke-slate-300 stroke-[40] group-hover:stroke-indigo-400" />
                  <text x="14500" y="28700" textAnchor="middle" className="cad-label-table fill-slate-700 font-semibold text-[length:calc(440*var(--px))] pointer-events-none">
                    Qöşimça Işlov Beriş Liniyasi
                  </text>
                </g>
              </g>

              {/* ============================================================== */}
              {/* TAYYOR BUYURTMALAR (READY / DISPATCH STAGING)                  */}
              {/* ============================================================== */}
              <g
                id="Tayyor"
                onClick={() => handleStationClick('ready_staging')}
                onMouseEnter={() => setHoveredStationId('ready_staging')}
                onMouseLeave={() => setHoveredStationId(null)}
                className="cursor-pointer group"
              >
                {/* L-shaped table complex */}
                <rect x="29773.41" y="17597" width="3999.32" height="1999.66" rx="70" className={cn("fill-emerald-50 stroke-[50] transition-all", selectedStationId === 'ready_staging' ? "stroke-emerald-600 fill-emerald-100" : "stroke-emerald-400 group-hover:stroke-emerald-500")} />
                <rect x="29773.41" y="19596.65" width="3999.32" height="1999.66" rx="70" className={cn("fill-emerald-50 stroke-[50] transition-all", selectedStationId === 'ready_staging' ? "stroke-emerald-600 fill-emerald-100" : "stroke-emerald-400 group-hover:stroke-emerald-500")} />
                <rect transform="matrix(6.16305E-14 -2.17336 0.47625 1.17803E-14 33772.7 21596.3)" width="1840.16" height="3778.88" rx="70" className={cn("fill-emerald-50 stroke-[50] transition-all", selectedStationId === 'ready_staging' ? "stroke-emerald-600 fill-emerald-100" : "stroke-emerald-400 group-hover:stroke-emerald-500")} />
                <rect transform="matrix(6.16305E-14 -2.17336 0.47625 1.17803E-14 33772.7 25595.6)" width="1840.16" height="3778.88" rx="70" className={cn("fill-emerald-50 stroke-[50] transition-all", selectedStationId === 'ready_staging' ? "stroke-emerald-600 fill-emerald-100" : "stroke-emerald-400 group-hover:stroke-emerald-500")} />
                <rect transform="matrix(6.16305E-14 -2.17336 0.47625 1.17803E-14 33772.7 29594.9)" width="1840.16" height="3778.88" rx="70" className={cn("fill-emerald-50 stroke-[50] transition-all", selectedStationId === 'ready_staging' ? "stroke-emerald-600 fill-emerald-100" : "stroke-emerald-400 group-hover:stroke-emerald-500")} />

                {/* Stacks of books / box symbols */}
                <rect x="30300" y="18100" width="800" height="600" rx="30" className="fill-emerald-200 stroke-emerald-600 stroke-[25]" />
                <rect x="31400" y="18100" width="800" height="600" rx="30" className="fill-emerald-200 stroke-emerald-600 stroke-[25]" />

                <circle cx="31700" cy="19000" r="140" className="fill-emerald-500 animate-pulse" />
                <text x="31700" y="24500" textAnchor="middle" className="cad-label fill-emerald-900 font-bold text-[length:calc(550*var(--px))] pointer-events-none">
                  TAYYOR MAHSULOTLAR
                </text>
                <text x="31700" y="25200" textAnchor="middle" className="cad-label fill-emerald-700 font-medium text-[length:calc(360*var(--px))] pointer-events-none">
                  (OTK va Qadoqlaş Stoli)
                </text>
              </g>

              {/* ============================================================== */}
              {/* DIZAYN VA MENEJERLAR BO'LIMI (OFFICE WORKSTATIONS)             */}
              {/* ============================================================== */}
              <g
                id="Dizayn_x0020_va_x0020_menejerlar"
                onClick={() => handleStationClick('design_office')}
                onMouseEnter={() => setHoveredStationId('design_office')}
                onMouseLeave={() => setHoveredStationId(null)}
                className="cursor-pointer group"
              >
                {/* 5 Workstations */}
                <rect x="41492.92" y="25609.87" width="3999.32" height="1999.66" rx="70" className="fill-white stroke-purple-400 stroke-[45] group-hover:stroke-purple-500" />
                <rect x="36272.3" y="25609.87" width="3999.32" height="1999.66" rx="70" className="fill-white stroke-purple-400 stroke-[45] group-hover:stroke-purple-500" />
                <rect transform="matrix(-1.63211E-13 -2.17336 0.529166 -4.46311E-14 36288.8 24661.8)" width="1840.16" height="3778.88" rx="70" className="fill-white stroke-purple-400 stroke-[45] group-hover:stroke-purple-500" />
                <rect transform="matrix(-1.63211E-13 -2.17336 0.529166 -4.46311E-14 43492.6 17792.9)" width="1840.16" height="3778.88" rx="70" className="fill-white stroke-purple-400 stroke-[45] group-hover:stroke-purple-500" />
                <rect transform="matrix(-1.63211E-13 -2.17336 0.529166 -4.46311E-14 36272.3 17687.8)" width="1840.16" height="3778.88" rx="70" className="fill-white stroke-purple-400 stroke-[45] group-hover:stroke-purple-500" />

                {/* Monitor indications on desks */}
                <rect x="42400" y="26000" width="1200" height="200" rx="30" className="fill-purple-600" />
                <rect x="37200" y="26000" width="1200" height="200" rx="30" className="fill-purple-600" />

                <circle cx="40000" cy="21000" r="140" className="fill-purple-500 animate-pulse" />
                <text x="40000" y="21800" textAnchor="middle" className="cad-label fill-purple-950 font-bold text-[length:calc(540*var(--px))] pointer-events-none">
                  DIZAYN & MENEJERLAR
                </text>
                <text x="40000" y="22500" textAnchor="middle" className="cad-label fill-purple-700 font-medium text-[length:calc(360*var(--px))] pointer-events-none">
                  (5 ta kompyuter stoli)
                </text>
              </g>

              {/* ============================================================== */}
              {/* CCTV CAMERA HARDWARE ICONS & LENSES                           */}
              {/* ============================================================== */}
              {showCameras && (
                <g id="CameraIcons">
                  {/* Camera 01 (Office NE corner) */}
                  <g
                    onClick={() => openCctv('camera_1')}
                    className="cursor-pointer group"
                  >
                    <title>Kamera 01 (Ofis va Dizaynerlar)</title>
                    <circle cx="41311" cy="400" r="380" className="fill-amber-500 stroke-white stroke-[50] drop-shadow-md" />
                    <circle cx="41311" cy="400" r="160" className="fill-slate-900" />
                  </g>

                  {/* Camera 02 (Production SW corner) */}
                  <g
                    onClick={() => openCctv('camera_2')}
                    className="cursor-pointer group"
                  >
                    <title>Kamera 02 (Işlab çiqariş va Stanoklar)</title>
                    <circle cx="400" cy="29694" r="400" className="fill-emerald-500 stroke-white stroke-[50] drop-shadow-md" />
                    <circle cx="400" cy="29694" r="180" className="fill-slate-900" />
                  </g>
                </g>
              )}

              {/* Selection Halo around active station */}
              {selectedStationId === 'printer_5350' && (
                <rect x="10600" y="700" width="12450" height="2400" rx="140" fill="none" stroke="#f59e0b" strokeWidth="90" strokeDasharray="300,150" className="animate-pulse" />
              )}
              {selectedStationId === 'cutting' && (
                <rect x="350" y="18600" width="4300" height="4800" rx="140" fill="none" stroke="#6366f1" strokeWidth="90" strokeDasharray="300,150" className="animate-pulse" />
              )}
              {selectedStationId === 'ready_staging' && (
                <polygon points="29500,17300 35800,17300 35800,30000 31800,30000 31800,21700 29500,21700" fill="none" stroke="#10b981" strokeWidth="90" strokeDasharray="300,150" className="animate-pulse" />
              )}
            </svg>
        </div>

        {/* Bottom Legend Pills */}
        <div className="shrink-0 px-4 py-2 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center flex-wrap gap-2">
            <span className="text-slate-400 font-medium">Jarayonlar:</span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-purple-50 text-purple-700 font-medium border border-purple-200">
              <span className="w-2 h-2 rounded-full bg-purple-500" />
              Dizayn va Menejerlar
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 font-medium border border-amber-200">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              Içki va Muqova Peçat
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-medium border border-indigo-200">
              <span className="w-2 h-2 rounded-full bg-indigo-500" />
              Kesiş, Tikiş va Kleylaş
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-medium border border-emerald-200">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              Tayyor Buyurtmalar
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-medium border border-slate-200">
              <span className="w-2 h-2 rounded-full bg-slate-500" />
              Mijoz / Dam Oliş
            </span>
          </div>
        </div>
      </div>

      {/* ============================================================== */}
      {/* RIGHT SIDE INSPECTOR SIDEBAR                                   */}
      {/* ============================================================== */}
      <div className="w-full xl:w-80 2xl:w-96 shrink-0 space-y-4 xl:max-h-[calc(100vh-140px)] xl:overflow-y-auto">
        {selectedStation ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className={cn(
                  "w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border",
                  selectedStation.category === 'print' && "bg-amber-50 text-amber-600 border-amber-200",
                  selectedStation.category === 'finishing' && "bg-indigo-50 text-indigo-600 border-indigo-200",
                  selectedStation.category === 'assembly' && "bg-blue-50 text-blue-600 border-blue-200",
                  selectedStation.category === 'staging' && "bg-emerald-50 text-emerald-600 border-emerald-200",
                  selectedStation.category === 'office' && "bg-purple-50 text-purple-600 border-purple-200",
                  selectedStation.category === 'security' && "bg-rose-50 text-rose-600 border-rose-200",
                  (selectedStation.category === 'service' || selectedStation.category === 'structure') && "bg-slate-100 text-slate-600 border-slate-200"
                )}>
                  <selectedStation.icon className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 text-sm leading-tight">
                    {selectedStation.name}
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {selectedStation.zone}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedStationId(null)}
                className="p-1 hover:bg-slate-100 rounded-lg text-slate-400 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Description */}
            <p className="text-xs text-slate-600 leading-relaxed">
              {selectedStation.description}
            </p>

            {/* Status & Operator / Category Details */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-2xs text-slate-400 block mb-1">
                  {selectedStation.category === 'structure' ? 'Konstruktsiya turi' : 'Holat'}
                </span>
                {selectedStation.category === 'structure' ? (
                  <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-slate-400" />
                    Statik tayanç
                  </span>
                ) : selectedStation.category === 'service' ? (
                  <span className="font-semibold text-blue-600 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-blue-500" />
                    Dam oliş zonasi
                  </span>
                ) : selectedStation.category === 'security' ? (
                  <span className="font-semibold text-rose-600 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                    Jonli monitoring
                  </span>
                ) : (
                  <span className="font-semibold text-emerald-600 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    Işçi holatda
                  </span>
                )}
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-2xs text-slate-400 block mb-1">
                  {selectedStation.category === 'structure' ? 'Vazifasi' : "Mas'ul xodim"}
                </span>
                <span className="font-semibold text-slate-800 truncate block">
                  {selectedStation.category === 'structure'
                    ? (selectedStation.id === 'central_pillar' ? 'Shift yuklama tayançi' : 'Materiallar saqlaş')
                    : selectedStation.operatorRole}
                </span>
              </div>
            </div>

            {/* Tech Specs */}
            <div className="space-y-2">
              <h5 className="text-2xs font-bold uppercase tracking-wider text-slate-400">
                Texnik Parametrlari
              </h5>
              <div className="rounded-xl border border-slate-100 divide-y divide-slate-100 text-xs">
                {selectedStation.specs.map((spec, i) => (
                  <div key={i} className="p-2.5 flex justify-between items-center gap-2">
                    <span className="text-slate-500 shrink-0">{spec.label}</span>
                    <span className="font-medium text-slate-900 text-right">{spec.value}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* CCTV Shortcut */}
            {selectedStation.cctvCameraId && (
              <button
                onClick={() => openCctv(selectedStation.cctvCameraId!)}
                className="w-full py-2.5 px-3 rounded-xl bg-slate-900 text-white text-xs font-semibold flex items-center justify-center gap-2 hover:opacity-90 transition-opacity shadow-sm"
              >
                <Camera className="w-4 h-4 text-emerald-400" />
                <span>Jonli kameradan köriş ({selectedStation.cctvCameraId === 'camera_1' ? 'Kamera 01' : 'Kamera 02'})</span>
              </button>
            )}
          </div>
        ) : (
          <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 mx-auto flex items-center justify-center">
              <Compass className="w-6 h-6" />
            </div>
            <div>
              <h4 className="font-bold text-slate-900 text-sm">
                Stansiya tanlanmagan
              </h4>
              <p className="text-xs text-slate-500 mt-1">
                Texnik xarakteristika va xodim rolini köriş uçun xaritadagi istalgan uskunani bosing.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* ============================================================== */}
      {/* CCTV & BLUEPRINT HIGH-RES MODAL                                */}
      {/* ============================================================== */}
      {cctvModal.open && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 animate-in fade-in duration-200">
          <div className="bg-slate-900 text-white rounded-2xl max-w-4xl w-full overflow-hidden border border-slate-700 shadow-2xl flex flex-col max-h-[90dvh]">
            {/* Modal Header */}
            <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
              <div className="flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
                <h3 className="font-bold text-sm tracking-wide">
                  {cctvModal.cameraId === 'camera_1' && "CCTV Kamera 01 • Dizaynerlar va Sotuv Ofisi (Jonli Kadr)"}
                  {cctvModal.cameraId === 'camera_2' && "CCTV Kamera 02 • Işlab Çiqariş Sehi (Jonli Kadr)"}
                  {cctvModal.cameraId === 'sketch' && "Işlab Çiqariş Sehi Arxitekturasi (Qölda Çizilgan Asl Eskiz)"}
                </h3>
              </div>
              <button
                onClick={() => setCctvModal({ open: false, cameraId: null })}
                className="p-1.5 hover:bg-slate-800 rounded-lg text-slate-400 hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body: Image Preview */}
            <div className="relative flex-1 bg-black p-4 flex items-center justify-center min-h-[calc(380*var(--px))] overflow-auto">
              {cctvModal.cameraId === 'camera_1' && (
                <div className="relative w-full max-w-3xl aspect-[16/9]">
                  <Image
                    src="/cctv/camera-01.png"
                    alt="Camera 01 View"
                    fill
                    className="object-contain rounded-lg"
                    priority
                  />
                  <div className="absolute top-3 left-3 bg-black/70 backdrop-blur-md px-2.5 py-1 rounded text-2xs font-mono text-emerald-400 border border-emerald-900/40">
                    CAM-01 • OFFICE • 1080P HD • ONLINE
                  </div>
                </div>
              )}
              {cctvModal.cameraId === 'camera_2' && (
                <div className="relative w-full max-w-3xl aspect-[16/9]">
                  <Image
                    src="/cctv/camera-02.png"
                    alt="Camera 02 View"
                    fill
                    className="object-contain rounded-lg"
                    priority
                  />
                  <div className="absolute top-3 left-3 bg-black/70 backdrop-blur-md px-2.5 py-1 rounded text-2xs font-mono text-emerald-400 border border-emerald-900/40">
                    CAM-02 • PRODUCTION FLOOR • 1080P HD • ONLINE
                  </div>
                </div>
              )}
              {cctvModal.cameraId === 'sketch' && (
                <div className="relative w-full max-w-3xl aspect-[4/3]">
                  <Image
                    src="/cctv/blueprint-sketch.jpg"
                    alt="Original Blueprint Sketch"
                    fill
                    className="object-contain rounded-lg"
                    priority
                  />
                  <div className="absolute top-3 left-3 bg-black/70 backdrop-blur-md px-2.5 py-1 rounded text-2xs font-mono text-blue-400 border border-blue-900/40">
                    ORIGINAL MILLIMETER SKETCH • 1:100 SCALE
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-3 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => openCctv('camera_1')}
                  className={cn("px-2.5 py-1 rounded font-medium transition-colors", cctvModal.cameraId === 'camera_1' ? "bg-slate-800 text-white font-bold" : "hover:text-white")}
                >
                  Kamera 01
                </button>
                <button
                  onClick={() => openCctv('camera_2')}
                  className={cn("px-2.5 py-1 rounded font-medium transition-colors", cctvModal.cameraId === 'camera_2' ? "bg-slate-800 text-white font-bold" : "hover:text-white")}
                >
                  Kamera 02
                </button>
                <button
                  onClick={() => openCctv('sketch')}
                  className={cn("px-2.5 py-1 rounded font-medium transition-colors", cctvModal.cameraId === 'sketch' ? "bg-slate-800 text-white font-bold" : "hover:text-white")}
                >
                  Asl eskiz
                </button>
              </div>
              <span>2D mapping arxitekturasi bilan 100% moslaştirilgan</span>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
