'use client'

// Bo'lim sahifasi ma'lumotini yuklay olmasa (baza ulanmagan, internet uzilgan) — butun ekran yiqilmaydi:
// yon menyu joyida qoladi, o'rnida sabab va "Qayta uriniş" chiqadi.
export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="min-h-screen flex items-center px-6 sm:px-12 py-16">
      <div className="max-w-md">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Maʼlumot yuklanmadi</h1>
        <p className="mt-2 text-sm text-slate-600">
          Bazaga ulanib bölmadi. Internetni tekşirib, qayta urinib köring.
        </p>
        <button
          type="button"
          onClick={reset}
          className="mt-6 inline-flex h-10 items-center rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 transition-colors"
        >
          Qayta uriniş
        </button>
      </div>
    </div>
  )
}
