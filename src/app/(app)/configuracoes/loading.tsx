export default function Loading() {
  return (
    <div>
      <div className="mb-6 h-10 w-36 animate-pulse rounded-lg bg-slate-200" />
      <div className="grid gap-5">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="animate-pulse rounded-xl border border-slate-200 bg-white p-5 shadow-card">
            <div className="mb-4 h-5 w-40 rounded bg-slate-200" />
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, j) => (
                <div key={j} className="h-4 w-full rounded bg-slate-100" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
