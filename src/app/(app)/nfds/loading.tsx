export default function Loading() {
  return (
    <div>
      <div className="mb-6 h-10 w-32 animate-pulse rounded-lg bg-slate-200" />
      <div className="mb-4 h-11 w-full animate-pulse rounded-xl border border-slate-200 bg-white p-3 shadow-card sm:w-auto" />
      <div className="animate-pulse rounded-xl border border-slate-200 bg-white shadow-card">
        <div className="space-y-0">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="h-14 border-b border-slate-100 last:border-b-0" />
          ))}
        </div>
      </div>
    </div>
  );
}
