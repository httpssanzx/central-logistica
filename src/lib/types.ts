export type AppRole = "admin" | "member";

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: AppRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ClientRow {
  id: string;
  name: string;
  name_normalized: string;
  uf: string | null;
  created_at: string;
}

export interface ChargeNhbRow {
  id: string;
  charge_id: string;
  position: number;
  nhb_code: string;
  ticket_text: string | null;
  color_legacy: string | null;
  allocated_cents: number;
  message_k: string;
  message_l: string;
}

export interface ChargeRow {
  id: string;
  client_id: string | null;
  client_name: string | null;
  nf_text: string;
  nhb_text: string;
  type: "paletizacao" | "descarga" | "diaria" | "pernoite" | "armazenagem";
  ticket_text: string;
  total_cents: number;
  status: "falta_cobrar" | "aprovado" | "cancelado";
  issued: boolean;
  issued_at: string | null;
  icms_basis_points: number;
  icms_cents: number;
  total_with_icms_cents: number;
  collection_message: string;
  issuance_messages: string;
  issuance_with_value_messages: string;
  storage_days: number | null;
  vehicle: string | null;
  legacy_sheet: string | null;
  legacy_row: number | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  charge_nhbs?: ChargeNhbRow[];
}

export interface ChargeEventRow {
  id: number;
  charge_id: string;
  user_id: string | null;
  action: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface DocumentRow {
  id: string;
  drive_file_id: string;
  drive_folder_id: string | null;
  storage_path: string | null;
  name: string;
  mime_type: string;
  size_bytes: number | null;
  checksum: string | null;
  category: "nfd" | "importacao" | "comprovante" | "outro";
  folder_kind: string;
  drive_created_at: string | null;
  drive_modified_at: string | null;
  web_view_link: string | null;
  related_charge_id: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

export type NfdStatus =
  | "aguardando"
  | "processando"
  | "processado"
  | "revisao"
  | "falhou"
  | "duplicado";

export interface NfdRow {
  id: string;
  document_id: string;
  segment: "bettanin_superpro" | "sanremo_ordene";
  normalized_nfd: string | null;
  nfd_number: string | null;
  issue_date: string | null;
  value_cents: number | null;
  client_id: string | null;
  client_name: string | null;
  uf: string | null;
  nfo_number: string | null;
  occurrence: string | null;
  status: NfdStatus;
  duplicate_of: string | null;
  extraction_source: string | null;
  raw_text: string | null;
  review_notes: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  processed_at: string | null;
  custom_status: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  document?: DocumentRow | null;
}

export interface NfdEventRow {
  id: number;
  nfd_id: string;
  job_id: string | null;
  status: string;
  message: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface JobRow {
  id: string;
  type: string;
  dedupe_key: string | null;
  status: "pending" | "running" | "done" | "failed";
  payload: Record<string, unknown>;
  priority: number;
  attempts: number;
  max_attempts: number;
  available_at: string;
  locked_at: string | null;
  locked_by: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
}

export interface BoSiglaRow {
  id: string;
  sigla: string;
  description: string;
  active: boolean;
  created_at: string;
  updated_at: string;
  bo_recipients?: BoRecipientRow[];
}

export interface BoRecipientRow {
  id: string;
  sigla_id: string;
  email: string;
  name: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ImportBatchRow {
  id: string;
  file_name: string;
  drive_file_id: string | null;
  mime_type: string | null;
  kind: string;
  status: "preview" | "importing" | "imported" | "failed";
  total_rows: number;
  valid_rows: number;
  invalid_rows: number;
  imported_rows: number;
  metadata: Record<string, unknown>;
  created_by: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface ImportRow {
  id: number;
  batch_id: string;
  row_number: number;
  raw: Record<string, unknown>;
  mapped: Record<string, unknown>;
  status: "valid" | "invalid" | "duplicate" | "imported";
  errors: Array<{ field?: string; message: string }>;
  created_at: string;
}

export interface ActivityLogRow {
  id: number;
  user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}
