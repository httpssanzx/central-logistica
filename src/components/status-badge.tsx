import { Badge, type BadgeProps } from "@/components/ui/badge";
import { CHARGE_STATUS_LABELS, NFD_STATUS_LABELS } from "@/lib/core/labels";

const CHARGE_TONES: Record<string, BadgeProps["variant"]> = {
  falta_cobrar: "amber",
  aprovado: "green",
  cancelado: "neutral",
};

const NFD_TONES: Record<string, BadgeProps["variant"]> = {
  aguardando: "neutral",
  processando: "blue",
  processado: "green",
  revisao: "amber",
  falhou: "red",
  duplicado: "purple",
};

export function ChargeStatusBadge({
  status,
  issued,
}: {
  status: string;
  issued?: boolean;
}) {
  if (issued) return <Badge variant="blue" dot>Emitida</Badge>;
  return (
    <Badge variant={CHARGE_TONES[status] ?? "neutral"} dot>
      {CHARGE_STATUS_LABELS[status] ?? status}
    </Badge>
  );
}

export function NfdStatusBadge({ status }: { status: string }) {
  return (
    <Badge variant={NFD_TONES[status] ?? "neutral"} dot>
      {NFD_STATUS_LABELS[status as keyof typeof NFD_STATUS_LABELS] ?? status}
    </Badge>
  );
}

export function SegmentBadge({ segment }: { segment: string | null | undefined }) {
  if (segment === "bettanin_superpro") return <Badge variant="purple">Bettanin/Superpro</Badge>;
  if (segment === "sanremo_ordene") return <Badge variant="brand">Sanremo/Ordene</Badge>;
  return <Badge>Sem grupo</Badge>;
}
