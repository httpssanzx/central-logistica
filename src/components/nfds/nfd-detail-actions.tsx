"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Download, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

export function NfdDetailActions({
  nfdId,
  storagePath,
}: {
  nfdId: string;
  storagePath: string | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [loading, setLoading] = React.useState(false);

  async function reprocess() {
    setLoading(true);
    try {
      const response = await fetch(`/api/nfds/${nfdId}/reprocess`, { method: "POST" });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Falha ao reprocessar.");
      toast({
        tone: "success",
        title: "Reprocessamento enfileirado",
        description: "A fila será executada pelo worker. Atualize em instantes para ver o resultado.",
      });
      window.setTimeout(() => router.refresh(), 4000);
    } catch (error) {
      toast({
        tone: "error",
        title: "Não foi possível reprocessar",
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }

  async function removeNfd() {
    const confirmed = window.confirm(
      "Tem certeza que deseja excluir esta NFD? O PDF e todos os dados serão removidos permanentemente.",
    );
    if (!confirmed) return;

    setLoading(true);
    try {
      const response = await fetch(`/api/nfds/${nfdId}`, { method: "DELETE" });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Falha ao excluir.");
      toast({
        tone: "success",
        title: "NFD excluída",
        description: "A NFD e seu documento foram removidos.",
      });
      router.push("/nfds");
    } catch (error) {
      toast({
        tone: "error",
        title: "Não foi possível excluir",
        description: error instanceof Error ? error.message : "Tente novamente.",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      {storagePath && (
        <a
          href={`/api/storage/download/${encodeURIComponent(storagePath)}?download=1`}
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
        >
          <Download className="h-4 w-4" /> Baixar PDF
        </a>
      )}
      <Button variant="secondary" onClick={reprocess} loading={loading}>
        <RotateCcw className="h-4 w-4" /> Reprocessar
      </Button>
      <Button variant="ghost" size="icon" onClick={removeNfd} title="Excluir NFD" disabled={loading}>
        <Trash2 className="h-4 w-4 text-red-500" />
      </Button>
      <Button variant="ghost" size="icon" onClick={() => router.refresh()} title="Atualizar">
        <RefreshCw className="h-4 w-4" />
      </Button>
    </div>
  );
}
