// Reyting serverda tayyorlanayotgan qisqa vaqt — sahifa shaklidagi tinch skelet (bosilishi bilan darhol ko'rinadi)
export default function RatingLoading() {
  return (
    <div className="px-4 sm:px-8 py-8 max-w-4xl mx-auto" role="status" aria-label="Yuklanmoqda">
      <div className="flex items-center gap-3.5">
        <div className="w-11 h-11 rounded-xl bg-slate-100" />
        <div className="space-y-2"><div className="h-6 w-28 rounded bg-slate-100" /><div className="h-4 w-44 rounded bg-slate-100" /></div>
      </div>
      <div className="mt-6 h-4 w-3/4 rounded bg-slate-100" />
      <div className="mt-4 rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
        {[...Array(5)].map((_, i) => (
          <div key={i} className="flex items-center gap-4 px-5 py-4">
            <div className="w-8 h-8 rounded-full bg-slate-100" />
            <div className="flex-1 space-y-2"><div className="h-4 w-48 rounded bg-slate-100" /><div className="h-1.5 w-full rounded bg-slate-100" /></div>
            <div className="h-6 w-10 rounded bg-slate-100" />
          </div>
        ))}
      </div>
    </div>
  )
}
