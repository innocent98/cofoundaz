import {
  IMPORT_MAX_BYTES,
  TOO_LARGE_MESSAGE,
  type AmountMode,
  type DateOrder,
  type ImportBatch,
  type ImportMapping,
  type ImportView,
  type RowStatus,
} from '@/lib/api/finance-import';

// Pure helpers for the spreadsheet import flow (Columns, Review, history). No React here so they are
// unit-tested against the captured bodies in test/fixtures/finance/finance_import/.

export interface MappingForm {
  sheet: string | null;
  header_row: number | null;
  date_column: number | null;
  /** 'auto' leaves the choice to the column (the key is omitted). */
  date_order: 'auto' | DateOrder;
  description_column: number | null;
  amount_mode: AmountMode;
  amount_column: number | null;
  positive_is: 'in' | 'out';
  in_column: number | null;
  out_column: number | null;
  type_column: number | null;
  reference_column: number | null;
  category_column: number | null;
  account_label: string;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) ? v : null);

/** The saved mapping when there is one (remembered layout or an earlier Columns step), else the suggestion. */
export function formFromView(view: ImportView): MappingForm {
  const src = (view.mapping ?? view.suggested_mapping ?? {}) as Record<string, unknown>;
  const mode = src.amount_mode;
  const order = src.date_order;
  return {
    sheet: (typeof src.sheet === 'string' ? src.sheet : null) ?? view.batch.sheet,
    header_row: num(src.header_row) ?? view.batch.header_row,
    date_column: num(src.date_column),
    date_order: order === 'dmy' || order === 'mdy' ? order : 'auto',
    description_column: num(src.description_column),
    amount_mode: mode === 'split' || mode === 'typed' ? mode : 'signed',
    amount_column: num(src.amount_column),
    positive_is: src.positive_is === 'out' ? 'out' : 'in',
    in_column: num(src.in_column),
    out_column: num(src.out_column),
    type_column: num(src.type_column),
    reference_column: num(src.reference_column),
    category_column: num(src.category_column),
    account_label: typeof src.account_label === 'string' ? src.account_label : (view.batch.account_label ?? ''),
  };
}

export type FormErrors = Partial<Record<keyof MappingForm, string>>;

type ColumnKey =
  | 'date_column'
  | 'description_column'
  | 'amount_column'
  | 'in_column'
  | 'out_column'
  | 'type_column'
  | 'reference_column'
  | 'category_column';

/** The columns this amount shape uses (the others are not sent). */
function activeColumns(form: MappingForm): ColumnKey[] {
  const amount =
    form.amount_mode === 'signed'
      ? (['amount_column'] as const)
      : form.amount_mode === 'split'
        ? (['in_column', 'out_column'] as const)
        : (['amount_column', 'type_column'] as const);
  return ['date_column', 'description_column', ...amount, 'reference_column', 'category_column'];
}

/**
 * Builds the PUT body from the form, or the field errors the founder must fix first. The API checks the same
 * rules (IMPORT_MAPPING_INVALID); checking here saves a round trip. Only known keys are sent: the body refuses
 * unknown ones (e.g. the suggestion's balance_column).
 */
export function mappingBody(form: MappingForm): { body: ImportMapping | null; errors: FormErrors } {
  const errors: FormErrors = {};
  if (form.header_row === null) errors.header_row = 'Choose the header row: click the row with the column names.';
  if (form.date_column === null) errors.date_column = 'Choose the date column.';
  if (form.description_column === null) errors.description_column = 'Choose the description column.';
  if (form.amount_mode === 'signed' && form.amount_column === null) errors.amount_column = 'Choose the amount column.';
  if (form.amount_mode === 'typed') {
    if (form.amount_column === null) errors.amount_column = 'Choose the amount column.';
    if (form.type_column === null) errors.type_column = 'Choose the column that says debit or credit.';
  }
  if (form.amount_mode === 'split') {
    if (form.in_column === null) errors.in_column = 'Choose the money-in column.';
    if (form.out_column === null) errors.out_column = 'Choose the money-out column.';
  }
  const label = form.account_label.trim();
  if (label.length > 80) errors.account_label = 'Keep the account name to 80 characters or fewer.';

  const used = activeColumns(form);
  const seen = new Map<number, string>();
  for (const key of used) {
    const col = form[key];
    if (col === null) continue;
    if (seen.has(col) && !errors[key]) errors[key] = 'Each column can only be used once.';
    else seen.set(col, key);
  }
  if (Object.keys(errors).length > 0) return { body: null, errors };

  const body: ImportMapping = {
    header_row: form.header_row as number,
    date_column: form.date_column as number,
    description_column: form.description_column as number,
    amount_mode: form.amount_mode,
    positive_is: form.positive_is,
    account_label: label || null,
  };
  if (form.sheet) body.sheet = form.sheet;
  if (form.date_order !== 'auto') body.date_order = form.date_order;
  for (const key of used) {
    if (key === 'date_column' || key === 'description_column') continue;
    if (form[key] !== null) body[key] = form[key];
  }
  return { body, errors };
}

/** Client-side check before the upload: the same limits the API enforces (type, 5 MB). */
export function fileProblem(file: File): string | null {
  const name = file.name.toLowerCase();
  if (name.endsWith('.xls')) {
    return 'This is an old Excel file (.xls). Open it in Excel, save it as .xlsx or CSV, and upload it again.';
  }
  if (name.endsWith('.pdf')) {
    return "PDF statements can't be imported yet. Download the statement from your bank as Excel or CSV instead.";
  }
  if (!name.endsWith('.csv') && !name.endsWith('.xlsx')) {
    return 'Upload your statement as an Excel file (.xlsx) or a CSV file.';
  }
  if (file.size === 0) return 'The file is empty.';
  if (file.size > IMPORT_MAX_BYTES) return TOO_LARGE_MESSAGE;
  return null;
}

export const STATUS_LABEL: Record<RowStatus, string> = {
  ok: 'New',
  possible_duplicate: 'Possible duplicate',
  matches_existing: 'Already in your books',
  already_imported: 'Already imported',
  skipped: 'Skipped',
  error: "Can't import",
};

export const IMPORT_STATUS_LABEL: Record<ImportBatch['status'], string> = {
  draft: 'Draft',
  imported: 'Imported',
  undone: 'Undone',
  expired: 'Expired',
};

/** "Add 4 transactions" / "Add 1 transaction". */
/** "1 row" / "3 rows", with Nigerian digit grouping. */
export function rowCount(n: number): string {
  return `${n.toLocaleString('en-NG')} row${n === 1 ? '' : 's'}`;
}

export function addLabel(n: number): string {
  return `Add ${n.toLocaleString('en-NG')} transaction${n === 1 ? '' : 's'}`;
}

/** Drafts only: an imported batch has no Columns or Review step. */
export function isDraftLive(batch: Pick<ImportBatch, 'status' | 'draft_expires_at'>, now: Date = new Date()): boolean {
  if (batch.status !== 'draft') return false;
  if (!batch.draft_expires_at) return true;
  return new Date(batch.draft_expires_at).getTime() > now.getTime();
}

/** Undo is shown while the API says it is allowed (GET), or, in a list row without the block, until undo_until. */
export function canUndo(batch: ImportBatch, now: Date = new Date()): boolean {
  if (batch.status !== 'imported') return false;
  if (batch.undo) return batch.undo.allowed;
  return !!batch.undo_until && new Date(batch.undo_until).getTime() > now.getTime();
}

export function formatWhen(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' });
}

/** The undo dialog copy (design section 9, guide 3.11 #4): rows that go, categories lost, deadline. */
export function undoText(batch: ImportBatch): string {
  const rows = batch.undo?.rows ?? batch.summary?.added ?? 0;
  const recat = batch.undo?.recategorised_rows ?? 0;
  const parts = [
    `This removes the ${rows.toLocaleString('en-NG')} transaction${rows === 1 ? '' : 's'} added by ${batch.filename}, and nothing else.`,
  ];
  if (recat > 0) {
    parts.push(`${recat} of them ${recat === 1 ? 'was' : 'were'} given a category since; ${recat === 1 ? 'that category is' : 'those categories are'} lost.`);
  }
  if (batch.undo_until) parts.push(`You can undo this import until ${formatWhen(batch.undo_until)}.`);
  parts.push('Cash flow, runway and budgets update straight away.');
  return parts.join(' ');
}

/** Distinct account labels from earlier imports and remembered layouts, for the account suggestions. */
export function accountSuggestions(labels: (string | null | undefined)[]): string[] {
  const out = new Map<string, string>();
  for (const l of labels) {
    const t = (l ?? '').trim();
    if (t && !out.has(t.toLowerCase())) out.set(t.toLowerCase(), t);
  }
  return [...out.values()];
}

/** Letter name for a 0-based column (A, B, ... Z, AA) to label columns with no header text. */
export function columnLetter(i: number): string {
  let n = i + 1;
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** Shown when the founder switches sheet before the columns are chosen (the API reads a sheet only with a full mapping). */
export const SHEET_SWITCH_BLOCKED =
  "To read another sheet, first choose the date, description and amount columns. If this sheet has no " +
  "transactions, open the file in Excel, move the transactions sheet to the front (or delete the other " +
  "sheets), save it, and upload it again.";
