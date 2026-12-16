"use client";

import React, { useCallback, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Download } from "lucide-react";
import {
  cancelAdvisorRequest,
  downloadRequestDocument,
  getAdvisorRequest,
  isWriterRequest,
  toLegalError,
  type AdvisorRequest,
} from "@/lib/api/legal";
import {
  REQUEST_STATUS_CLASS,
  REQUEST_STATUS_LABEL,
  advisorDisplayName,
  counterpartyLine,
  formatTimestamp,
  requestIsOpen,
  returnedCopy,
} from "@/lib/legal-format";
import { useLegalResource } from "@/hooks/useLegalResource";
import { useToast } from "../../ToastContext";
import { useLegalAccess } from "../../_components/useLegalAccess";
import { ReviewedDraftDialog } from "../../_components/RequestForms";
import { RequestThread } from "../../_components/RequestThread";
import { RequestAiReview } from "../../_components/ContractHandoffs";
import { ConfirmDialog, EmptyBlock, ResourceGate, SkeletonRows, StatusChip, darkBtn, primaryBtn, secondaryBtn } from "../../_components/ui";

type Loaded = { request: AdvisorRequest } | { missing: true };

export default function AdvisorRequestPage() {
  const { id } = useParams<{ id: string }>();
  const { canWrite } = useLegalAccess();
  const { triggerToast } = useToast();

  // A 404 is one answer for "no such request" and "not yours": show it as not available, never as a crash.
  const load = useCallback(async (): Promise<Loaded> => {
    try {
      return { request: await getAdvisorRequest(id) };
    } catch (err) {
      if (toLegalError(err).notFound) return { missing: true };
      throw err;
    }
  }, [id]);
  const resource = useLegalResource(load);
  const [gone, setGone] = useState(false);
  const markGone = useCallback(async () => setGone(true), []);

  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [returning, setReturning] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const download = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      await downloadRequestDocument(id);
    } catch (err) {
      const le = toLegalError(err, "Couldn't download that document. Try again.");
      triggerToast(le.notFound ? "That document isn't available. The request may have been cancelled." : le.message, "error");
    } finally {
      setDownloading(false);
    }
  };

  const cancel = async () => {
    setCancelBusy(true);
    try {
      const updated = await cancelAdvisorRequest(id);
      resource.setData({ request: updated });
      triggerToast("Request cancelled. The advisor can no longer open the document.");
      setConfirmCancel(false);
    } catch (err) {
      const le = toLegalError(err, "Couldn't cancel this request. Try again.");
      if (le.notFound) setGone(true);
      else triggerToast(le.message, "error");
      setConfirmCancel(false);
      // REQUEST_CANCELLED / REQUEST_COMPLETE: the request moved on, so show it as it now is.
      if (le.code === "REQUEST_CANCELLED" || le.code === "REQUEST_COMPLETE") await resource.reload();
    } finally {
      setCancelBusy(false);
    }
  };

  const back = (
    <Link href="/legal/requests" className="inline-flex items-center gap-1.5 max-md:min-h-11 text-sm font-semibold text-brand-800 hover:underline">
      <ArrowLeft className="w-4 h-4" aria-hidden="true" />
      Advisor requests
    </Link>
  );

  const notAvailable = (
    <div className="space-y-4">
      {back}
      <div className="bg-white rounded-modal border border-neutral-200/90 shadow-card">
        <EmptyBlock title="This request isn't available" body="It may have been removed, or it isn't one of yours. Go back to the list to see the requests you can open.">
          <Link href="/legal/requests" className={secondaryBtn}>
            Back to requests
          </Link>
        </EmptyBlock>
      </div>
    </div>
  );

  if (gone) return notAvailable;

  return (
    <ResourceGate resource={resource} skeleton={<SkeletonRows rows={3} label="Loading request" />}>
      {(loaded) => {
        if ("missing" in loaded) return notAvailable;
        const r = loaded.request;
        const open = requestIsOpen(r.status);
        const writer = isWriterRequest(r);
        return (
          <div className="space-y-6 animate-fadeIn pb-12">
            {back}
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
              <div className="min-w-0 space-y-2">
                <h1 className="text-3xl font-display font-semibold text-neutral-900 break-words">{r.subject}</h1>
                <p className="text-sm text-neutral-600">{counterpartyLine(r)}</p>
              </div>
              <div className="shrink-0 self-start">
                <StatusChip label={REQUEST_STATUS_LABEL[r.status]} className={REQUEST_STATUS_CLASS[r.status]} />
              </div>
            </div>

            {r.status === "returned" && r.returned_file && (
              <div role="status" className="bg-brand-50 border border-brand-200 rounded-modal px-5 py-4 space-y-1">
                <p className="text-sm font-semibold text-brand-800">
                  {writer
                    ? returnedCopy(r.advisor.name, r.attachment.title, r.comment_count)
                    : `You returned ${r.attachment.title}${r.returned_at ? ` on ${formatTimestamp(r.returned_at)}` : ""}.`}
                </p>
                <p className="text-sm text-neutral-700 break-words">Reviewed draft: {r.returned_file.filename}</p>
                {writer && (
                  <Link href="/documents" className="inline-flex items-center max-md:min-h-11 text-sm font-semibold text-brand-800 hover:underline">
                    Open it in Documents
                  </Link>
                )}
              </div>
            )}
            {r.status === "cancelled" && (
              <div role="status" className="bg-neutral-100 border border-neutral-200 rounded-modal px-5 py-4 text-sm text-neutral-700">
                This request was cancelled{r.cancelled_at ? ` on ${formatTimestamp(r.cancelled_at)}` : ""}. The document is no longer shared, and the thread below is kept for the record.
              </div>
            )}

            <section aria-labelledby="request-details-title" className="bg-white rounded-modal border border-neutral-200/90 shadow-card p-5 md:p-6 space-y-4">
              <h2 id="request-details-title" className="text-lg font-display font-bold text-neutral-900">
                Document
              </h2>
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <p className="text-sm font-semibold text-neutral-900 break-words min-w-0">
                  {r.attachment.title}
                  <span className="ml-2 text-xs font-normal text-neutral-500">{r.attachment.kind === "document" ? "Cofoundaz document, downloads as PDF" : "Uploaded file"}</span>
                </p>
                {r.status !== "cancelled" && (
                  <button type="button" onClick={() => void download()} className={secondaryBtn} disabled={downloading}>
                    <Download className="w-4 h-4" aria-hidden="true" />
                    {downloading ? "Downloading" : "Download"}
                  </button>
                )}
              </div>
              {r.note && (
                <div className="space-y-1">
                  <p className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Note</p>
                  <p className="text-sm text-neutral-800 whitespace-pre-wrap break-words">{r.note}</p>
                </div>
              )}
              {r.created_at && <p className="text-xs text-neutral-500">Requested {formatTimestamp(r.created_at)}</p>}

              <div className="flex flex-wrap gap-3 pt-1">
                {!writer && r.status !== "cancelled" && (
                  <button type="button" onClick={() => setReturning(true)} className={primaryBtn}>
                    {r.status === "returned" ? "Send another draft" : "Upload reviewed draft"}
                  </button>
                )}
                {writer && canWrite && open && (
                  <button type="button" onClick={() => setConfirmCancel(true)} className={darkBtn}>
                    Cancel request
                  </button>
                )}
              </div>
            </section>

            {r.contract_id && r.status !== "cancelled" && <RequestAiReview contractId={r.contract_id} />}

            <RequestThread requestId={r.id} open={r.status !== "cancelled"} onPosted={resource.reload} onGone={markGone} />

            {confirmCancel && (
              <ConfirmDialog
                title="Cancel this request?"
                body={`${writer ? advisorDisplayName(r.advisor.name).replace("Your legal advisor", "The advisor") : "The advisor"} will lose access to ${r.attachment.title} and can't comment or return a draft. The thread stays readable. A cancelled request can't be reopened; raise a new one instead.`}
                confirmLabel="Cancel request"
                cancelLabel="Keep request"
                danger
                busy={cancelBusy}
                onConfirm={() => void cancel()}
                onCancel={() => setConfirmCancel(false)}
              />
            )}
            {returning && (
              <ReviewedDraftDialog
                request={r}
                onClose={() => setReturning(false)}
                onReturned={async (updated) => {
                  setReturning(false);
                  resource.setData({ request: updated });
                  triggerToast("Draft returned. The founder has been notified.");
                }}
                onGone={async () => {
                  setReturning(false);
                  setGone(true);
                }}
                onRefresh={async () => {
                  setReturning(false);
                  await resource.reload();
                }}
              />
            )}
          </div>
        );
      }}
    </ResourceGate>
  );
}
