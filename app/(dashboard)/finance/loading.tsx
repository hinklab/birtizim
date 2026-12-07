// Moliya serverda tayyorlanayotganda — sahifa shaklidagi skelet (HOLAT.md T14)
export default function FinanceLoading() {
  return (
    <div className="px-4 sm:px-8 py-8 max-w-7xl mx-auto" role="status" aria-label="Yuklanmoqda">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-slate-100" />
          <div className="space-y-2"><div className="h-6 w-28 rounded bg-slate-100" /><div className="h-4 w-56 rounded bg-slate-100" /></div>
        </div>
        <div className="hidden sm:flex gap-2"><div className="h-10 w-36 rounded-lg bg-slate-100" /><div className="h-10 w-32 rounded-lg bg-slate-100" /></div>
      </div>
      <div className="mt-6 h-11 rounded-xl bg-slate-100" />
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <div className="h-4 w-32 rounded bg-slate-100" /><div className="h-7 w-44 rounded bg-slate-100" /><div className="h-3 w-28 rounded bg-slate-100" />
          </div>
        ))}
      </div>
      <div className="mt-5 rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="flex items-center justify-between px-5 py-3.5"><div className="h-4 w-40 rounded bg-slate-100" /><div className="h-4 w-24 rounded bg-slate-100" /></div>
        ))}
      </div>
    </div>
  )
}
