// Xodimlar sahifasi serverda tayyorlanayotgan qisqa vaqt — sahifa shaklidagi tinch skelet
export default function EmployeesLoading() {
  return (
    <div className="px-4 sm:px-8 py-8 max-w-7xl mx-auto" role="status" aria-label="Yuklanmoqda">
      <div className="h-7 w-32 rounded bg-slate-100" />
      <div className="mt-2 h-4 w-40 rounded bg-slate-100" />
      <div className="mt-3 h-10 border-b border-slate-200" />
      <div className="divide-y divide-slate-100">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="flex items-center gap-4 py-4">
            <div className="w-9 h-9 rounded-full bg-slate-100" />
            <div className="space-y-1.5"><div className="h-4 w-40 rounded bg-slate-100" /><div className="h-3 w-24 rounded bg-slate-100" /></div>
          </div>
        ))}
      </div>
    </div>
  )
}
