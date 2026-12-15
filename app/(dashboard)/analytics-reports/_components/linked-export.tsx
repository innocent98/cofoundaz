"use client";

import React, { useEffect, useState } from "react";
import { getExport, toAnalyticsError, type ExportRow } from "@/lib/api/analytics";
import { cardCls } from "./ui";

// The id comes from the URL, so only a real UUID is allowed into the API path.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Loaded = { id: string; row: ExportRow | null; message: string | null };

/**
 * The target of a notification link (`/exports?highlight=<id>`) that is not on the pages already loaded
 * (older than the newest 50). Fetches that one export by id and shows it above the history. When the API
 * says it is gone (expired or not yours), says so plainly instead of leaving the founder with no row.
 * Renders nothing while `onPage` is true or when there is no id.
 */
export function LinkedExport({
  id,
  onPage,
  children,
}: {
  id: string | null;
  onPage: boolean;
  children: (row: ExportRow) => React.ReactNode;
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const needed = Boolean(id) && UUID.test(id ?? "") && !onPage;

  useEffect(() => {
    if (!id || !needed) return;
    let cancelled = false;
    getExport(id).then(
      (row) => {
        if (!cancelled) setLoaded({ id, row, message: null });
      },
      (err) => {
        if (!cancelled) {
          setLoaded({ id, row: null, message: toAnalyticsError(err, "Couldn't open that export. Try again.").message });
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [id, needed]);

  if (!needed || !loaded || loaded.id !== id) return null;

  if (!loaded.row) {
    return (
      <div role="status" className={`${cardCls} p-4 space-y-1`}>
        <p className="text-sm font-semibold text-neutral-900">We couldn&apos;t open the export from your link</p>
        <p className="text-xs text-neutral-600">
          {loaded.message} Exports are kept for a limited time. Look for it in the history below, or make the report again.
        </p>
      </div>
    );
  }
  return (
    <section aria-label="Export from your link" className={`${cardCls} p-4 space-y-2 ring-2 ring-accent-600`} id={`exp-linked-${loaded.row.id}`}>
      <p className="text-xs font-semibold text-neutral-500">This export is older than the history shown below</p>
      {children(loaded.row)}
    </section>
  );
}
