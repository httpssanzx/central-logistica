import { describe, expect, it } from "vitest";
import {
  isValidEmail,
  lookupRecipients,
  normalizeEmail,
  normalizeEmailList,
  normalizeSigla,
  parseEmailList,
  type RecipientRow,
} from "@/lib/core/emails";

describe("e-mails de B.O.", () => {
  it("normaliza e valida endereços", () => {
    expect(normalizeEmail("  Fulano@Empresa.COM ")).toBe("fulano@empresa.com");
    expect(normalizeEmail("mailto:teste@x.com.br")).toBe("teste@x.com.br");
    expect(isValidEmail("a@b.com")).toBe(true);
    expect(isValidEmail("invalido@")).toBe(false);
    expect(isValidEmail("sem arroba.com")).toBe(false);
  });

  it("normaliza listas com múltiplos separadores", () => {
    const result = normalizeEmailList("A@x.com, b@x.com; a@x.com\ninvalido");
    expect(result.valid).toEqual(["a@x.com", "b@x.com"]);
    expect(result.duplicates).toEqual(["a@x.com"]);
    expect(result.invalid).toEqual(["invalido"]);
  });

  it("separa listas", () => {
    expect(parseEmailList("a@x.com, b@x.com")).toEqual(["a@x.com", "b@x.com"]);
  });

  it("normaliza siglas tolerando pontuação e caixa", () => {
    expect(normalizeSigla(" sp ")).toBe("SP");
    expect(normalizeSigla("s.p.")).toBe("SP");
    expect(normalizeSigla("Op. Especial")).toBe("OP ESPECIAL");
  });

  const rows: RecipientRow[] = [
    { id: "1", sigla: "SP", email: "sp1@empresa.com", name: "SP 1", active: true },
    { id: "2", sigla: "sp", email: "sp2@empresa.com", name: "SP 2", active: true },
    { id: "3", sigla: "SP", email: "sp1@empresa.com", name: "Duplicado", active: true },
    { id: "4", sigla: "SP", email: "inativo@empresa.com", name: "Inativo", active: false },
    { id: "5", sigla: "RJ", email: "invalido@", name: "Inválido", active: true },
  ];

  it("retorna múltiplos destinatários ativos, sem duplicidade", () => {
    const result = lookupRecipients("s.p.", rows);
    expect(result.known).toBe(true);
    expect(result.recipients.map((r) => r.email)).toEqual(["sp1@empresa.com", "sp2@empresa.com"]);
  });

  it("trata sigla desconhecida sem inventar destinatários", () => {
    const result = lookupRecipients("ZZ", rows);
    expect(result.known).toBe(false);
    expect(result.recipients).toEqual([]);
  });

  it("reporta e-mails inválidos", () => {
    const result = lookupRecipients("RJ", rows);
    expect(result.known).toBe(true);
    expect(result.recipients).toEqual([]);
    expect(result.invalidEmails).toEqual(["invalido@"]);
  });
});
