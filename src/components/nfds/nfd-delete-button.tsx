"use client";

import * as React from "react";
import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";

export function NfdDeleteButton({ nfdId }: { nfdId: string }) {
  const router = useRouter();
  const [loading, setLoading] = React.useState(false);

  async function handleDelete() {
    const confirmed = window.confirm(
      "Tem certeza que deseja excluir esta NFD? O PDF e todos os dados serão removidos permanentemente.",
    );
    if (!confirmed) return;

    setLoading(true);
    try {
      const response = await fetch(`/api/nfds/${nfdId}`, { method: "DELETE" });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Falha ao excluir.");
      router.refresh();
    } catch (error) {
      alert(error instanceof Error ? error.message : "Não foi possível excluir.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <button
      onClick={handleDelete}
      disabled={loading}
      title="Excluir NFD"
      className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
    >
      <Trash2 className="h-4 w-4" />
    </button>
  );
}
