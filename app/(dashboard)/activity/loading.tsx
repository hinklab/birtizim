// Tarix serverda tayyorlanayotgan qisqa vaqt — sahifa shaklidagi tinch skelet (bosilishi bilan darhol ko'rinadi)
export default function ActivityLoading() {
  return (
    <div className="px-4 sm:px-8 py-8 max-w-6xl mx-auto" role="status" aria-label="Yuklanmoqda">
      <div className="flex items-center gap-3.5">
        <div className="w-11 h-11 rounded-xl bg-slate-100" />
        <div className="space-y-2"><div className="h-6 w-24 rounded bg-slate-100" /><div className="h-4 w-64 rounded bg-slate-100" /></div>
      </div>
      <div className="mt-6 flex flex-wrap gap-2">
        {[...Array(4)].map((_, i) => <div key={i} className="h-10 w-36 rounded-lg bg-slate-100" />)}
      </div>
      <div className="mt-4 rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
        {[...Array(9)].map((_, i) => (
          <div key={i} className="flex items-center gap-4 px-5 py-3">
            <div className="h-4 w-14 rounded bg-slate-100" />
            <div className="w-7 h-7 rounded-full bg-slate-100" />
            <div className="flex-1 space-y-1.5"><div className="h-4 w-2/3 rounded bg-slate-100" /><div className="h-3 w-1/3 rounded bg-slate-100" /></div>
          </div>
        ))}
      </div>
    </div>
  )
}
