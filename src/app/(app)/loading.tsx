export default function Loading() {
  return (
    <div>
      <div className="mb-6 h-10 w-48 animate-pulse rounded-lg bg-slate-200" />
      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="animate-pulse rounded-xl border border-slate-200 bg-white p-5 shadow-card">
            <div className="mb-3 h-3 w-24 rounded bg-slate-200" />
            <div className="h-8 w-16 rounded bg-slate-300" />
          </div>
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <div className="animate-pulse rounded-xl border border-slate-200 bg-white p-5 shadow-card">
          <div className="mb-4 h-5 w-40 rounded bg-slate-200" />
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-12 rounded-lg bg-slate-100" />
            ))}
          </div>
        </div>
        <div className="space-y-5">
          <div className="animate-pulse rounded-xl border border-slate-200 bg-white p-5 shadow-card">
            <div className="mb-4 h-5 w-24 rounded bg-slate-200" />
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-10 rounded-lg bg-slate-100" />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
