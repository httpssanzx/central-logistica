export default function Loading() {
  return (
    <div>
      <div className="mb-6 h-10 w-40 animate-pulse rounded-lg bg-slate-200" />
      <div className="animate-pulse rounded-xl border border-slate-200 bg-white p-8 shadow-card">
        <div className="space-y-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3">
              <div className="h-10 w-10 animate-pulse rounded-full bg-slate-200" />
              <div className="flex-1">
                <div className="mb-1 h-3 w-32 animate-pulse rounded bg-slate-200" />
                <div className="h-2.5 w-48 animate-pulse rounded bg-slate-100" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
