"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, Check } from "lucide-react";
import { useWorkspace } from "@/components/workspace-context";
import {
  confirmImport,
  discardImport,
  getImport,
  getImportPreview,
  listImportProfiles,
  listImports,
  setImportMapping,
  setImportRows,
  toImportError,
  type ImportBatch,
  type ImportView,
  type PreviewRow,
  type RowStatus,
} from "@/lib/api/finance-import";
import { formatDate, formatMoney } from "@/lib/finance/format";
import {
  SHEET_SWITCH_BLOCKED,
  STATUS_LABEL,
  accountSuggestions,
  addLabel,
  canUndo,
  columnLetter,
  formFromView,
  formatWhen,
  mappingBody,
  rowCount,
  type FormErrors,
  type MappingForm,
} from "@/lib/finance/importMapping";
import {
  ConfirmDialog,
  ErrorBlock,
  ForbiddenBlock,
  FormError,
  LoadingBlock,
  darkBtn,
  dangerLinkBtn,
  inputCls,
  labelCls,
  linkBtn,
  primaryBtn,
  secondaryBtn,
} from "../../../_components/ui";
import { useToast } from "../../../ToastContext";
import { UndoImportDialog } from "../../UndoImportDialog";

const FINANCE_ROLES = new Set(["founder", "team_member", "accountant"]);
const STEPS = ["Upload", "Columns", "Review", "Done"] as const;
type Step = "columns" | "review" | "done";
type Load =
  | { kind: "loading" }
  | { kind: "forbidden" }
  | { kind: "gone" }
  | { kind: "error"; message: string }
  | { kind: "draft"; view: ImportView }
  | { kind: "final"; batch: ImportBatch };

const CHIP: Record<RowStatus, string> = {
  ok: "bg-success-50 text-success-700 border-success-500/40",
  possible_duplicate: "bg-warning-100 text-warning-800 border-warning-500/40",
  matches_existing: "bg-neutral-100 text-neutral-700 border-neutral-200",
  already_imported: "bg-neutral-100 text-neutral-700 border-neutral-200",
  skipped: "bg-neutral-100 text-neutral-600 border-neutral-200",
  error: "bg-danger-50 text-danger-700 border-danger-200",
};

function Stepper({ step }: { step: Step }) {
  const current = step === "columns" ? 1 : step === "review" ? 2 : 3;
  return (
    <ol className="flex flex-wrap items-center gap-2" aria-label="Import steps">
      {STEPS.map((label, i) => (
        <li
          key={label}
          aria-current={i === current ? "step" : undefined}
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-pill text-xs font-semibold border ${
            i === current
              ? "bg-brand-900 text-white border-brand-900"
              : i < current
                ? "bg-white text-brand-800 border-neutral-200"
                : "bg-white text-neutral-500 border-neutral-200"
          }`}
        >
          {i < current && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
          {i + 1}. {label}
        </li>
      ))}
    </ol>
  );
}

function Notice({ tone = "info", children }: { tone?: "info" | "warn"; children: React.ReactNode }) {
  return (
    <div
      role={tone === "warn" ? "alert" : "note"}
      className={`flex items-start gap-2 rounded-input px-3 py-2 text-sm border ${
        tone === "warn" ? "bg-warning-50 border-warning-500/40 text-warning-800" : "bg-neutral-50 border-neutral-200 text-neutral-700"
      }`}
    >
      {tone === "warn" && <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />}
      <div>{children}</div>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-white border border-neutral-200 rounded-card p-4 shadow-card">
      <p className={labelCls}>{label}</p>
      <p className="text-lg font-semibold text-neutral-900 mt-1">{value}</p>
    </div>
  );
}

// ------------------------------------------------------------------------------------------ Columns

function ColumnSelect({
  id,
  label,
  value,
  options,
  optional,
  error,
  onChange,
}: {
  id: string;
  label: string;
  value: number | null;
  options: { value: number; label: string }[];
  optional?: boolean;
  error?: string;
  onChange: (v: number | null) => void;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className={labelCls}>
        {label}
        {optional ? " (optional)" : ""}
      </label>
      <select
        id={id}
        className={inputCls}
        value={value === null ? "" : String(value)}
        aria-invalid={error ? true : undefined}
        onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
      >
        <option value="">{optional ? "Not in this file" : "Choose a column"}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {error && <p className="text-xs font-medium text-danger-600">{error}</p>}
    </div>
  );
}

function ColumnsStep({
  view,
  remember,
  setRemember,
  suggestions,
  onPreview,
  onSheet,
  onBack,
  busy,
}: {
  view: ImportView;
  remember: boolean;
  setRemember: (v: boolean) => void;
  suggestions: string[];
  onPreview: (form: MappingForm) => Promise<FormErrors | null>;
  onSheet: (form: MappingForm, sheet: string) => Promise<FormErrors | null>;
  /** Set when a preview exists: return to Review without re-reading the file (ticks kept). */
  onBack: (() => void) | null;
  busy: boolean;
}) {
  const [form, setForm] = useState<MappingForm>(() => formFromView(view));
  const [errors, setErrors] = useState<FormErrors>({});
  const set = <K extends keyof MappingForm>(k: K, v: MappingForm[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const headerCells = view.raw_head.find((r) => r.row === form.header_row)?.cells ?? [];
  const width = Math.max(headerCells.length, ...view.raw_head.map((r) => r.cells.length), 1);
  const options = Array.from({ length: width }, (_, i) => ({
    value: i,
    label: headerCells[i]?.trim() ? `${columnLetter(i)}: ${headerCells[i].trim()}` : `Column ${columnLetter(i)}`,
  }));

  const submit = async () => {
    const { errors: errs } = mappingBody(form);
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }
    const serverErrs = await onPreview(form);
    if (serverErrs) setErrors(serverErrs);
  };

  const visibleSheets = view.batch.sheets.filter((s) => !s.hidden);
  const guessed = view.date_order ? !view.date_order.decided : true;

  return (
    <div className="space-y-5">
      {view.batch.file_kind === "xlsx" && visibleSheets.length > 1 && (
        <div className="space-y-1.5 max-w-sm">
          <label htmlFor="imp-sheet" className={labelCls}>
            Sheet
          </label>
          <select
            id="imp-sheet"
            className={inputCls}
            value={form.sheet ?? ""}
            disabled={busy}
            onChange={(e) => {
              const sheet = e.target.value;
              const { errors: errs } = mappingBody({ ...form, sheet });
              if (Object.keys(errs).length > 0) {
                // The API reads another sheet only with a full mapping, so a sheet with no usable
                // columns (a cover or notes sheet) cannot be left from here: say how to get past it.
                setErrors({ ...errs, sheet: SHEET_SWITCH_BLOCKED });
                return;
              }
              void onSheet(form, sheet).then((serverErrs) => serverErrs && setErrors(serverErrs));
            }}
          >
            {visibleSheets.map((s) => (
              <option key={s.name} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>
          <p className="text-xs text-neutral-500">Switching re-reads the file with the columns chosen below.</p>
          {errors.sheet && <p className="text-xs font-medium text-danger-600">{errors.sheet}</p>}
        </div>
      )}

      <div className="space-y-2">
        <p className={labelCls}>Header row</p>
        <p className="text-xs text-neutral-500">
          {form.header_row === null
            ? "We couldn't find the row with the column names. Click it below."
            : `Row ${form.header_row} has the column names. Click another row if that's wrong.`}
        </p>
        {errors.header_row && <p className="text-xs font-medium text-danger-600">{errors.header_row}</p>}
        <div className="overflow-x-auto border border-neutral-200 rounded-card max-h-80">
          <table className="text-xs min-w-full">
            <caption className="sr-only">The first rows of the file. Click a row to make it the header row.</caption>
            <tbody>
              {view.raw_head.map((r) => {
                const on = r.row === form.header_row;
                return (
                  <tr key={r.row} className={on ? "bg-accent-200 font-semibold" : "hover:bg-neutral-50"}>
                    <th scope="row" className="px-2 py-1 text-left align-top whitespace-nowrap">
                      <button
                        type="button"
                        className="underline-offset-2 hover:underline max-md:min-h-11"
                        aria-pressed={on}
                        aria-label={`Use row ${r.row} as the header row`}
                        onClick={() => set("header_row", r.row)}
                      >
                        Row {r.row}
                      </button>
                    </th>
                    {Array.from({ length: width }, (_, i) => (
                      <td key={i} className="px-2 py-1 whitespace-nowrap text-neutral-700 max-w-[16rem] truncate">
                        {r.cells[i] ?? ""}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <ColumnSelect id="imp-date" label="Date" value={form.date_column} options={options} error={errors.date_column} onChange={(v) => set("date_column", v)} />
        <ColumnSelect
          id="imp-desc"
          label="Description"
          value={form.description_column}
          options={options}
          error={errors.description_column}
          onChange={(v) => set("description_column", v)}
        />
      </div>

      <div className="space-y-1.5 max-w-sm">
        <label htmlFor="imp-order" className={labelCls}>
          Date order
        </label>
        <select id="imp-order" className={inputCls} value={form.date_order} onChange={(e) => set("date_order", e.target.value as MappingForm["date_order"])}>
          <option value="auto">Let the file decide (day/month if unclear)</option>
          <option value="dmy">Day/month (17/12 is 17 December)</option>
          <option value="mdy">Month/day (12/17 is 17 December)</option>
        </select>
        {guessed && form.date_order === "auto" && (
          <p className="text-xs text-warning-800">Dates read as day/month (17/12 is 17 December) unless the file shows otherwise. Switch it if your bank writes month first.</p>
        )}
        {view.date_order?.mixed && <p className="text-xs text-danger-700">Some dates are day/month and some month/day; those rows can&apos;t be imported.</p>}
      </div>

      <fieldset className="space-y-3">
        <legend className={labelCls}>Amounts</legend>
        <div className="flex flex-col md:flex-row md:flex-wrap gap-2 md:gap-5 text-sm">
          {(
            [
              ["signed", "One amount column (minus is money out)"],
              ["split", "Separate money-in and money-out columns"],
              ["typed", "Amount plus a debit/credit column"],
            ] as const
          ).map(([v, l]) => (
            <label key={v} className="inline-flex items-center gap-2 max-md:min-h-11">
              <input type="radio" name="imp-amount-mode" value={v} checked={form.amount_mode === v} onChange={() => set("amount_mode", v)} />
              {l}
            </label>
          ))}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(form.amount_mode === "signed" || form.amount_mode === "typed") && (
            <ColumnSelect id="imp-amount" label="Amount" value={form.amount_column} options={options} error={errors.amount_column} onChange={(v) => set("amount_column", v)} />
          )}
          {form.amount_mode === "typed" && (
            <ColumnSelect id="imp-type" label="Debit/credit column" value={form.type_column} options={options} error={errors.type_column} onChange={(v) => set("type_column", v)} />
          )}
          {form.amount_mode === "split" && (
            <>
              <ColumnSelect id="imp-in" label="Money in" value={form.in_column} options={options} error={errors.in_column} onChange={(v) => set("in_column", v)} />
              <ColumnSelect id="imp-out" label="Money out" value={form.out_column} options={options} error={errors.out_column} onChange={(v) => set("out_column", v)} />
            </>
          )}
        </div>
        {form.amount_mode === "signed" && (
          <label className="inline-flex items-center gap-2 text-sm max-md:min-h-11">
            <input type="checkbox" checked={form.positive_is === "out"} onChange={(e) => set("positive_is", e.target.checked ? "out" : "in")} />
            Positive numbers are money out (some card exports)
          </label>
        )}
      </fieldset>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <ColumnSelect id="imp-ref" label="Reference" optional value={form.reference_column} options={options} error={errors.reference_column} onChange={(v) => set("reference_column", v)} />
        <ColumnSelect id="imp-cat" label="Category" optional value={form.category_column} options={options} error={errors.category_column} onChange={(v) => set("category_column", v)} />
      </div>

      <div className="space-y-1.5 max-w-sm">
        <label htmlFor="imp-account" className={labelCls}>
          Account (optional)
        </label>
        <input
          id="imp-account"
          className={inputCls}
          list="imp-account-list"
          maxLength={80}
          placeholder="e.g. GTBank current"
          value={form.account_label}
          onChange={(e) => set("account_label", e.target.value)}
        />
        <datalist id="imp-account-list">
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        <p className="text-xs text-neutral-500">
          Name the account if you import more than one. Rows are only treated as already imported for the same account.
        </p>
        {errors.account_label && <p className="text-xs font-medium text-danger-600">{errors.account_label}</p>}
      </div>

      <label className="inline-flex items-center gap-2 text-sm max-md:min-h-11">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        Remember this layout for the next file with the same columns
      </label>

      {Object.values(errors).some(Boolean) && <FormError message="Fix the highlighted choices, then preview again." />}

      <div className="flex flex-wrap gap-3">
        <button type="button" className={darkBtn} disabled={busy} onClick={() => void submit()}>
          {busy ? "Reading the file" : "Preview rows"}
        </button>
        {onBack && (
          <button type="button" className={secondaryBtn} disabled={busy} onClick={onBack}>
            Back to review
          </button>
        )}
      </div>
      {onBack && (
        <p className="text-xs text-neutral-500">Previewing again starts the ticks over from the defaults. Back to review keeps them.</p>
      )}
    </div>
  );
}

// ------------------------------------------------------------------------------------------ Review

function RowLine({ r, disabled, onToggle }: { r: PreviewRow; disabled: boolean; onToggle: (r: PreviewRow, on: boolean) => void }) {
  const p = r.parsed;
  const desc = p?.description ?? r.raw.filter(Boolean).join(" · ");
  return (
    <tr className={`border-t border-neutral-100 align-top ${r.include ? "" : "text-neutral-500"}`}>
      <td className="px-3 py-2">
        <input
          type="checkbox"
          checked={r.include}
          disabled={!r.can_toggle || disabled}
          aria-label={`${r.include ? "Leave out" : "Add"} row ${r.row}${p ? `, ${p.description}` : ""}`}
          className="max-md:w-5 max-md:h-5"
          onChange={(e) => onToggle(r, e.target.checked)}
        />
      </td>
      <td className="px-3 py-2 whitespace-nowrap">{r.row}</td>
      <td className="px-3 py-2 whitespace-nowrap">{p ? formatDate(p.date) : (r.raw[0] ?? "")}</td>
      <td className="px-3 py-2 min-w-[14rem] break-words">
        {desc}
        {p?.paystack_payout && (
          <span className="block text-xs text-neutral-600 mt-0.5">Paystack payout: filed as &quot;Paystack payout&quot;, not counted as revenue.</span>
        )}
        {p?.category && !p.paystack_payout && <span className="block text-xs text-neutral-500 mt-0.5">Category: {p.category}</span>}
      </td>
      <td className={`px-3 py-2 whitespace-nowrap text-right font-semibold ${p?.direction === "in" ? "text-success-700" : ""}`}>
        {p ? `${p.direction === "in" ? "+" : "−"}${formatMoney(p.amount_minor)}` : ""}
      </td>
      <td className="px-3 py-2 min-w-[12rem]">
        <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-pill uppercase tracking-wider border ${CHIP[r.status]}`}>
          {STATUS_LABEL[r.status]}
        </span>
        {r.reason && <span className="block text-xs mt-1">{r.reason.text}</span>}
        {r.warnings.map((w) => (
          <span key={w.code} className="block text-xs text-warning-800 mt-1">
            {w.code === "formula_no_value" ? `${w.text} Open the file in Excel, save it, then upload it again.` : w.text}
          </span>
        ))}
      </td>
    </tr>
  );
}

function ReviewStep({
  view,
  id,
  remember,
  stale,
  busy,
  onChangeColumns,
  onConfirm,
  onFailure,
  onToggled,
}: {
  view: ImportView;
  id: string;
  remember: boolean;
  stale: boolean;
  busy: boolean;
  onChangeColumns: () => void;
  onConfirm: () => void;
  /** The page's handler: confirmed elsewhere -> Done, expired -> gone, 403 -> denial, else the page error. */
  onFailure: (err: unknown, fallback: string) => Promise<unknown>;
  onToggled: (totals: ImportView["totals"], token: string, row: number, on: boolean) => void;
}) {
  const totals = view.totals;
  const [filter, setFilter] = useState<RowStatus | null>(null);
  const [rows, setRows] = useState<PreviewRow[]>(view.rows);
  const [next, setNext] = useState<string | null>(view.next_cursor);
  const [loadingRows, setLoadingRows] = useState(false);
  const [toggling, setToggling] = useState(false);
  const toggleRef = useRef(false);

  // A fresh view (re-preview after a stale token) restarts the table.
  useEffect(() => {
    queueMicrotask(() => {
      setFilter(null);
      setRows(view.rows);
      setNext(view.next_cursor);
    });
  }, [view.rows, view.next_cursor]);

  const pick = async (status: RowStatus | null) => {
    setFilter(status);
    setLoadingRows(true);
    try {
      const v = await getImportPreview(id, status);
      setRows(v.rows);
      setNext(v.next_cursor);
    } catch (err) {
      await onFailure(err, "Couldn't load those rows. Try again.");
    } finally {
      setLoadingRows(false);
    }
  };

  const more = async () => {
    if (!next || loadingRows) return;
    setLoadingRows(true);
    try {
      const v = await getImportPreview(id, filter, next);
      setRows((prev) => [...prev, ...v.rows]);
      setNext(v.next_cursor);
    } catch (err) {
      await onFailure(err, "Couldn't load more rows. Try again.");
    } finally {
      setLoadingRows(false);
    }
  };

  // One PATCH at a time: each answer carries the token the next confirm must send.
  const toggle = async (r: PreviewRow, on: boolean) => {
    if (toggleRef.current || busy) return;
    toggleRef.current = true;
    setToggling(true);
    try {
      const res = await setImportRows(id, on ? { include: [r.row] } : { exclude: [r.row] });
      setRows((prev) => prev.map((x) => (x.row === r.row ? { ...x, include: on } : x)));
      onToggled(res.totals, res.preview_token, r.row, on);
    } catch (err) {
      // Confirmed or expired elsewhere, or the role lost access: the page switches to the right state.
      await onFailure(err, "Couldn't change that row. Try again.");
    } finally {
      toggleRef.current = false;
      setToggling(false);
    }
  };

  if (!totals) return null;
  const by = totals.by_status;
  const range = totals.date_from
    ? totals.date_from === totals.date_to
      ? formatDate(totals.date_from)
      : `${formatDate(totals.date_from)} to ${formatDate(totals.date_to)}`
    : "No dates";
  const chips: (RowStatus | null)[] = [null, "ok", "possible_duplicate", "matches_existing", "already_imported", "skipped", "error"];
  const count = (s: RowStatus | null) => (s === null ? totals.rows : by[s]);

  return (
    <div className="space-y-5">
      {stale && (
        <Notice tone="warn">
          <p className="font-semibold">The preview changed since you last saw it, so nothing was imported.</p>
          <p>Something in your books changed (for example a bank sync). Check the rows below again, then confirm.</p>
        </Notice>
      )}
      {view.same_file_imported && (
        <Notice tone="warn">
          You imported this file on {formatWhen(view.same_file_imported.imported_at)}
          {view.same_file_imported.account_label ? ` as ${view.same_file_imported.account_label}` : ""}. Importing it again under
          another account adds every row twice.
        </Notice>
      )}
      {view.batch.profile && (
        <Notice>
          Columns set from your remembered layout &quot;{view.batch.profile.label}&quot;. Use Change columns if this file is different.
        </Notice>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Tile label="To add" value={totals.to_import.toLocaleString("en-NG")} />
        <Tile label="Money in" value={formatMoney(totals.money_in_minor)} />
        <Tile label="Money out" value={formatMoney(totals.money_out_minor)} />
        <Tile label="Dates" value={range} />
      </div>
      {view.date_order && !view.date_order.decided && (
        <p className="text-xs text-warning-800">
          Dates read as {view.date_order.order === "dmy" ? "day/month (17/12 is 17 December)" : "month/day (12/17 is 17 December)"}. If the date
          range looks wrong, use Change columns and switch the date order.
        </p>
      )}
      {by.matches_existing > 0 && (
        <Notice>
          {by.matches_existing} row{by.matches_existing === 1 ? " looks" : "s look"} like ones already in your books (from your bank feed,
          invoices, expenses or ones you added by hand) and {by.matches_existing === 1 ? "is" : "are"} left out. Tick any you want to add anyway.
        </Notice>
      )}
      {by.possible_duplicate > 0 && (
        <Notice tone="warn">
          {by.possible_duplicate} row{by.possible_duplicate === 1 ? " has" : "s have"} the same amount on the same day as an earlier import with a
          different description. {by.possible_duplicate === 1 ? "It is" : "They are"} included; untick any that are the same payment.
        </Notice>
      )}
      {totals.paystack_payouts > 0 && (
        <p className="text-xs text-neutral-600">
          {totals.paystack_payouts} Paystack payout{totals.paystack_payouts === 1 ? " is" : "s are"} filed as &quot;Paystack payout&quot; and not
          counted as revenue (the sale was already counted from Paystack).
        </p>
      )}
      {view.batch.draft_expires_at && (
        <p className="text-xs text-neutral-500">
          Nothing is in your books yet. This draft is deleted if it is not confirmed by {formatWhen(view.batch.draft_expires_at)}.
        </p>
      )}

      <div className="flex flex-wrap gap-2" role="group" aria-label="Show rows by status">
        {chips.map((s) => (
          <button
            key={s ?? "all"}
            type="button"
            aria-pressed={filter === s}
            disabled={loadingRows}
            onClick={() => void pick(s)}
            className={`px-3 py-1.5 max-md:min-h-11 rounded-full text-xs font-medium border ${
              filter === s ? "bg-accent-200 text-ink font-bold border-transparent" : "bg-white border-neutral-200 text-neutral-700"
            }`}
          >
            {s === null ? "All" : STATUS_LABEL[s]} ({count(s)})
          </button>
        ))}
      </div>

      <div className="overflow-x-auto bg-white border border-neutral-200 rounded-card">
        <table className="w-full text-sm">
          <caption className="sr-only">Rows in the file and what will happen to each</caption>
          <thead className="bg-neutral-50 text-left text-xs text-neutral-500 uppercase">
            <tr>
              <th scope="col" className="px-3 py-2">
                Add
              </th>
              <th scope="col" className="px-3 py-2">
                Row
              </th>
              <th scope="col" className="px-3 py-2">
                Date
              </th>
              <th scope="col" className="px-3 py-2">
                Description
              </th>
              <th scope="col" className="px-3 py-2 text-right">
                Amount
              </th>
              <th scope="col" className="px-3 py-2">
                Status
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <RowLine key={r.row} r={r} disabled={toggling || busy || loadingRows} onToggle={(x, on) => void toggle(x, on)} />
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-neutral-500">
                  {loadingRows ? "Loading rows" : "No rows here."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {next && (
          <div className="p-3 border-t border-neutral-100 flex justify-center">
            <button type="button" className={secondaryBtn} disabled={loadingRows} onClick={() => void more()}>
              {loadingRows ? "Loading" : "Load more rows"}
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-col-reverse md:flex-row md:items-center gap-3">
        <button type="button" className={secondaryBtn} disabled={busy || toggling} onClick={onChangeColumns}>
          Change columns
        </button>
        <p className="text-xs text-neutral-500 md:ml-auto">
          {remember ? "The layout will be remembered." : "The layout will not be remembered."}
        </p>
        <button
          type="button"
          className={primaryBtn}
          disabled={busy || toggling || totals.to_import === 0 || !view.preview_token}
          onClick={onConfirm}
        >
          {busy ? "Adding" : addLabel(totals.to_import)}
        </button>
      </div>
      {totals.to_import === 0 && <p className="text-xs text-neutral-500 text-right">No rows are ticked to import.</p>}
    </div>
  );
}

// ------------------------------------------------------------------------------------------ Done

function DoneStep({ batch, onUndone }: { batch: ImportBatch; onUndone: (b: ImportBatch) => void }) {
  const [undoOpen, setUndoOpen] = useState(false);
  const s = batch.summary;
  const range = batch.date_from
    ? batch.date_from === batch.date_to
      ? formatDate(batch.date_from)
      : `${formatDate(batch.date_from)} to ${formatDate(batch.date_to)}`
    : "";
  return (
    <div className="space-y-5">
      {batch.status === "undone" ? (
        <Notice>
          Undone by {batch.undone_by?.name ?? "a member"} on {formatWhen(batch.undone_at)}.{" "}
          {rowCount(s?.removed_on_undo ?? s?.added ?? 0)} {(s?.removed_on_undo ?? s?.added ?? 0) === 1 ? "was" : "were"} removed from your books. Upload the file again to re-import it.
        </Notice>
      ) : (
        <Notice>
          <p className="font-semibold">
            {(s?.added ?? 0).toLocaleString("en-NG")} transaction{s?.added === 1 ? "" : "s"} added to your books{range ? ` (${range})` : ""}.
          </p>
          {!!s?.duplicates_at_confirm && (
            <p>{s.duplicates_at_confirm} were already added by another import in the meantime, so they were skipped.</p>
          )}
          <p>New rows have no category unless your file had one: give them one in Cash flow.</p>
        </Notice>
      )}
      {s && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Tile label="Added" value={(s.added ?? 0).toLocaleString("en-NG")} />
          <Tile label="Money in" value={formatMoney(s.money_in_minor)} />
          <Tile label="Money out" value={formatMoney(s.money_out_minor)} />
          <Tile label="Account" value={batch.account_label ?? "Not named"} />
        </div>
      )}
      {batch.status === "imported" && (
        <p className="text-xs text-neutral-500">
          {canUndo(batch) && batch.undo_until
            ? `Undo removes exactly the rows this import added, and nothing else. Possible until ${formatWhen(batch.undo_until)}.`
            : "The 30 days to undo this import are over; it is permanent."}
        </p>
      )}
      <div className="flex flex-wrap gap-3 items-center">
        <Link href="/finance" className={darkBtn}>
          View in Cash flow
        </Link>
        <Link href="/finance/integrations" className={secondaryBtn}>
          Back to Integrations
        </Link>
        {canUndo(batch) && (
          <button type="button" className={`${dangerLinkBtn} md:ml-auto`} onClick={() => setUndoOpen(true)}>
            Undo this import
          </button>
        )}
      </div>
      {undoOpen && (
        <UndoImportDialog
          batchId={batch.id}
          onClose={() => setUndoOpen(false)}
          onUndone={(b) => {
            setUndoOpen(false);
            onUndone(b);
          }}
        />
      )}
    </div>
  );
}

// ------------------------------------------------------------------------------------------ Page

export default function ImportFlowPage() {
  const params = useParams<{ id: string }>();
  const id = (params?.id as string) ?? "";
  const router = useRouter();
  const { role, loading: roleLoading } = useWorkspace();
  const { triggerToast } = useToast();

  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [step, setStep] = useState<Step>("columns");
  const [remember, setRemember] = useState(true);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);

  // null while /auth/me loads. An unknown role (no membership found) is left to the API, which answers 403.
  const allowed = roleLoading ? null : role === null ? true : FINANCE_ROLES.has(role);

  /** A non-draft (or gone) batch: show it as Done, or as gone. */
  // Bumped per load so a slower earlier response (another id) never overwrites a newer one.
  const loadRun = useRef(0);

  const showFinal = useCallback(async () => {
    const run = loadRun.current;
    try {
      const b = await getImport(id);
      if (run !== loadRun.current) return;
      setLoad({ kind: "final", batch: b });
      setStep("done");
    } catch (err) {
      const fe = toImportError(err);
      setLoad(fe.forbidden ? { kind: "forbidden" } : fe.status === 404 ? { kind: "gone" } : { kind: "error", message: fe.message });
    }
  }, [id]);

  const fetchView = useCallback(async () => {
    const run = ++loadRun.current;
    try {
      const v = await getImportPreview(id);
      if (run !== loadRun.current) return;
      setLoad({ kind: "draft", view: v });
      setStep(v.mapping ? "review" : "columns");
    } catch (err) {
      if (run !== loadRun.current) return;
      const fe = toImportError(err, "Couldn't load this import. Try again.");
      if (fe.forbidden) setLoad({ kind: "forbidden" });
      else if (fe.code === "IMPORT_ALREADY_CONFIRMED") await showFinal();
      else if (fe.status === 404) setLoad({ kind: "gone" });
      else setLoad({ kind: "error", message: fe.message });
    }
  }, [id, showFinal]);

  useEffect(() => {
    if (allowed !== true || !id) return;
    queueMicrotask(() => {
      setLoad({ kind: "loading" });
      void fetchView();
    });
    // Account suggestions from earlier imports and remembered layouts (D-FIN-IMP-11). Best effort.
    Promise.all([listImports(null, 50), listImportProfiles()])
      .then(([page, profiles]) =>
        setSuggestions(accountSuggestions([...page.imports.map((b) => b.account_label), ...profiles.map((p) => p.account_label)])),
      )
      .catch(() => undefined);
  }, [allowed, id, fetchView]);

  /** Runs one write at a time; a second click while one is in flight does nothing. */
  const guarded = async (fn: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await fn();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleWriteError = async (err: unknown, fallback: string): Promise<FormErrors | null> => {
    const fe = toImportError(err, fallback);
    if (fe.forbidden) {
      setLoad({ kind: "forbidden" });
      return null;
    }
    if (fe.code === "IMPORT_ALREADY_CONFIRMED") {
      triggerToast(fe.message);
      await showFinal();
      return null;
    }
    if (fe.status === 404) {
      setLoad({ kind: "gone" });
      return null;
    }
    setError(fe.message);
    if (fe.code === "IMPORT_MAPPING_INVALID") {
      const errs: FormErrors = {};
      for (const [k, v] of Object.entries(fe.fieldErrors)) if (k) (errs as Record<string, string>)[k] = v;
      return errs;
    }
    return null;
  };

  const preview = async (form: MappingForm): Promise<FormErrors | null> => {
    let result: FormErrors | null = null;
    await guarded(async () => {
      const { body } = mappingBody(form);
      if (!body) return;
      try {
        const v = await setImportMapping(id, body);
        setLoad({ kind: "draft", view: v });
        setStale(false);
        setStep("review");
      } catch (err) {
        result = await handleWriteError(err, "Couldn't read the file with those columns. Try again.");
      }
    });
    return result;
  };

  const changeSheet = async (form: MappingForm, sheet: string): Promise<FormErrors | null> => {
    let result: FormErrors | null = null;
    await guarded(async () => {
      const { body } = mappingBody({ ...form, sheet });
      if (!body) return;
      try {
        const v = await setImportMapping(id, body);
        setLoad({ kind: "draft", view: v });
      } catch (err) {
        result = await handleWriteError(err, "Couldn't read that sheet. Try again.");
      }
    });
    return result;
  };

  const confirm = async () => {
    if (load.kind !== "draft" || !load.view.preview_token) return;
    const token = load.view.preview_token;
    await guarded(async () => {
      try {
        const b = await confirmImport(id, token, remember);
        setLoad({ kind: "final", batch: b });
        setStep("done");
        setStale(false);
        triggerToast(`${b.summary?.added ?? 0} transactions added to your books.`);
      } catch (err) {
        const fe = toImportError(err);
        if (fe.code === "IMPORT_PREVIEW_STALE") {
          // Never import what the founder did not see: re-fetch, show it, let them confirm again.
          setStale(true);
          try {
            const v = await getImportPreview(id);
            setLoad({ kind: "draft", view: v });
          } catch (e2) {
            await handleWriteError(e2, "Couldn't reload the preview. Try again.");
          }
          return;
        }
        await handleWriteError(err, "Couldn't add the rows. Try again.");
      }
    });
  };

  const discard = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await discardImport(id);
      // Keep the guard set until the route changes: a second click must not send another DELETE.
      setDiscardOpen(false);
      triggerToast("Draft discarded. Nothing was added to your books.");
      router.push("/finance/integrations");
    } catch (err) {
      setDiscardOpen(false);
      busyRef.current = false;
      setBusy(false);
      await handleWriteError(err, "Couldn't discard the draft. Try again.");
    }
  };

  const header = (
    <div className="space-y-3">
      <Link href="/finance/integrations" className={linkBtn}>
        <ArrowLeft className="w-4 h-4 mr-1" aria-hidden="true" /> Integrations
      </Link>
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-display font-semibold text-neutral-900 mb-1">Import a spreadsheet</h1>
          <p className="text-sm text-neutral-600 break-all">
            {load.kind === "draft" ? load.view.batch.filename : load.kind === "final" ? load.batch.filename : "Bank statement or transaction sheet"}
          </p>
        </div>
        {load.kind === "draft" && (
          <button type="button" className={dangerLinkBtn} disabled={busy} onClick={() => setDiscardOpen(true)}>
            Discard draft
          </button>
        )}
      </div>
      {(load.kind === "draft" || load.kind === "final") && <Stepper step={step} />}
    </div>
  );

  let body: React.ReactNode;
  if (allowed === false || load.kind === "forbidden") body = <ForbiddenBlock />;
  else if (allowed === null || load.kind === "loading") body = <LoadingBlock label="Loading the import" />;
  else if (load.kind === "gone")
    body = (
      <ErrorBlock message="This import isn't available. Drafts are deleted after 24 hours or when discarded. Upload the file again from Integrations." />
    );
  else if (load.kind === "error") body = <ErrorBlock message={load.message} onRetry={() => void fetchView()} />;
  else if (load.kind === "final") body = <DoneStep batch={load.batch} onUndone={(b) => setLoad({ kind: "final", batch: b })} />;
  else if (step === "columns")
    body = (
      <ColumnsStep
        key={`${load.view.batch.sheet ?? ""}:${load.view.batch.header_row ?? ""}`}
        view={load.view}
        remember={remember}
        setRemember={setRemember}
        suggestions={suggestions}
        onPreview={preview}
        onSheet={changeSheet}
        onBack={load.view.mapping && load.view.totals ? () => setStep("review") : null}
        busy={busy}
      />
    );
  else
    body = (
      <ReviewStep
        view={load.view}
        id={id}
        remember={remember}
        stale={stale}
        busy={busy}
        onChangeColumns={() => setStep("columns")}
        onConfirm={() => void confirm()}
        onFailure={(err, fallback) => handleWriteError(err, fallback)}
        onToggled={(totals, token) =>
          setLoad((l) => (l.kind === "draft" ? { kind: "draft", view: { ...l.view, totals, preview_token: token } } : l))
        }
      />
    );

  return (
    <div className="space-y-6 animate-fadeIn">
      {header}
      <FormError message={error} />
      {body}
      {discardOpen && (
        <ConfirmDialog
          title="Discard this draft?"
          body="The uploaded file is deleted and nothing is added to your books."
          confirmLabel="Discard draft"
          danger
          busy={busy}
          onConfirm={() => void discard()}
          onCancel={() => setDiscardOpen(false)}
        />
      )}
    </div>
  );
}
