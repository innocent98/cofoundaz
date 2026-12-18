import { apiClient, ApiError } from './client';
import { toFinanceError, type FinanceError } from './finance';

// Finance spreadsheet import (API IMP-B, migration 0118). Shapes are copied from the live captures in
// cofoundaz-api/docs/fe-integration-guide-finance-import.md section 3 (fixtures in
// test/fixtures/finance/finance_import/). Everything is synchronous: no polling. Allowed for
// founder / team_member / accountant (D-FIN-IMP-7); other roles get 403.

interface Envelope<T> {
  data: T;
  meta?: unknown;
}

const unwrap = <T>(res: Envelope<T>): T => res.data;

// ---------------------------------------------------------------- limits (design section 7)

export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;
export const IMPORT_MAX_ROWS = 5000;
export const IMPORT_ACCEPT = '.csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// ---------------------------------------------------------------- types

export type ImportStatus = 'draft' | 'imported' | 'undone' | 'expired';
export type RowStatus = 'ok' | 'already_imported' | 'possible_duplicate' | 'matches_existing' | 'skipped' | 'error';
export const ROW_STATUSES: RowStatus[] = ['ok', 'possible_duplicate', 'matches_existing', 'already_imported', 'skipped', 'error'];
export type AmountMode = 'signed' | 'split' | 'typed';
export type DateOrder = 'dmy' | 'mdy';

export interface Person {
  id: string;
  name: string | null;
}

export interface ByStatus {
  ok: number;
  already_imported: number;
  possible_duplicate: number;
  matches_existing: number;
  skipped: number;
  error: number;
}

export interface ImportSummary {
  rows: number;
  added: number;
  by_status: ByStatus;
  date_order?: DateOrderInfo | null;
  empty_rows?: number;
  money_in_minor: number;
  money_out_minor: number;
  paystack_payouts?: number;
  duplicates_at_confirm?: number;
  /** Only after an undo. */
  removed_on_undo?: number;
}

export interface ImportBatch {
  id: string;
  status: ImportStatus;
  filename: string;
  file_kind: 'csv' | 'xlsx';
  size_bytes: number;
  file_retained: boolean;
  /** `[]` for a CSV. */
  sheets: { name: string; index: number; hidden?: boolean }[];
  sheet: string | null;
  header_row: number | null;
  account_label: string | null;
  profile: { id: string; label: string } | null;
  summary: ImportSummary | null;
  date_from: string | null;
  date_to: string | null;
  created_by: Person | null;
  created_at: string;
  draft_expires_at: string | null;
  imported_at: string | null;
  undo_until: string | null;
  undone_at: string | null;
  undone_by: Person | null;
  /** Only on GET /imports/{id}, confirm and undo of an imported batch. */
  undo?: { allowed: boolean; rows: number; recategorised_rows: number };
}

/** The mapping body (PUT /imports/{id}/mapping). Column numbers are 0-based; header_row is the 1-based file row. */
export interface ImportMapping {
  sheet?: string | null;
  header_row: number;
  date_column: number;
  date_order?: DateOrder | null;
  description_column: number;
  amount_mode: AmountMode;
  amount_column?: number | null;
  positive_is?: 'in' | 'out';
  in_column?: number | null;
  out_column?: number | null;
  type_column?: number | null;
  reference_column?: number | null;
  category_column?: number | null;
  account_label?: string | null;
}

/** `suggested_mapping` also carries `balance_column` (information only: never send it back). */
export type SuggestedMapping = Omit<ImportMapping, 'account_label'> & { balance_column?: number | null; header_row: number | null };

export interface DateOrderInfo {
  order: DateOrder;
  /** false: no date told day from month; the order is a guess. */
  decided: boolean;
  /** true: the column has both orders; those rows are errors. */
  mixed: boolean;
}

export interface ImportTotals {
  rows: number;
  empty_rows: number;
  /** Ticked rows: use this (not by_status) for the button and tiles. */
  to_import: number;
  money_in_minor: number;
  money_out_minor: number;
  paystack_payouts: number;
  date_from: string | null;
  date_to: string | null;
  /** Counts statuses, NOT ticks. */
  by_status: ByStatus;
}

export interface RowReason {
  code: string;
  text: string;
  transaction_id?: string;
}

export interface PreviewRow {
  row: number;
  status: RowStatus;
  include: boolean;
  can_toggle: boolean;
  reason: RowReason | null;
  warnings: { code: string; text: string }[];
  parsed: {
    date: string;
    description: string;
    reference: string | null;
    amount_minor: number;
    direction: 'in' | 'out';
    category: string | null;
    paystack_payout: boolean;
  } | null;
  raw: string[];
}

export interface SameFileImported {
  id: string;
  filename: string;
  account_label: string | null;
  imported_at: string;
}

/** Upload, mapping PUT and preview GET all return this shape. */
export interface ImportView {
  batch: ImportBatch;
  raw_head: { row: number; cells: string[] }[];
  header: string[] | null;
  suggested_mapping: SuggestedMapping | null;
  mapping: (ImportMapping & Record<string, unknown>) | null;
  same_file_imported: SameFileImported | null;
  date_order: DateOrderInfo | null;
  totals: ImportTotals | null;
  rows: PreviewRow[];
  next_cursor: string | null;
  preview_token: string | null;
}

export interface RowsPatchResult {
  batch: ImportBatch;
  totals: ImportTotals;
  preview_token: string;
}

export interface ImportProfile {
  id: string;
  label: string;
  account_label: string | null;
  mapping: Record<string, unknown>;
  last_used_at: string;
  created_at: string;
}

// ---------------------------------------------------------------- calls

const base = '/finance/imports';
const one = (id: string) => `${base}/${encodeURIComponent(id)}`;

/** multipart, one part named `file`. Content-Type is left to the browser. */
export async function uploadImport(file: File): Promise<ImportView> {
  const form = new FormData();
  form.append('file', file);
  return unwrap(await apiClient<Envelope<ImportView>>(base, { method: 'POST', body: form }));
}

export async function listImports(cursor: string | null = null, limit = 20): Promise<{ imports: ImportBatch[]; next_cursor: string | null }> {
  const sp = new URLSearchParams({ limit: String(limit) });
  if (cursor) sp.set('cursor', cursor);
  const d = unwrap(await apiClient<Envelope<{ imports?: ImportBatch[]; next_cursor?: string | null }>>(`${base}?${sp.toString()}`));
  // A body without the list (a proxy page, a stub) must not take the whole Integrations page down.
  return { imports: Array.isArray(d?.imports) ? d.imports : [], next_cursor: d?.next_cursor ?? null };
}

export async function getImport(id: string): Promise<ImportBatch> {
  return unwrap(await apiClient<Envelope<ImportBatch>>(one(id)));
}

/** Drafts only (a confirmed batch is 409 IMPORT_ALREADY_CONFIRMED; an expired or discarded one 404). */
export async function getImportPreview(id: string, status: RowStatus | null = null, cursor: string | null = null): Promise<ImportView> {
  const sp = new URLSearchParams();
  if (status) sp.set('status', status);
  if (cursor) sp.set('cursor', cursor);
  const q = sp.toString();
  return unwrap(await apiClient<Envelope<ImportView>>(`${one(id)}/preview${q ? `?${q}` : ''}`));
}

/** Clears the founder's ticks (row numbers mean other things under another mapping). */
export async function setImportMapping(id: string, mapping: ImportMapping): Promise<ImportView> {
  return unwrap(
    await apiClient<Envelope<ImportView>>(`${one(id)}/mapping`, { method: 'PUT', body: JSON.stringify(mapping) }),
  );
}

/**
 * Shows another sheet of an XLSX without a mapping (added by API PR 289). Clears the mapping, account label and
 * ticks: the response's `mapping` and `preview_token` are null until the columns are set again.
 */
export async function setImportSheet(id: string, sheet: string): Promise<ImportView> {
  return unwrap(
    await apiClient<Envelope<ImportView>>(`${one(id)}/sheet`, { method: 'PUT', body: JSON.stringify({ sheet }) }),
  );
}

/** Returns a NEW preview_token: the old one is stale from now on. */
export async function setImportRows(id: string, change: { include?: number[]; exclude?: number[] }): Promise<RowsPatchResult> {
  return unwrap(
    await apiClient<Envelope<RowsPatchResult>>(`${one(id)}/rows`, {
      method: 'PATCH',
      body: JSON.stringify({ include: change.include ?? [], exclude: change.exclude ?? [] }),
    }),
  );
}

export async function confirmImport(id: string, previewToken: string, rememberLayout: boolean): Promise<ImportBatch> {
  return unwrap(
    await apiClient<Envelope<ImportBatch>>(`${one(id)}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ preview_token: previewToken, remember_layout: rememberLayout }),
    }),
  );
}

export async function undoImport(id: string): Promise<ImportBatch> {
  return unwrap(await apiClient<Envelope<ImportBatch>>(`${one(id)}/undo`, { method: 'POST' }));
}

/** Drafts only; the batch and its file are gone afterwards (404). */
export async function discardImport(id: string): Promise<void> {
  await apiClient<Envelope<{ deleted: boolean }>>(one(id), { method: 'DELETE' });
}

export async function listImportProfiles(): Promise<ImportProfile[]> {
  const d = unwrap(await apiClient<Envelope<{ profiles?: ImportProfile[] }>>('/finance/import-profiles'));
  return Array.isArray(d?.profiles) ? d.profiles : [];
}

export async function deleteImportProfile(id: string): Promise<void> {
  await apiClient<Envelope<{ deleted: boolean }>>(`/finance/import-profiles/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

// ---------------------------------------------------------------- errors

/** Our own 5 MB check, in the API's words (IMPORT_FILE_TOO_LARGE). */
export const TOO_LARGE_MESSAGE =
  'File is too large. The file must be 5 MB or smaller. Split it into smaller files (for example one per quarter) and upload each.';

/**
 * A 413 from the edge (nginx), not the app: the edge limit may be lower than 5 MB on an environment, so this does not
 * promise a size.
 */
export const EDGE_TOO_LARGE_MESSAGE =
  'File is too large to upload. Split it into smaller files (for example one per quarter) and upload each.';

/** fetch threw (no response): on an upload this is often an edge refusal without CORS headers. */
export const UPLOAD_NETWORK_MESSAGE =
  "The upload didn't go through. If the file is large, split it into smaller files (for example one per quarter); otherwise check your connection and try again.";

export interface ImportError extends FinanceError {
  /** IMPORT_TOO_MANY_ROWS: at the top level of `error`, not in field_errors. */
  rows?: number;
  maxRows?: number;
}

/**
 * The API's own message for every IMPORT_* code. A 413 from the edge (nginx) may be HTML or the edge's own
 * JSON (PAYLOAD_TOO_LARGE): both become one plain "File is too large" message, never raw HTML.
 */
export function toImportError(err: unknown, fallback = 'Something went wrong. Try again.'): ImportError {
  if (err instanceof ApiError && err.status === 413) {
    return { status: 413, code: 'IMPORT_FILE_TOO_LARGE', message: EDGE_TOO_LARGE_MESSAGE, fieldErrors: {}, forbidden: false };
  }
  const fe: ImportError = toFinanceError(err, fallback);
  // A proxy or gateway page (HTML/text) has no `error` envelope, so toFinanceError already shows `fallback`.
  if (err instanceof ApiError) {
    const e = (err.data as { error?: { rows?: unknown; max_rows?: unknown } } | null)?.error;
    if (e && typeof e.rows === 'number') fe.rows = e.rows;
    if (e && typeof e.max_rows === 'number') fe.maxRows = e.max_rows;
  }
  return fe;
}
