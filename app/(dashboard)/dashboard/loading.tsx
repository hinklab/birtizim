// Server birinchi Kanban ma'lumotini tayyorlayotgan qisqa vaqt — Kanban shaklidagi tinch skelet (qimirlashsiz)
export default function DashboardLoading() {
  return (
    <div className="p-4 sm:p-6 space-y-3.5" role="status" aria-label="Yuklanmoqda">
      <div className="flex items-center justify-between gap-3">
        <div className="h-10 w-56 rounded-xl bg-slate-100" />
        <div className="h-10 w-40 rounded-xl bg-slate-100" />
      </div>
      <div className="flex gap-3 overflow-hidden">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="shrink-0 w-[calc(288*var(--px))] rounded-xl bg-slate-50 border border-slate-100 p-3 space-y-2">
            <div className="h-4 w-28 rounded bg-slate-200/70" />
            <div className="h-28 rounded-xl bg-white border border-slate-100" />
            <div className="h-28 rounded-xl bg-white border border-slate-100" />
          </div>
        ))}
      </div>
    </div>
  )
}
