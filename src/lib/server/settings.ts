import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_ICMS_BASIS_POINTS,
  DEFAULT_PALLET_UNIT_CENTS,
} from "../core/charges";

export interface BusinessSettings {
  icmsBasisPoints: number;
  palletUnitCents: number;
  processingBatchSize: number;
  nfdAutoSync: boolean;
}

export const DEFAULT_SETTINGS: BusinessSettings = {
  icmsBasisPoints: DEFAULT_ICMS_BASIS_POINTS,
  palletUnitCents: DEFAULT_PALLET_UNIT_CENTS,
  processingBatchSize: 5,
  nfdAutoSync: false,
};

function asInteger(value: unknown, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value)) return Math.round(value);
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return Math.round(parsed);
  }
  return fallback;
}

export async function getBusinessSettings(
  client: SupabaseClient,
): Promise<BusinessSettings> {
  const { data } = await client.from("app_settings").select("key, value");
  const map = new Map<string, unknown>();
  for (const row of data ?? []) {
    map.set(String((row as { key: string }).key), (row as { value: unknown }).value);
  }

  const icms = asInteger(map.get("icms_basis_points"), DEFAULT_SETTINGS.icmsBasisPoints);
  const pallet = asInteger(map.get("pallet_unit_cents"), DEFAULT_SETTINGS.palletUnitCents);
  const batch = asInteger(map.get("processing_batch_size"), DEFAULT_SETTINGS.processingBatchSize);
  const autoSync = map.get("nfd_auto_sync");

  return {
    icmsBasisPoints: Math.min(Math.max(icms, 0), 10000),
    palletUnitCents: Math.max(pallet, 1),
    processingBatchSize: Math.min(Math.max(batch, 1), 20),
    nfdAutoSync: autoSync === true || autoSync === "true",
  };
}

export async function logActivity(
  client: SupabaseClient,
  entry: {
    userId?: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    details?: Record<string, unknown>;
  },
): Promise<void> {
  try {
    await client.from("activity_logs").insert({
      user_id: entry.userId ?? null,
      action: entry.action,
      entity_type: entry.entityType,
      entity_id: entry.entityId ?? null,
      details: entry.details ?? {},
    });
  } catch (error) {
    console.error("Falha ao registrar atividade:", error);
  }
}
