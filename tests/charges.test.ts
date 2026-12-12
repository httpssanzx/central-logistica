import { describe, expect, it } from "vitest";
import { computeCharge, validateChargeInput } from "@/lib/core/charges";
import { normalizeNhb } from "@/lib/core/nhb";

const base = {
  status: "falta_cobrar" as const,
  issued: false,
  nhbs: [],
};

describe("normalização de NHB", () => {
  it("replica a regra do script", () => {
    expect(normalizeNhb("NHB123-456")).toBe("NHB 123456");
    expect(normalizeNhb("nhb 123")).toBe("nhb 123");
    expect(normalizeNhb("  NHB  123  ")).toBe("NHB 123");
  });
});

describe("mensagem de cobrança (coluna J)", () => {
  it("descarga", () => {
    const result = computeCharge({
      ...base,
      nfText: "123",
      totalCents: 10000,
      type: "descarga",
      ticketText: "10/03",
    });
    expect(result.collectionMessage).toBe(
      "Solicito reembolso de descarga. NF 123. R$ 100,00 + 12% ICMS = R$ 112,00.",
    );
  });

  it("paletização calcula quantidade de pallets", () => {
    const result = computeCharge({
      ...base,
      nfText: "45",
      totalCents: 9000,
      type: "paletizacao",
      ticketText: "10/03",
    });
    expect(result.collectionMessage).toBe(
      "Solicito reembolso de paletização. NF 45. 2 pallets x R$ 45,00 = R$ 90,00 + 12% ICMS = R$ 100,80.",
    );
  });

  it("diária identifica veículo pelo valor", () => {
    expect(
      computeCharge({ ...base, nfText: "1", totalCents: 55000, type: "diaria", ticketText: "10/03" })
        .collectionMessage,
    ).toBe("Solicito diária de veículo 3/4. R$ 550,00 + 12% ICMS = R$ 616,00. NF 1");
    expect(
      computeCharge({ ...base, nfText: "1", totalCents: 160000, type: "diaria", ticketText: "10/03" })
        .vehicle,
    ).toBe("Carreta");
  });

  it("estadia usa tabela específica quando ticket contém >6h", () => {
    const result = computeCharge({
      ...base,
      nfText: "1",
      totalCents: 90000,
      type: "diaria",
      ticketText: "Ticket 10/03 >6h",
    });
    expect(result.collectionMessage).toBe(
      "Solicito estadia de veículo 3/4. R$ 900,00 + 12% ICMS = R$ 1008,00. NF 1",
    );
  });

  it("diária sem valor conhecido não inventa veículo", () => {
    const result = computeCharge({
      ...base,
      nfText: "1",
      totalCents: 12345,
      type: "diaria",
      ticketText: "10/03",
    });
    expect(result.vehicle).toBeNull();
    expect(result.collectionMessage).toBe(
      "Solicito diária de veículo. R$ 123,45 + 12% ICMS = R$ 138,26. NF 1",
    );
  });

  it("pernoite", () => {
    const result = computeCharge({
      ...base,
      nfText: "99",
      totalCents: 5000,
      type: "pernoite",
      ticketText: "10/03",
    });
    expect(result.collectionMessage).toBe(
      "Solicito adicional noturno de 50% do valor do frete original, pois veículo ficou por mais de 2h fora do horário comercial no local. R$ 50,00 + 12% ICMS = R$ 56,00. NF 99",
    );
  });

  it("armazenagem inclui dias calculados", () => {
    const result = computeCharge({
      ...base,
      nfText: "77, 78",
      totalCents: 123456,
      type: "armazenagem",
      ticketText: "01/03 a 05/03",
      today: new Date("2026-06-01T12:00:00Z"),
    });
    expect(result.storageDays).toBe(4);
    expect(result.collectionMessage).toBe(
      "Solicito ticket referente ao custo de armazenagem da Rateado entre as NFs 77, 78, " +
        "que permaneceu armazenada nas dependências do depósito no período de 01/03 a 05/03, " +
        "totalizando 4 dias. Valor total do custo: R$ 1234,56 + 12% ICMS = R$ 1382,71.",
    );
  });

  it("rateia NFs na mensagem de cobrança", () => {
    const result = computeCharge({
      ...base,
      nfText: "10 11",
      totalCents: 1000,
      type: "descarga",
      ticketText: "x",
    });
    expect(result.collectionMessage).toContain("Rateado entre as NFs 10 11");
  });
});

describe("mensagens de emissão (colunas K e L)", () => {
  const approved = {
    nfText: "1000, 1001",
    totalCents: 10000,
    type: "descarga" as const,
    ticketText: "ticket global",
    status: "aprovado" as const,
    issued: false,
  };

  it("não gera mensagens quando não está aprovado ou já foi emitido", () => {
    expect(
      computeCharge({ ...approved, status: "falta_cobrar", nhbs: [{ nhb: "NHB 1" }] }).allocations,
    ).toHaveLength(0);
    expect(
      computeCharge({ ...approved, issued: true, nhbs: [{ nhb: "NHB 1" }] }).allocations,
    ).toHaveLength(0);
  });

  it("divide valores entre NHBs preservando centavos", () => {
    const result = computeCharge({
      ...approved,
      nhbs: [
        { nhb: "NHB 1", ticketText: "01/03" },
        { nhb: "NHB 2", ticketText: "02/03" },
        { nhb: "NHB 3", ticketText: "03/03" },
      ],
    });
    expect(result.allocations.map((a) => a.allocatedCents)).toEqual([3333, 3333, 3334]);
    expect(result.allocations.reduce((a, b) => a + b.allocatedCents, 0)).toBe(10000);
    expect(result.allocations[0].messageK).toBe(
      "NHB 1\nTicket descarga 01/03. Rateado entre as NFs 1000, 1001",
    );
    expect(result.allocations[0].messageL).toBe(
      "NHB 1 - R$ 33,33\nTicket descarga 01/03. Rateado entre as NFs 1000, 1001",
    );
    expect(result.allocations[2].messageL).toContain("R$ 33,34");
  });

  it("usa texto 'Referente as nfs' com múltiplas NFs e um NHB", () => {
    const result = computeCharge({ ...approved, nhbs: [{ nhb: "NHB 9" }] });
    expect(result.allocations[0].messageK).toContain("Referente as nfs 1000, 1001");
  });

  it("usa texto 'Referente a NF' com uma NF e um NHB", () => {
    const result = computeCharge({
      ...approved,
      nfText: "500",
      nhbs: [{ nhb: "NHB 9" }],
    });
    expect(result.allocations[0].messageK).toBe(
      "NHB 9\nTicket descarga ticket global. Referente a NF 500",
    );
  });

  it("associa tickets globais por índice quando não há associação explícita", () => {
    const result = computeCharge({
      ...approved,
      ticketText: "10/03 | 11/03",
      nhbs: [{ nhb: "NHB A" }, { nhb: "NHB B" }],
    });
    expect(result.allocations[0].ticket).toBe("10/03");
    expect(result.allocations[1].ticket).toBe("11/03");
  });
});

describe("validação", () => {
  it("reporta campos obrigatórios", () => {
    const issues = validateChargeInput({
      nfText: "",
      totalCents: null,
      type: "x",
      ticketText: "",
      status: "x",
      nhbs: [{ nhb: "" }],
    });
    expect(issues.length).toBeGreaterThanOrEqual(5);
  });
});
