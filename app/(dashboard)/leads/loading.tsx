// Lidlar yuklanayotganda — ustunli skelet (HOLAT.md T14)
export default function LeadsLoading() {
  return (
    <div className="px-4 sm:px-6 py-6 space-y-4" role="status" aria-label="Yuklanmoqda">
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-2"><div className="h-6 w-24 rounded bg-slate-100" /><div className="h-4 w-56 rounded bg-slate-100" /></div>
        <div className="h-10 w-28 rounded-lg bg-slate-100" />
      </div>
      <div className="h-14 rounded-xl bg-slate-100" />
      <div className="flex gap-3 overflow-hidden">
        {[...Array(5)].map((_, i) => (
          <div key={i} className="shrink-0 w-[calc(288*var(--px))] rounded-xl bg-slate-50 border border-slate-100 p-3 space-y-2">
            <div className="h-4 w-28 rounded bg-slate-200/70" />
            <div className="h-20 rounded-xl bg-white border border-slate-100" />
          </div>
        ))}
      </div>
    </div>
  )
}
