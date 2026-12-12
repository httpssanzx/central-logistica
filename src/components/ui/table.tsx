import * as React from "react";
import { cn } from "@/lib/utils";

export function TableContainer({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-card", className)}
      {...props}
    />
  );
}

export function Table({ className, ...props }: React.TableHTMLAttributes<HTMLTableElement>) {
  return <table className={cn("w-full border-collapse text-sm", className)} {...props} />;
}

export function THead({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className={cn("border-b border-slate-200 bg-slate-50/70", className)} {...props} />;
}

export function TBody({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className={cn("divide-y divide-slate-100", className)} {...props} />;
}

export function TR({ className, ...props }: React.HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={cn("transition-colors hover:bg-slate-50/70", className)} {...props} />;
}

export function TH({ className, ...props }: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      className={cn(
        "whitespace-nowrap px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500",
        className,
      )}
      {...props}
    />
  );
}

export function TD({ className, ...props }: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn("px-4 py-3 align-middle text-slate-700", className)} {...props} />;
}

export function Pagination({
  page,
  totalPages,
  total,
  makeHref,
}: {
  page: number;
  totalPages: number;
  total: number;
  makeHref: (page: number) => string;
}) {
  if (totalPages <= 1) {
    return (
      <div className="flex items-center justify-between px-4 py-3 text-xs text-slate-500">
        <span>{total} registro(s)</span>
      </div>
    );
  }
  return (
    <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
      <span>
        Página {page} de {totalPages} · {total} registro(s)
      </span>
      <div className="flex gap-2">
        <a
          href={page > 1 ? makeHref(page - 1) : "#"}
          aria-disabled={page <= 1}
          className={cn(
            "rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium",
            page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-slate-50",
          )}
        >
          Anterior
        </a>
        <a
          href={page < totalPages ? makeHref(page + 1) : "#"}
          aria-disabled={page >= totalPages}
          className={cn(
            "rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium",
            page >= totalPages ? "pointer-events-none opacity-40" : "hover:bg-slate-50",
          )}
        >
          Próxima
        </a>
      </div>
    </div>
  );
}
