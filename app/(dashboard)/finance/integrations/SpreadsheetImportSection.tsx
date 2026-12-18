"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileSpreadsheet, Upload } from "lucide-react";
import { ApiError } from "@/lib/api/client";
import {
  IMPORT_ACCEPT,
  UPLOAD_NETWORK_MESSAGE,
  deleteImportProfile,
  discardImport,
  listImportProfiles,
  listImports,
  toImportError,
  uploadImport,
  type ImportBatch,
  type ImportProfile,
} from "@/lib/api/finance-import";
import { formatDate, formatMoney } from "@/lib/finance/format";
import { IMPORT_STATUS_LABEL, canUndo, fileProblem, formatWhen, isDraftLive } from "@/lib/finance/importMapping";
import { ConfirmDialog, FormError, darkBtn, dangerLinkBtn, linkBtn, secondaryBtn } from "../_components/ui";
import { useToast } from "../ToastContext";
import { UndoImportDialog } from "./UndoImportDialog";

const STATUS_CHIP: Record<ImportBatch["status"], string> = {
  draft: "bg-warning-100 text-warning-800 border-warning-500/40",
  imported: "bg-success-50 text-success-700 border-success-500/40",
  undone: "bg-neutral-100 text-neutral-600 border-neutral-200",
  expired: "bg-neutral-100 text-neutral-600 border-neutral-200",
};

function dateRange(b: ImportBatch): string {
  if (!b.date_from) return "";
  return b.date_from === b.date_to ? formatDate(b.date_from) : `${formatDate(b.date_from)} to ${formatDate(b.date_to)}`;
}

function HistoryRow({
  b,
  onUndo,
  onDiscard,
}: {
  b: ImportBatch;
  onUndo: (b: ImportBatch) => void;
  onDiscard: (b: ImportBatch) => void;
}) {
  const live = isDraftLive(b);
  const range = dateRange(b);
  return (
    <li className="py-3 flex flex-col md:flex-row md:items-center gap-2 md:gap-4">
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-sm text-neutral-900 break-all">{b.filename}</span>
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-pill uppercase tracking-wider border ${STATUS_CHIP[b.status]}`}>
            {b.status === "draft" && !live ? "Expired" : IMPORT_STATUS_LABEL[b.status]}
          </span>
          {b.account_label && <span className="text-xs text-neutral-600">{b.account_label}</span>}
        </div>
        <p className="text-xs text-neutral-500">
          {b.status === "imported" || b.status === "undone"
            ? `${(b.summary?.added ?? 0).toLocaleString("en-NG")} rows added${range ? `, ${range}` : ""}`
            : null}
          {b.status === "imported" && b.summary && (
            <> · in {formatMoney(b.summary.money_in_minor)}, out {formatMoney(b.summary.money_out_minor)}</>
          )}
          {b.status === "draft" && live && b.draft_expires_at && `Not imported yet. The draft is deleted on ${formatWhen(b.draft_expires_at)}.`}
          {b.status === "expired" && "Left as a draft for 24 hours; its file was deleted."}
        </p>
        <p className="text-xs text-neutral-500">
          {b.status === "undone"
            ? `Undone by ${b.undone_by?.name ?? "a member"} on ${formatWhen(b.undone_at)}`
            : `By ${b.created_by?.name ?? "a member"}, ${formatWhen(b.imported_at ?? b.created_at)}`}
          {b.status === "imported" && b.undo_until && canUndo(b) && ` · Undo until ${formatWhen(b.undo_until)}`}
          {b.status === "imported" && !canUndo(b) && " · Permanent"}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3 shrink-0">
        {b.status === "draft" && live && (
          <>
            <Link href={`/finance/integrations/import/${b.id}`} className={linkBtn}>
              Continue
            </Link>
            <button type="button" className={dangerLinkBtn} onClick={() => onDiscard(b)}>
              Discard draft
            </button>
          </>
        )}
        {b.status === "imported" && (
          <Link href={`/finance/integrations/import/${b.id}`} className={linkBtn}>
            Details
          </Link>
        )}
        {canUndo(b) && (
          <button type="button" className={dangerLinkBtn} onClick={() => onUndo(b)}>
            Undo
          </button>
        )}
      </div>
    </li>
  );
}

/**
 * Finance > Integrations > Spreadsheet import (design section 12): upload, Import history with Undo and
 * Discard, and remembered layouts. The flow itself is the page /finance/integrations/import/[id].
 */
export function SpreadsheetImportSection() {
  const router = useRouter();
  const { triggerToast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const uploading = useRef(false);
  const [busyUpload, setBusyUpload] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [items, setItems] = useState<ImportBatch[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [profiles, setProfiles] = useState<ImportProfile[]>([]);

  const [undoId, setUndoId] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState<ImportBatch | null>(null);
  const [forgetting, setForgetting] = useState<ImportProfile | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [page, layouts] = await Promise.all([listImports(), listImportProfiles()]);
      setItems(page.imports);
      setNext(page.next_cursor);
      setProfiles(layouts);
      setListError(null);
    } catch (err) {
      setListError(toImportError(err, "Couldn't load your import history. Try again.").message);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);

  const loadMore = async () => {
    if (!next || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await listImports(next);
      setItems((prev) => [...(prev ?? []), ...page.imports]);
      setNext(page.next_cursor);
    } catch (err) {
      setListError(toImportError(err, "Couldn't load more. Try again.").message);
    } finally {
      setLoadingMore(false);
    }
  };

  const onFile = async (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = "";
    if (!file || uploading.current) return;
    setUploadError(null);
    const problem = fileProblem(file);
    if (problem) {
      setUploadError(problem);
      return;
    }
    uploading.current = true;
    setBusyUpload(true);
    try {
      const view = await uploadImport(file);
      router.push(`/finance/integrations/import/${view.batch.id}`);
    } catch (err) {
      setUploadError(
        err instanceof ApiError ? toImportError(err, "Couldn't upload that file. Try again.").message : UPLOAD_NETWORK_MESSAGE,
      );
      uploading.current = false;
      setBusyUpload(false);
    }
  };

  const discard = async () => {
    if (!discarding || busy) return;
    setBusy(true);
    setActionError(null);
    try {
      await discardImport(discarding.id);
      triggerToast(`Draft ${discarding.filename} discarded. Nothing was added to your books.`);
      setDiscarding(null);
      await load();
    } catch (err) {
      setDiscarding(null);
      setActionError(toImportError(err, "Couldn't discard the draft. Try again.").message);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const forget = async () => {
    if (!forgetting || busy) return;
    setBusy(true);
    setActionError(null);
    try {
      await deleteImportProfile(forgetting.id);
      triggerToast(`Layout "${forgetting.label}" forgotten. Your imports are unchanged.`);
      setForgetting(null);
      await load();
    } catch (err) {
      setForgetting(null);
      setActionError(toImportError(err, "Couldn't forget the layout. Try again.").message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="sheet-h" className="space-y-3">
      <h2 id="sheet-h" className="text-sm font-bold text-neutral-700 uppercase tracking-wider">
        Spreadsheet import
      </h2>
      <div className="bg-white p-6 rounded-modal border border-neutral-200/80 shadow-card space-y-5">
        <div className="flex flex-col md:flex-row md:items-start gap-4">
          <div className="flex items-start gap-3.5 flex-1 min-w-0">
            <div className="w-10 h-10 rounded-card bg-neutral-100 flex items-center justify-center text-neutral-800 border border-neutral-200/60 flex-shrink-0" aria-hidden="true">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-semibold text-neutral-900 text-base">Bank statement or transaction sheet</h3>
              <p className="text-xs text-neutral-500 mt-0.5 font-medium">
                Upload a bank statement or transaction sheet (.xlsx or .csv, up to 5 MB and 5,000 rows). We&apos;ll show you
                exactly what will be added before anything changes.
              </p>
            </div>
          </div>
          <div className="shrink-0">
            <input
              ref={fileRef}
              id="sheet-file"
              type="file"
              accept={IMPORT_ACCEPT}
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => void onFile(e.target.files?.[0])}
            />
            <button type="button" className={darkBtn} disabled={busyUpload} onClick={() => fileRef.current?.click()}>
              <Upload className="w-4 h-4" aria-hidden="true" /> {busyUpload ? "Uploading" : "Import a spreadsheet"}
            </button>
          </div>
        </div>
        <FormError message={uploadError} />
        <FormError message={actionError} />

        <div>
          <h3 className="text-xs font-bold text-neutral-500 uppercase">Import history</h3>
          {listError && (
            <div className="mt-2 space-y-2">
              <FormError message={listError} />
              <button type="button" className={secondaryBtn} onClick={() => void load()}>
                Try again
              </button>
            </div>
          )}
          {items === null && !listError && <p className="text-sm text-neutral-500 mt-2">Loading import history</p>}
          {items !== null && items.length === 0 && <p className="text-sm text-neutral-500 mt-2">No imports yet.</p>}
          {items !== null && items.length > 0 && (
            <ul className="divide-y divide-neutral-100">
              {items.map((b) => (
                <HistoryRow key={b.id} b={b} onUndo={(x) => setUndoId(x.id)} onDiscard={setDiscarding} />
              ))}
            </ul>
          )}
          {next && (
            <button type="button" className={`${secondaryBtn} mt-2`} disabled={loadingMore} onClick={() => void loadMore()}>
              {loadingMore ? "Loading" : "Load more imports"}
            </button>
          )}
        </div>

        {profiles.length > 0 && (
          <div>
            <h3 className="text-xs font-bold text-neutral-500 uppercase">Remembered layouts</h3>
            <p className="text-xs text-neutral-500 mt-0.5">
              A file with the same column headings skips the Columns step. Forgetting a layout changes no import.
            </p>
            <ul className="divide-y divide-neutral-100">
              {profiles.map((p) => (
                <li key={p.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm text-neutral-800">
                    {p.label} <span className="text-xs text-neutral-500">last used {formatWhen(p.last_used_at)}</span>
                  </span>
                  <button type="button" className={dangerLinkBtn} onClick={() => setForgetting(p)}>
                    Forget layout
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {undoId && (
        <UndoImportDialog
          batchId={undoId}
          onClose={() => setUndoId(null)}
          onUndone={(b) => {
            setUndoId(null);
            triggerToast(`Import undone. ${b.summary?.removed_on_undo ?? b.summary?.added ?? 0} rows removed from your books.`);
            void load();
          }}
        />
      )}
      {discarding && (
        <ConfirmDialog
          title="Discard this draft?"
          body={`${discarding.filename} has not been imported. Discarding deletes the uploaded file; nothing in your books changes.`}
          confirmLabel="Discard draft"
          danger
          busy={busy}
          onConfirm={() => void discard()}
          onCancel={() => setDiscarding(null)}
        />
      )}
      {forgetting && (
        <ConfirmDialog
          title="Forget this layout?"
          body={`The next file with the same columns as "${forgetting.label}" will ask you to choose the columns again. No import or transaction changes.`}
          confirmLabel="Forget layout"
          danger
          busy={busy}
          onConfirm={() => void forget()}
          onCancel={() => setForgetting(null)}
        />
      )}
    </section>
  );
}
