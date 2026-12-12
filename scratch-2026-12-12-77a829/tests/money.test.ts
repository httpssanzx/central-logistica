import { describe, expect, it } from "vitest";
import {
  applyBasisPoints,
  applyIcms,
  formatCents,
  formatCentsOriginal,
  parseMoneyToCents,
  splitCents,
  sumCents,
} from "@/lib/core/money";

describe("money", () => {
  it("formata centavos no padrão das mensagens originais (sem milhar)", () => {
    expect(formatCentsOriginal(123456)).toBe("R$ 1234,56");
    expect(formatCentsOriginal(5)).toBe("R$ 0,05");
    expect(formatCentsOriginal(100000)).toBe("R$ 1000,00");
  });

  it("formata centavos para a interface com milhar", () => {
    expect(formatCents(123456)).toBe("R$ 1.234,56");
    expect(formatCents(5)).toBe("R$ 0,05");
    expect(formatCents(-500)).toBe("-R$ 5,00");
  });

  it("converte entradas brasileiras em centavos", () => {
    expect(parseMoneyToCents("R$ 1.234,56")).toBe(123456);
    expect(parseMoneyToCents("1234,56")).toBe(123456);
    expect(parseMoneyToCents("1234.56")).toBe(123456);
    expect(parseMoneyToCents("1.234")).toBe(123400);
    expect(parseMoneyToCents("45")).toBe(4500);
    expect(parseMoneyToCents(45)).toBe(4500);
    expect(parseMoneyToCents("")).toBeNull();
    expect(parseMoneyToCents("abc")).toBeNull();
  });

  it("aplica 12% de ICMS com arredondamento em centavos", () => {
    expect(applyIcms(10000)).toBe(1200);
    expect(applyIcms(2199)).toBe(264);
    expect(applyIcms(4500)).toBe(540);
    expect(applyBasisPoints(10000, 1200)).toBe(1200);
  });

  it("divide centavos preservando o total", () => {
    expect(splitCents(10000, 3)).toEqual([3333, 3333, 3334]);
    expect(sumCents(splitCents(10000, 3))).toBe(10000);
    expect(splitCents(101, 4)).toEqual([25, 25, 25, 26]);
    expect(splitCents(12345, 7).reduce((a, b) => a + b, 0)).toBe(12345);
    expect(splitCents(0, 3)).toEqual([0, 0, 0]);
  });
});
