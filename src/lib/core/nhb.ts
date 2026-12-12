/** Normalização de NHB — mesma regra do Apps Script original. */
export function normalizeNhb(input: string | null | undefined): string {
  if (!input) return "";
  return String(input)
    .replace(/-/g, "")
    .replace(/NHB(?=\d)/gi, "NHB ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extrai NHBs de um texto livre (ex.: "NHB123 NHB-456, NHB 789").
 * Retorna normalizados, sem duplicatas, na ordem de aparição.
 */
export function extractNhbsFromText(input: string | null | undefined): string[] {
  if (!input) return [];
  const matches = String(input).match(/NHB[\s-]*\d+(?:[-\s]*\d+)*/gi) ?? [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const match of matches) {
    const normalized = normalizeNhb(match);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      result.push(normalized);
    }
  }
  return result;
}

export function formatNhbList(nhbs: string[]): string {
  return nhbs.map(normalizeNhb).filter(Boolean).join(", ");
}

/** Separa a lista de NFs exatamente como o script: split(/[\s,]+/). */
export function parseNfList(input: string | null | undefined): string[] {
  if (!input) return [];
  return String(input).split(/[\s,]+/).filter(Boolean);
}
