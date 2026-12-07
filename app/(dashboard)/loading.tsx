// Umumiy yuklanish skeleti (HOLAT.md T14): o'z loading.tsx'i bo'lmagan har bo'lim (Sozlamalar, Profil, yangi buyurtma,
// dizayn/texnik karta...) server javobini kutayotganda — bosilishi bilan darhol shu chiqadi, "hech narsa bo'lmayapti" emas
export default function DashboardSectionLoading() {
  return (
    <div className="px-4 sm:px-8 py-8 max-w-7xl mx-auto" role="status" aria-label="Yuklanmoqda">
      <div className="flex items-center gap-3.5">
        <div className="w-11 h-11 rounded-xl bg-slate-100" />
        <div className="space-y-2"><div className="h-6 w-44 rounded bg-slate-100" /><div className="h-4 w-60 rounded bg-slate-100" /></div>
      </div>
      <div className="mt-8 rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="h-5 w-40 rounded bg-slate-100" />
        <div className="grid gap-4 sm:grid-cols-2">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="space-y-2"><div className="h-4 w-24 rounded bg-slate-100" /><div className="h-11 rounded-lg bg-slate-100" /></div>
          ))}
        </div>
      </div>
      <div className="mt-5 rounded-xl border border-slate-200 bg-white p-6 space-y-3">
        <div className="h-5 w-32 rounded bg-slate-100" />
        <div className="h-24 rounded-lg bg-slate-100" />
      </div>
    </div>
  )
}
