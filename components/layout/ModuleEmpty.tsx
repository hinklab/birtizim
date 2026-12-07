import Link from 'next/link'
import { MODULES, type ModuleId } from '@/lib/modules'

/** Hali sahifalari yo'q bo'lim (WMS, Marketing) — nima bo'lishi va qayerga qaytish */
export function ModuleEmpty({ id, planned }: { id: ModuleId; planned: string[] }) {
  const m = MODULES.find((x) => x.id === id)!
  return (
    <div className="min-h-screen flex items-center px-6 sm:px-12 py-16">
      <div className="max-w-xl">
        <p className="text-6xl sm:text-7xl font-semibold leading-none tracking-[-0.04em] text-slate-900">{m.short}</p>
        <h1 className="mt-6 text-2xl font-semibold tracking-tight text-slate-900">{m.name} bölimi hali tayyor emas</h1>
        <p className="mt-2 text-sm text-slate-600">Bu bölimda quyidagilar böladi:</p>
        <ul className="mt-3 space-y-1.5 text-sm text-slate-800">
          {planned.map((p) => (
            <li key={p} className="border-b border-slate-200 pb-1.5">{p}</li>
          ))}
        </ul>
        <Link href="/" className="mt-8 inline-flex h-10 items-center rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 transition-colors">
          Bölimlarga qaytiş
        </Link>
      </div>
    </div>
  )
}
