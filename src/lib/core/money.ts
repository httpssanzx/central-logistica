/**
 * Utilitários monetários — todos os valores são tratados em centavos inteiros.
 * A formatação das mensagens replica exatamente o Apps Script original:
 * "R$ " + valor com 2 casas e vírgula, SEM separador de milhar.
 */

export function formatCentsOriginal(cents: number): string {
  const value = Math.round(cents);
  const reais = Math.trunc(value / 100);
  const centavos = Math.abs(value % 100)
    .toString()
    .padStart(2, "0");
  return `R$ ${reais},${centavos}`;
}

/** Formatação de interface, com separador de milhar: R$ 1.234,56 */
export function formatCents(cents: number): string {
  const value = Math.round(cents);
  const negative = value < 0;
  const abs = Math.abs(value);
  const reais = Math.trunc(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const centavos = (abs % 100).toString().padStart(2, "0");
  return `${negative ? "-" : ""}R$ ${reais},${centavos}`;
}

/**
 * Converte entrada humana em centavos.
 * Aceita "1.234,56", "1234,56", "1234.56", "R$ 1234", números.
 */
export function parseMoneyToCents(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === "number") {
    if (!Number.isFinite(input)) return null;
    return Math.round(input * 100);
  }

  let raw = input.trim();
  if (!raw) return null;
  raw = raw.replace(/R\$\s?/gi, "").replace(/\s/g, "");
  const negative = raw.startsWith("-");
  raw = raw.replace(/-/g, "");

  let normalized: string;
  const hasComma = raw.includes(",");
  const hasDot = raw.includes(".");

  if (hasComma) {
    // Formato brasileiro: ponto é milhar, vírgula é decimal.
    normalized = raw.replace(/\./g, "").replace(",", ".");
  } else if (hasDot) {
    const parts = raw.split(".");
    const last = parts[parts.length - 1];
    if (parts.length > 2 || last.length === 3) {
      // 1.234 ou 1.234.567 => milhar
      normalized = raw.replace(/\./g, "");
    } else {
      normalized = raw;
    }
  } else {
    normalized = raw;
  }

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const [, inteiro, dec = ""] = normalized.match(/^(\d+)(?:\.(\d{1,2}))?$/)!;
  const cents = Number(inteiro) * 100 + Number(dec.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents)) return null;
  return negative ? -cents : cents;
}

/** Aplica um percentual em pontos-base (1200 = 12%) com arredondamento half-up. */
export function applyBasisPoints(cents: number, basisPoints: number): number {
  return Math.round((cents * basisPoints) / 10000);
}

export function applyIcms(cents: number, percent = 12): number {
  return applyBasisPoints(cents, Math.round(percent * 100));
}

/** Divisão inteira que preserva o total: as últimas `count` partes recebem +1 centavo. */
export function splitCents(totalCents: number, count: number): number[] {
  if (!Number.isInteger(count) || count <= 0) return [];
  const total = Math.round(totalCents);
  const sign = total < 0 ? -1 : 1;
  const abs = Math.abs(total);
  const base = Math.floor(abs / count);
  const remainder = abs % count;
  return Array.from({ length: count }, (_, i) =>
    sign * (base + (i >= count - remainder ? 1 : 0)),
  );
}

export function sumCents(values: number[]): number {
  return values.reduce((acc, value) => acc + Math.round(value), 0);
}
