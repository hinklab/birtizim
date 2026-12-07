// Mijozlar bazasi serverda tayyorlanayotgan qisqa vaqt — sahifa shaklidagi tinch skelet (bosilishi bilan darhol ko'rinadi)
export default function ClientsLoading() {
  return (
    <div className="px-4 sm:px-8 py-8 max-w-7xl mx-auto" role="status" aria-label="Yuklanmoqda">
      <div className="flex items-center gap-3.5">
        <div className="w-11 h-11 rounded-xl bg-slate-100" />
        <div className="space-y-2"><div className="h-6 w-40 rounded bg-slate-100" /><div className="h-4 w-56 rounded bg-slate-100" /></div>
      </div>
      <div className="mt-3 h-10 border-b border-slate-200 flex gap-6">
        <div className="h-4 w-28 rounded bg-slate-100" /><div className="h-4 w-28 rounded bg-slate-100" />
      </div>
      <div className="mt-4 h-10 w-full max-w-md rounded-lg bg-slate-100" />
      <div className="mt-4 rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
        {[...Array(8)].map((_, i) => (
          <div key={i} className="flex items-center gap-4 px-5 py-3.5">
            <div className="w-9 h-9 rounded-full bg-slate-100" />
            <div className="flex-1 space-y-1.5"><div className="h-4 w-44 rounded bg-slate-100" /><div className="h-3 w-28 rounded bg-slate-100" /></div>
            <div className="hidden sm:block h-4 w-32 rounded bg-slate-100" />
            <div className="hidden md:block h-4 w-24 rounded bg-slate-100" />
          </div>
        ))}
      </div>
    </div>
  )
}
