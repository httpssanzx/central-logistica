/**
 * Cálculo de dias de armazenagem.
 * Regra original: interpreta "DD/MM a DD/MM" (anos opcionais), assume o ano corrente
 * e considera virada de ano quando o mês final é menor que o inicial.
 * Melhoria segura: se os anos forem informados, eles são respeitados.
 */
export function calcularDiasArmazenagem(
  textoIntervalo: string | null | undefined,
  hoje: Date = new Date(),
  timeZone = "America/Sao_Paulo",
): number | null {
  if (!textoIntervalo) return null;

  const match = String(textoIntervalo).match(
    /(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s*(?:a|até|-)\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/i,
  );
  if (!match) return null;

  const diaIni = parseInt(match[1], 10);
  const mesIni = parseInt(match[2], 10) - 1;
  const diaFim = parseInt(match[4], 10);
  const mesFim = parseInt(match[5], 10) - 1;

  const anoBase = getYearInTimeZone(hoje, timeZone);

  let anoIni = match[3] ? normalizeYear(match[3]) : anoBase;
  let anoFim = match[6] ? normalizeYear(match[6]) : anoIni;

  if (!match[3] && !match[6] && mesFim < mesIni) {
    anoFim = anoIni + 1;
  }

  const utcIni = Date.UTC(anoIni, mesIni, diaIni);
  const utcFim = Date.UTC(anoFim, mesFim, diaFim);

  if (!Number.isFinite(utcIni) || !Number.isFinite(utcFim)) return null;

  const diffDias = Math.round((utcFim - utcIni) / 86400000);
  return diffDias >= 0 ? diffDias : null;
}

function normalizeYear(value: string): number {
  const year = parseInt(value, 10);
  if (year < 100) return 2000 + year;
  return year;
}

function getYearInTimeZone(date: Date, timeZone: string): number {
  try {
    const formatted = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
    }).format(date);
    return parseInt(formatted, 10);
  } catch {
    return date.getFullYear();
  }
}
