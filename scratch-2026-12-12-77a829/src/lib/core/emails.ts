/**
 * Módulo de e-mails de B.O.
 * O documento original com as regras não foi localizado na máquina do usuário;
 * implementamos as operações descritas no prompt (normalização, validação,
 * múltiplos destinatários por sigla e tratamento de siglas desconhecidas),
 * mantendo siglas e destinatários administráveis no banco.
 */

export function normalizeSigla(input: string | null | undefined): string {
  if (!input) return "";
  return String(input)
    .normalize("NFKC")
    .trim()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s+/g, " ")
    .toUpperCase();
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(input: string | null | undefined): string {
  if (!input) return "";
  return String(input).trim().toLowerCase().replace(/^mailto:/, "");
}

export function isValidEmail(input: string | null | undefined): boolean {
  const email = normalizeEmail(input);
  return email.length <= 254 && EMAIL_REGEX.test(email);
}

/** Separa uma lista de e-mails por vírgula, ponto e vírgula, espaço ou quebra de linha. */
export function parseEmailList(input: string | null | undefined): string[] {
  if (!input) return [];
  return String(input)
    .split(/[\s,;]+/)
    .map(normalizeEmail)
    .filter(Boolean);
}

export interface NormalizedEmailList {
  valid: string[];
  invalid: string[];
  duplicates: string[];
}

/** Normaliza e valida uma lista, removendo duplicados e relatando inválidos. */
export function normalizeEmailList(input: string | null | undefined): NormalizedEmailList {
  const raw = String(input ?? "")
    .split(/[\s,;]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  const seen = new Set<string>();
  const valid: string[] = [];
  const invalid: string[] = [];
  const duplicates: string[] = [];

  for (const item of raw) {
    const email = normalizeEmail(item);
    if (!isValidEmail(email)) {
      invalid.push(item);
      continue;
    }
    if (seen.has(email)) {
      duplicates.push(email);
      continue;
    }
    seen.add(email);
    valid.push(email);
  }

  return { valid, invalid, duplicates };
}

export interface RecipientRow {
  id: string;
  sigla: string;
  email: string;
  name: string | null;
  active: boolean;
}

export interface SiglaLookupResult {
  sigla: string;
  known: boolean;
  recipients: RecipientRow[];
  invalidEmails: string[];
}

/**
 * Consulta destinatários por sigla, tolerando grafias ("sp", " SP ", "s.p.").
 * Siglas desconhecidas retornam known=false sem inventar destinatários.
 */
export function lookupRecipients(
  siglaInput: string,
  rows: RecipientRow[],
): SiglaLookupResult {
  const sigla = normalizeSigla(siglaInput);
  if (!sigla) return { sigla: "", known: false, recipients: [], invalidEmails: [] };

  const bySigla = rows.filter((row) => normalizeSigla(row.sigla) === sigla);
  const active = bySigla.filter((row) => row.active);
  const recipients: RecipientRow[] = [];
  const invalidEmails: string[] = [];
  const seen = new Set<string>();

  for (const row of active) {
    const email = normalizeEmail(row.email);
    if (!isValidEmail(email)) {
      invalidEmails.push(row.email);
      continue;
    }
    if (!seen.has(email)) {
      seen.add(email);
      recipients.push({ ...row, email });
    }
  }

  return {
    sigla,
    known: bySigla.length > 0,
    recipients,
    invalidEmails,
  };
}
