import { z } from "zod";

export const chargePayloadSchema = z.object({
  nfText: z.string().trim().min(1, "Informe ao menos uma NF.").max(500),
  clientName: z.string().trim().max(300).optional().nullable(),
  type: z.enum(["paletizacao", "descarga", "diaria", "pernoite", "armazenagem"]),
  ticketText: z.string().trim().min(1, "Informe o ticket ou período.").max(2000),
  totalCents: z.number().int().min(1, "Valor deve ser maior que zero.").max(1_000_000_000),
  status: z.enum(["falta_cobrar", "aprovado", "cancelado"]),
  issued: z.boolean(),
  nhbs: z
    .array(
      z.object({
        nhb: z.string().trim().max(120),
        ticketText: z.string().trim().max(500).optional().nullable(),
      }),
    )
    .max(100)
    .default([]),
});

export type ChargeApiPayload = z.infer<typeof chargePayloadSchema>;
