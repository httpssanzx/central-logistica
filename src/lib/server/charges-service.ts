import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "./admin";
import {
  computeCharge,
  type ChargeStatus,
  type ChargeType,
  type ChargeNhbInput,
} from "../core/charges";
import { normalizeNhb } from "../core/nhb";
import { normalizeClientName } from "../core/nfd";
import { getBusinessSettings } from "./settings";
import { logActivity } from "./settings";

export interface ChargePayload {
  nfText: string;
  clientName?: string | null;
  type: ChargeType;
  ticketText: string;
  totalCents: number;
  status: ChargeStatus;
  issued: boolean;
  nhbs: ChargeNhbInput[];
}

async function upsertChargeClient(
  client: SupabaseClient,
  name: string | undefined | null,
): Promise<{ id: string | null; name: string | null }> {
  const clean = (name ?? "").trim();
  if (!clean) return { id: null, name: null };
  const normalized = normalizeClientName(clean);
  const { data, error } = await client
    .from("clients")
    .upsert({ name: clean, name_normalized: normalized }, { onConflict: "name_normalized" })
    .select("id")
    .single();
  if (error) return { id: null, name: clean };
  return { id: (data as { id: string }).id, name: clean };
}

export async function createCharge(
  client: SupabaseClient,
  userId: string,
  payload: ChargePayload,
): Promise<string> {
  const settings = await getBusinessSettings(client);
  const nhbs = payload.nhbs
    .map((item) => ({ nhb: normalizeNhb(item.nhb), ticketText: item.ticketText ?? null }))
    .filter((item) => item.nhb);

  const computation = computeCharge({
    nfText: payload.nfText,
    totalCents: payload.totalCents,
    type: payload.type,
    ticketText: payload.ticketText,
    status: payload.status,
    issued: false,
    nhbs,
    icmsBasisPoints: settings.icmsBasisPoints,
    palletUnitCents: settings.palletUnitCents,
  });

  const chargeClient = await upsertChargeClient(client, payload.clientName);
  const issuedAt = payload.issued ? new Date().toISOString() : null;

  const { data: inserted, error } = await client
    .from("charges")
    .insert({
      client_id: chargeClient.id,
      client_name: chargeClient.name,
      nf_text: payload.nfText.trim(),
      nhb_text: nhbs.map((item) => item.nhb).join(", "),
      type: payload.type,
      ticket_text: payload.ticketText,
      total_cents: payload.totalCents,
      status: payload.status,
      issued: payload.issued,
      issued_at: issuedAt,
      icms_basis_points: settings.icmsBasisPoints,
      icms_cents: computation.icmsCents,
      total_with_icms_cents: computation.totalWithIcmsCents,
      collection_message: computation.collectionMessage,
      issuance_messages: computation.issuanceMessagesText,
      issuance_with_value_messages: computation.issuanceWithValueMessagesText,
      storage_days: computation.storageDays,
      vehicle: computation.vehicle,
      created_by: userId,
    })
    .select("id")
    .single();

  if (error || !inserted) {
    throw new Error(`Falha ao criar cobrança: ${error?.message ?? "erro desconhecido"}`);
  }
  const chargeId = (inserted as { id: string }).id;

  if (nhbs.length > 0) {
    const rows = nhbs.map((item, index) => {
      const allocation = computation.allocations[index];
      return {
        charge_id: chargeId,
        position: index,
        nhb_code: item.nhb,
        ticket_text: item.ticketText,
        allocated_cents: allocation?.allocatedCents ?? 0,
        message_k: allocation?.messageK ?? "",
        message_l: allocation?.messageL ?? "",
      };
    });
    await client.from("charge_nhbs").insert(rows);
  }

  await client.from("charge_events").insert({
    charge_id: chargeId,
    user_id: userId,
    action: "criada",
    details: {
      status: payload.status,
      total_cents: payload.totalCents,
      nhbs: nhbs.map((n) => n.nhb),
    },
  });

  await logActivity(client, {
    userId,
    action: "charge.created",
    entityType: "charge",
    entityId: chargeId,
    details: { nf: payload.nfText, total_cents: payload.totalCents },
  });

  return chargeId;
}

export async function updateCharge(
  client: SupabaseClient,
  userId: string,
  chargeId: string,
  payload: ChargePayload,
): Promise<void> {
  const { data: existing, error: fetchError } = await client
    .from("charges")
    .select("*, charge_nhbs(*)")
    .eq("id", chargeId)
    .single();

  if (fetchError || !existing) throw new Error("Cobrança não encontrada.");
  const previous = existing as Record<string, unknown> & {
    status: string;
    issued: boolean;
  };

  const settings = await getBusinessSettings(client);
  const nhbs = payload.nhbs
    .map((item) => ({ nhb: normalizeNhb(item.nhb), ticketText: item.ticketText ?? null }))
    .filter((item) => item.nhb);

  const computation = computeCharge({
    nfText: payload.nfText,
    totalCents: payload.totalCents,
    type: payload.type,
    ticketText: payload.ticketText,
    status: payload.status,
    issued: false,
    nhbs,
    icmsBasisPoints: settings.icmsBasisPoints,
    palletUnitCents: settings.palletUnitCents,
  });

  const chargeClient = await upsertChargeClient(client, payload.clientName);
  const wasIssued = Boolean(previous.issued);
  const issuedAt = payload.issued
    ? wasIssued
      ? (previous.issued_at as string | null) ?? new Date().toISOString()
      : new Date().toISOString()
    : null;

  const { error } = await client
    .from("charges")
    .update({
      client_id: chargeClient.id,
      client_name: chargeClient.name,
      nf_text: payload.nfText.trim(),
      nhb_text: nhbs.map((item) => item.nhb).join(", "),
      type: payload.type,
      ticket_text: payload.ticketText,
      total_cents: payload.totalCents,
      status: payload.status,
      issued: payload.issued,
      issued_at: issuedAt,
      icms_basis_points: settings.icmsBasisPoints,
      icms_cents: computation.icmsCents,
      total_with_icms_cents: computation.totalWithIcmsCents,
      collection_message: computation.collectionMessage,
      issuance_messages: computation.issuanceMessagesText,
      issuance_with_value_messages: computation.issuanceWithValueMessagesText,
      storage_days: computation.storageDays,
      vehicle: computation.vehicle,
    })
    .eq("id", chargeId);

  if (error) throw new Error(`Falha ao atualizar cobrança: ${error.message}`);

  await client.from("charge_nhbs").delete().eq("charge_id", chargeId);
  if (nhbs.length > 0) {
    await client.from("charge_nhbs").insert(
      nhbs.map((item, index) => ({
        charge_id: chargeId,
        position: index,
        nhb_code: item.nhb,
        ticket_text: item.ticketText,
        allocated_cents: computation.allocations[index]?.allocatedCents ?? 0,
        message_k: computation.allocations[index]?.messageK ?? "",
        message_l: computation.allocations[index]?.messageL ?? "",
      })),
    );
  }

  const changedFields: string[] = [];
  const comparable: Array<[string, unknown, unknown]> = [
    ["nf_text", previous.nf_text, payload.nfText.trim()],
    ["client_name", previous.client_name, chargeClient.name],
    ["type", previous.type, payload.type],
    ["ticket_text", previous.ticket_text, payload.ticketText],
    ["total_cents", previous.total_cents, payload.totalCents],
    ["status", previous.status, payload.status],
    ["issued", previous.issued, payload.issued],
  ];
  for (const [field, before, after] of comparable) {
    if (String(before ?? "") !== String(after ?? "")) changedFields.push(field);
  }

  const action = !wasIssued && payload.issued ? "emitida" : "atualizada";

  await client.from("charge_events").insert({
    charge_id: chargeId,
    user_id: userId,
    action,
    details: {
      changed_fields: changedFields,
      before: {
        status: previous.status,
        issued: previous.issued,
        total_cents: previous.total_cents,
      },
      after: {
        status: payload.status,
        issued: payload.issued,
        total_cents: payload.totalCents,
      },
    },
  });

  await logActivity(client, {
    userId,
    action: "charge.updated",
    entityType: "charge",
    entityId: chargeId,
    details: { changed_fields: changedFields },
  });
}

export async function deleteCharge(
  client: SupabaseClient,
  userId: string,
  chargeId: string,
): Promise<void> {
  // Log the deletion before removing
  await logActivity(client, {
    userId,
    action: "charge.deleted",
    entityType: "charge",
    entityId: chargeId,
    details: {},
  });

  // Delete charge (cascade will remove charge_nhbs and charge_events)
  const { error } = await client.from("charges").delete().eq("id", chargeId);

  if (error) {
    throw new Error(`Falha ao excluir cobrança: ${error.message}`);
  }
}
