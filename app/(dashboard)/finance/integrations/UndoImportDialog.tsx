"use client";

import React, { useEffect, useRef, useState } from "react";
import { getImport, toImportError, undoImport, type ImportBatch } from "@/lib/api/finance-import";
import { undoText } from "@/lib/finance/importMapping";
import { FormError, LoadingBlock, Modal, dangerBtn, secondaryBtn } from "../_components/ui";

/**
 * Undo a whole import (D-FIN-IMP-3). The counts come from GET /imports/{id} (`undo` block: rows that go and
 * how many were re-categorised since), so the dialog never states a stale number.
 */
export function UndoImportDialog({
  batchId,
  onClose,
  onUndone,
}: {
  batchId: string;
  onClose: () => void;
  onUndone: (batch: ImportBatch) => void;
}) {
  const [batch, setBatch] = useState<ImportBatch | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // A ref, not state: a double click lands before React re-renders the disabled button.
  const inFlight = useRef(false);

  useEffect(() => {
    let live = true;
    getImport(batchId)
      .then((b) => live && setBatch(b))
      .catch((err) => live && setLoadError(toImportError(err, "Couldn't load this import. Try again.").message));
    return () => {
      live = false;
    };
  }, [batchId]);

  const allowed = batch?.status === "imported" && batch.undo?.allowed !== false;

  const confirm = async () => {
    if (inFlight.current || !batch) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      const done = await undoImport(batch.id);
      onUndone(done);
    } catch (err) {
      setError(toImportError(err, "Couldn't undo this import. Try again.").message);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return (
    <Modal title="Undo this import?" onClose={busy ? () => undefined : onClose}>
      {!batch && !loadError && <LoadingBlock label="Loading the import" />}
      <FormError message={loadError} />
      {batch && (
        <>
          {allowed ? (
            <p className="text-sm text-neutral-600">{undoText(batch)}</p>
          ) : (
            <p className="text-sm text-neutral-600">
              {batch.status === "undone"
                ? "This import was already undone."
                : "The 30 days to undo this import are over; it is permanent."}
            </p>
          )}
          <FormError message={error} />
        </>
      )}
      <div className="flex gap-3 justify-end">
        <button type="button" onClick={onClose} className={secondaryBtn} disabled={busy}>
          {allowed ? "Keep the import" : "Close"}
        </button>
        {allowed && (
          <button type="button" onClick={() => void confirm()} className={dangerBtn} disabled={busy}>
            {busy ? "Undoing" : "Undo import"}
          </button>
        )}
      </div>
    </Modal>
  );
}
