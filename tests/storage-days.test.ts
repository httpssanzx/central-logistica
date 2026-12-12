import { describe, expect, it } from "vitest";
import { calcularDiasArmazenagem } from "@/lib/core/storage-days";

const hoje = new Date("2026-06-15T12:00:00Z");

describe("dias de armazenagem", () => {
  it("calcula intervalo no mesmo mês", () => {
    expect(calcularDiasArmazenagem("01/03 a 05/03", hoje)).toBe(4);
  });

  it("considera virada de ano quando o mês final é menor", () => {
    expect(calcularDiasArmazenagem("28/12 a 02/01", hoje)).toBe(5);
  });

  it("respeita anos explícitos", () => {
    expect(calcularDiasArmazenagem("10/03/2025 a 12/03/2025", hoje)).toBe(2);
  });

  it("aceita 'até' e hífen", () => {
    expect(calcularDiasArmazenagem("01/04 até 03/04", hoje)).toBe(2);
    expect(calcularDiasArmazenagem("01/04 - 03/04", hoje)).toBe(2);
  });

  it("retorna null para texto inválido ou intervalo invertido", () => {
    expect(calcularDiasArmazenagem("sem datas", hoje)).toBeNull();
    expect(calcularDiasArmazenagem("10/03 a 01/03", hoje)).toBeNull();
    expect(calcularDiasArmazenagem("", hoje)).toBeNull();
  });
});
