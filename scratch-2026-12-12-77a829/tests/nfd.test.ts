import { describe, expect, it } from "vitest";
import {
  classifyNfdGroup,
  extractNfdData,
  extractNfdNumber,
  normalizeNfdNumber,
  validateNfdExtraction,
} from "@/lib/core/nfd";

const layoutA = `DANFE
DOCUMENTO AUXILIAR DA NOTA FISCAL ELETRÔNICA
Nº. 000160.774
SÉRIE 1
DATA DA EMISSÃO 05/03/2026
HORA DE SAÍDA 12:00
IDENTIFICAÇÃO DO EMITENTE
SANREMO TRANSPORTES LTDA RUA DAS FLORES 100 CURITIBA - PR
DANFE
NATUREZA DA OPERAÇÃO
VALOR TOTAL DA NOTA
R$ 1.234,56
NFe Ref.: NF-e referenciada
número: 000987654
INFORMAÇÕES COMPLEMENTARES
Motivo: Devolução de mercadoria
Impresso pelo Sistema
`;

const layoutB = `DANFE
INDICADA AO LADO:
Nº
123
SÉRIE 1
SUPERPRO DISTRIBUIDORA LTDA
JOINVILLE SC
DATA DE EMISSÃO 10/04/2026
TOTAL DOS PRODUTOS E TOTAL DA NOTA
R$ 5.000,00
Ref. NF: 000555
`;

const layoutC = `DOCUMENTO
N 0755
RECEBI(EMOS) DE
BETTANIN S.A. - RODOVIA BR 101, 500 - PR
IDENTIFICAÇÃO
DATA DA EMISSÃO 31/01/2026
VALOR TOTAL DA NOTA R$ 950,00
NFe Ref.: NFe
número: 123456
`;

describe("extração de NFD", () => {
  it("normaliza número com pontos e zeros à esquerda", () => {
    expect(normalizeNfdNumber("000160.774")).toBe("160774");
    expect(normalizeNfdNumber("0000")).toBe("");
  });

  it("extrai dados do layout A", () => {
    const data = extractNfdData(layoutA);
    expect(data.nfd).toBe("160774");
    expect(data.issueDate).toBe("05/03/2026");
    expect(data.valueCents).toBe(123456);
    expect(data.client).toBe("SANREMO TRANSPORTES LTDA");
    expect(data.uf).toBe("PR");
    expect(data.nfo).toBe("987654");
    expect(data.occurrence).toBe("Devolução de mercadoria");
    expect(validateNfdExtraction(data).needsReview).toBe(false);
  });

  it("extrai dados do layout B", () => {
    const data = extractNfdData(layoutB);
    expect(data.nfd).toBe("123");
    expect(data.issueDate).toBe("10/04/2026");
    expect(data.valueCents).toBe(500000);
    expect(data.client).toBe("SUPERPRO DISTRIBUIDORA LTDA");
    expect(data.uf).toBe("SC");
    expect(data.nfo).toBe("555");
  });

  it("extrai dados do layout C", () => {
    const data = extractNfdData(layoutC);
    expect(data.issueDate).toBe("31/01/2026");
    expect(data.valueCents).toBe(95000);
    expect(data.client).toBe("BETTANIN S.A.");
    expect(data.uf).toBe("PR");
  });

  it("sinaliza revisão quando campos críticos faltam", () => {
    const data = extractNfdData("texto sem dados");
    expect(data.nfd).toBe("");
    const validation = validateNfdExtraction(data);
    expect(validation.needsReview).toBe(true);
    expect(validation.missingFields).toEqual(["nfd", "issueDate", "valueCents", "client"]);
  });

  it("não confunde NFD com NFO", () => {
    const text = "Nº 00123\nRef. NF: 999\n";
    expect(extractNfdNumber(text)).toBe("123");
  });

  it("classifica o grupo pelo nome do arquivo", () => {
    expect(classifyNfdGroup("NFD160774 - Bettanin.pdf")).toBe("bettanin_superpro");
    expect(classifyNfdGroup("pedido superpro.pdf")).toBe("bettanin_superpro");
    expect(classifyNfdGroup("NFD sanremo 10.pdf")).toBe("sanremo_ordene");
    expect(classifyNfdGroup("NFD 10 - Ordene.pdf")).toBe("sanremo_ordene");
    expect(classifyNfdGroup("documento.pdf")).toBeNull();
  });
});
