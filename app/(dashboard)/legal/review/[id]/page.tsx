"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, ExternalLink, Pencil, RefreshCw } from "lucide-react";
import { toLegalError } from "@/lib/api/legal";
import {
  deleteContract,
  getContract,
  listReviews,
  patchContract,
  rerunReview,
  type ContractDetail,
  type Finding,
  type ReviewFull,
  type ReviewSummary,
} from "@/lib/api/legal-contracts";
import { formatTimestamp } from "@/lib/legal-format";
import {
  DELETE_COPY,
  POLL_LIMIT_MS,
  POLL_MS,
  RUNNING_COPY,
  SEVERITY_CHIP,
  SEVERITY_LABEL,
  SEVERITY_MARK,
  SOURCE_LABEL,
  STILL_WORKING_COPY,
  UNVERIFIED_COPY,
  ZERO_FINDINGS_COPY,
  categoryLabel,
  contractTypeLabel,
  createErrorMessage,
  footerLine,
  highlightSegments,
  isPending,
  reviewProblem,
  reviewStatusLabel,
  signatureChip,
} from "@/lib/legal-review";
import { FileViewer } from "@/components/documents/file-viewer";
import { ToastProvider as DocumentsToastProvider } from "@/app/(dashboard)/documents/ToastContext";
import { useLegalResource } from "@/hooks/useLegalResource";
import { useToast } from "../../ToastContext";
import { useLegalAccess } from "../../_components/useLegalAccess";
import { EditContractDrawer } from "../../_components/ReviewForms";
import { HandoffActions } from "../../_components/ContractHandoffs";
import {
  ConfirmDialog,
  ResourceGate,
  SkeletonRows,
  StatusChip,
  darkBtn,
  dangerLinkBtn,
  linkBtn,
  scrollToShown,
  secondaryBtn,
} from "../../_components/ui";

type Loaded = ContractDetail | "not_found";

export default function ContractReviewDetailPage() {
  const params = useParams<{ id: string }>();
  const id = String(params?.id ?? "");
  const router = useRouter();
  const { triggerToast } = useToast();
  const { canWrite, loading: accessLoading } = useLegalAccess();

  const load = useCallback(async (): Promise<Loaded> => {
    try {
      return await getContract(id);
    } catch (err) {
      if (toLegalError(err).notFound) return "not_found";
      throw err;
    }
  }, [id]);
  const resource = useLegalResource(load);
  const { reload } = resource;
  const contract = resource.data && resource.data !== "not_found" ? resource.data : null;
  const review = contract?.latest_review ?? null;
  const pending = isPending(review?.status);

  // Poll every 2 s while the review is queued or running, up to 90 s per review. Every reload
  // gives a new `resource.data`, which re-arms the timer.
  const [stillWorking, setStillWorking] = useState(false);
  const pollStart = useRef<{ key: string; at: number } | null>(null);
  const pollKey = review ? `${review.id}:${review.job_id}` : "";
  const snapshot = resource.data;
  useEffect(() => {
    if (!pending) return;
    if (pollStart.current?.key !== pollKey) {
      pollStart.current = { key: pollKey, at: Date.now() };
      queueMicrotask(() => setStillWorking(false));
    }
    if (Date.now() - pollStart.current.at >= POLL_LIMIT_MS) {
      queueMicrotask(() => setStillWorking(true));
      return;
    }
    const t = setTimeout(() => void reload(), POLL_MS);
    return () => clearTimeout(t);
  }, [pending, pollKey, reload, snapshot]);

  const checkAgain = () => {
    pollStart.current = { key: pollKey, at: Date.now() };
    setStillWorking(false);
    void reload();
  };

  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [viewOriginal, setViewOriginal] = useState(false);

  const runReview = async () => {
    if (!contract) return;
    setBusy("rerun");
    try {
      const res = await rerunReview(contract.id);
      triggerToast(res.deduplicated ? "Nothing changed since the last review, so it was not run again." : "Review started.");
      await reload();
    } catch (err) {
      const le = toLegalError(err, "Couldn't start the review. Try again.");
      triggerToast(createErrorMessage(le.code, le.message), "error");
    } finally {
      setBusy(null);
    }
  };

  const setArchived = async (archived: boolean) => {
    if (!contract) return;
    setBusy("archive");
    try {
      await patchContract(contract.id, { status: archived ? "archived" : "open" });
      triggerToast(archived ? "Contract archived." : "Contract restored.");
      await reload();
    } catch (err) {
      triggerToast(toLegalError(err, "Couldn't update the contract. Try again.").message, "error");
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!contract) return;
    setBusy("delete");
    try {
      await deleteContract(contract.id);
      triggerToast("Review removed. The file stays in Documents.");
      router.push("/legal/review");
    } catch (err) {
      triggerToast(toLegalError(err, "Couldn't remove the review. Try again.").message, "error");
      setBusy(null);
      setConfirmDelete(false);
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn pb-12">
      <Link href="/legal/review" className={linkBtn}>
        <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
        All contracts
      </Link>

      <ResourceGate resource={accessLoading ? { ...resource, status: "loading" } : resource} skeleton={<SkeletonRows label="Loading the review" />}>
        {(data) =>
          data === "not_found" ? (
            <div role="alert" className="bg-white rounded-modal border border-neutral-200 shadow-card p-12 text-center">
              <h1 className="text-xl font-display font-bold text-neutral-900 mb-2">This contract isn&apos;t available</h1>
              <p className="text-sm text-neutral-500 max-w-sm mx-auto">
                It may have been removed, its file may be in the Documents trash, or it is not shared with you.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="min-w-0">
                  <h1 className="text-3xl font-display font-semibold text-neutral-900 mb-1 break-words">{data.title}</h1>
                  <p className="text-sm text-neutral-600 break-words">
                    {[
                      contractTypeLabel(data.contract_type),
                      data.counterparty ? `With ${data.counterparty}` : null,
                      SOURCE_LABEL[data.source],
                      `Added ${formatTimestamp(data.created_at)}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <ContractStateLine contract={data} canWrite={canWrite} />
                </div>
                {canWrite && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <button type="button" onClick={() => setEditing(true)} className={linkBtn}>
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      Edit details
                    </button>
                    <button type="button" onClick={() => void setArchived(data.status !== "archived")} className={linkBtn} disabled={busy !== null}>
                      {data.status === "archived" ? "Unarchive" : "Archive"}
                    </button>
                    <button type="button" onClick={() => setConfirmDelete(true)} className={dangerLinkBtn} disabled={busy !== null}>
                      Delete review
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <section aria-label="Findings" className="lg:col-span-5 lg:order-2 space-y-4">
                  <FindingsPanel
                    review={review}
                    canWrite={canWrite}
                    busy={busy === "rerun"}
                    stillWorking={stillWorking}
                    onRun={() => void runReview()}
                    onCheckAgain={checkAgain}
                  />
                  {canWrite && <HandoffActions contract={data} onChanged={reload} onRunReview={() => void runReview()} />}
                  {review && <ReviewHistory contractId={data.id} latestKey={`${review.id}:${review.status}`} />}
                </section>

                <section aria-label="Contract text" className="lg:col-span-7 lg:order-1 bg-white rounded-modal border border-neutral-200/90 shadow-card">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b border-neutral-100">
                    <p className="text-sm font-semibold text-neutral-900 break-all">{data.target.name}</p>
                    <OpenOriginal contract={data} canWrite={canWrite} onViewFile={() => setViewOriginal(true)} />
                  </div>
                  <ContractText review={review} />
                </section>
              </div>

              {editing && (
                <EditContractDrawer
                  contract={data}
                  onClose={() => setEditing(false)}
                  onSaved={() => {
                    setEditing(false);
                    triggerToast("Details saved.");
                    void reload();
                  }}
                />
              )}
              {confirmDelete && (
                <ConfirmDialog
                  title="Delete this review?"
                  body={DELETE_COPY}
                  confirmLabel="Delete review"
                  danger
                  busy={busy === "delete"}
                  onConfirm={() => void remove()}
                  onCancel={() => setConfirmDelete(false)}
                />
              )}
              {viewOriginal && data.target.kind === "file" && (
                <DocumentsToastProvider>
                  <FileViewer file={{ id: data.target.id, title: data.target.name }} onClose={() => setViewOriginal(false)} />
                </DocumentsToastProvider>
              )}
            </>
          )
        }
      </ResourceGate>
    </div>
  );
}

/** "Open original": the file viewer or the Documents editor for writers; the request for the advisor. */
function OpenOriginal({ contract, canWrite, onViewFile }: { contract: ContractDetail; canWrite: boolean; onViewFile: () => void }) {
  if (canWrite) {
    if (contract.target.kind === "document") {
      return (
        <Link href={`/documents/${encodeURIComponent(contract.target.id)}`} className={linkBtn}>
          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          Open original
        </Link>
      );
    }
    return (
      <button type="button" onClick={onViewFile} className={linkBtn}>
        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
        Open original
      </button>
    );
  }
  if (contract.advisor_request_id) {
    return (
      <Link href={`/legal/requests/${encodeURIComponent(contract.advisor_request_id)}`} className={linkBtn}>
        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
        Open the request
      </Link>
    );
  }
  return null;
}

function jumpTo(id: string) {
  scrollToShown([id]);
  const el = document.getElementById(id);
  if (el) {
    el.classList.add("ring-2", "ring-accent-600");
    setTimeout(() => el.classList.remove("ring-2", "ring-accent-600"), 1500);
  }
}

/** The extracted text with verified quotes highlighted (D-LEG-26: a text pane, not a PDF viewer). */
function ContractText({ review }: { review: ReviewFull | null }) {
  const segments = useMemo(
    () => (review?.extracted_text ? highlightSegments(review.extracted_text, review.findings) : []),
    [review],
  );
  if (!review?.extracted_text) {
    return <p className="p-5 text-sm text-neutral-500">The contract text appears here once it has been read.</p>;
  }
  return (
    <div className="p-5 lg:max-h-[70vh] lg:overflow-y-auto">
      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-neutral-800 font-body">
        {segments.map((s, i) => {
          if (s.finding === null) return <React.Fragment key={i}>{s.text}</React.Fragment>;
          const f = review.findings[s.finding];
          return (
            <mark
              key={i}
              id={`finding-mark-${s.finding}`}
              title={`${SEVERITY_LABEL[f.severity]}: ${f.title}`}
              onClick={() => jumpTo(`finding-${s.finding}`)}
              className={`rounded px-0.5 text-inherit cursor-pointer transition-shadow ${SEVERITY_MARK[f.severity]}`}
            >
              {s.text}
            </mark>
          );
        })}
      </p>
    </div>
  );
}

function FindingsPanel({
  review,
  canWrite,
  busy,
  stillWorking,
  onRun,
  onCheckAgain,
}: {
  review: ReviewFull | null;
  canWrite: boolean;
  busy: boolean;
  stillWorking: boolean;
  onRun: () => void;
  onCheckAgain: () => void;
}) {
  const highlighted = useMemo(() => {
    if (!review?.extracted_text) return new Set<number>();
    return new Set(
      highlightSegments(review.extracted_text, review.findings)
        .map((s) => s.finding)
        .filter((n): n is number => n !== null),
    );
  }, [review]);

  const runButton = canWrite ? (
    <button type="button" onClick={onRun} className={darkBtn} disabled={busy}>
      <RefreshCw className="w-4 h-4" aria-hidden="true" />
      {busy ? "Starting" : "Run review"}
    </button>
  ) : null;

  if (!review) {
    return (
      <div className="bg-white rounded-modal border border-neutral-200/90 shadow-card p-5 space-y-3">
        <p className="text-sm text-neutral-700">This contract has not been reviewed yet.</p>
        {runButton}
      </div>
    );
  }

  if (isPending(review.status)) {
    return (
      <div role="status" aria-live="polite" className="bg-white rounded-modal border border-neutral-200/90 shadow-card p-5 space-y-3">
        {stillWorking ? (
          <>
            <p className="text-sm text-neutral-700">{STILL_WORKING_COPY}</p>
            <button type="button" onClick={onCheckAgain} className={secondaryBtn}>
              Check again
            </button>
          </>
        ) : (
          <div className="flex items-center gap-3">
            <span className="w-4 h-4 rounded-full border-2 border-accent-600 border-t-transparent animate-spin" aria-hidden="true" />
            <p className="text-sm text-neutral-700">{RUNNING_COPY}</p>
          </div>
        )}
      </div>
    );
  }

  const problem = reviewProblem(review);
  if (problem) {
    return (
      <div className="space-y-4">
        <div role="alert" className="bg-danger-50 border border-danger-200 rounded-modal p-5 space-y-3">
          <p className="text-sm font-semibold text-danger-700">{problem}</p>
          {runButton}
        </div>
        <Disclaimer text={review.disclaimer} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-modal border border-neutral-200/90 shadow-card p-5 space-y-2">
        <h2 className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Overview</h2>
        {review.overview && <p className="text-sm text-neutral-800 leading-relaxed">{review.overview}</p>}
        {review.governing_law && <p className="text-xs text-neutral-500">Governing law: {review.governing_law}</p>}
        {review.reviewed_at && <p className="text-xs text-neutral-500">Reviewed {formatTimestamp(review.reviewed_at)}</p>}
      </div>

      {review.findings.length === 0 ? (
        <div className="bg-white rounded-modal border border-neutral-200/90 shadow-card p-5">
          <p className="text-sm text-neutral-800">{ZERO_FINDINGS_COPY}</p>
        </div>
      ) : (
        <ol className="space-y-3" aria-label="Findings, most serious first">
          {review.findings.map((f, i) => (
            <FindingCard key={i} index={i} finding={f} highlighted={highlighted.has(i)} />
          ))}
        </ol>
      )}

      {review.counts && <p className="text-sm font-semibold text-neutral-800">{footerLine(review.counts)}</p>}

      {canWrite && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={onRun} className={secondaryBtn} disabled={busy}>
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            {busy ? "Starting" : "Run review again"}
          </button>
          <p className="text-xs text-neutral-500">Only a changed document is reviewed again; the same text costs nothing.</p>
        </div>
      )}

      <Disclaimer text={review.disclaimer} />
    </div>
  );
}

function FindingCard({ index, finding: f, highlighted }: { index: number; finding: Finding; highlighted: boolean }) {
  return (
    <li id={`finding-${index}`} className="bg-white rounded-modal border border-neutral-200/90 shadow-card p-5 space-y-2 transition-shadow">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <StatusChip label={SEVERITY_LABEL[f.severity]} className={SEVERITY_CHIP[f.severity]} />
        <span className="text-xs text-neutral-500 font-medium">
          {[categoryLabel(f.category), f.clause_ref].filter(Boolean).join(" · ")}
        </span>
      </div>
      <h3 className="text-sm font-bold text-neutral-900">{f.title}</h3>
      <p className="text-sm text-neutral-700 leading-relaxed">{f.explanation}</p>
      <p className="text-sm text-neutral-700 leading-relaxed">
        <span className="font-semibold text-neutral-900">What you could ask for: </span>
        {f.suggested_action}
      </p>
      {highlighted ? (
        <button type="button" onClick={() => jumpTo(`finding-mark-${index}`)} className={linkBtn}>
          Show in the contract
        </button>
      ) : f.excerpt_unverified ? (
        <p className="text-xs text-neutral-500">{UNVERIFIED_COPY}</p>
      ) : null}
    </li>
  );
}

function Disclaimer({ text }: { text: string }) {
  return (
    <p className="text-xs text-neutral-600 leading-relaxed bg-neutral-50 border border-neutral-200 rounded-card p-3">{text}</p>
  );
}

/** Earlier reviews of this contract, newest first. Loaded when opened. */
function ReviewHistory({ contractId, latestKey }: { contractId: string; latestKey: string }) {
  const [open, setOpen] = useState(false);
  const [reviews, setReviews] = useState<ReviewSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let live = true;
    listReviews(contractId)
      .then((r) => {
        if (live) {
          setReviews(r);
          setError(null);
        }
      })
      .catch((err) => {
        if (live) setError(toLegalError(err, "Couldn't load the history.").message);
      });
    return () => {
      live = false;
    };
  }, [open, contractId, latestKey]);

  return (
    <details
      className="bg-white rounded-modal border border-neutral-200/90 shadow-card"
      onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}
    >
      <summary className="px-5 py-3 min-h-11 flex items-center text-sm font-semibold text-neutral-800 cursor-pointer">Review history</summary>
      <div className="px-5 pb-4">
        {error ? (
          <p className="text-sm text-danger-600">{error}</p>
        ) : !reviews ? (
          <p className="text-sm text-neutral-500">Loading</p>
        ) : (
          <ul className="divide-y divide-neutral-100 text-sm">
            {reviews.map((r) => (
              <li key={r.id} className="py-2 flex flex-wrap justify-between gap-2">
                <span className="text-neutral-700">
                  {formatTimestamp(r.created_at)}
                  {r.document_version !== null ? ` · version ${r.document_version}` : ""}
                </span>
                <span className="text-neutral-500">{reviewStatusLabel(r)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

/** Archived, accepted and signed state, and the link to the advisor request if one was sent. */
function ContractStateLine({ contract, canWrite }: { contract: ContractDetail; canWrite: boolean }) {
  const sig = signatureChip(contract.signature, formatTimestamp);
  const chips: { label: string; className: string }[] = [];
  if (contract.status === "archived") chips.push({ label: "Archived", className: "bg-neutral-100 text-neutral-600 border-neutral-200" });
  if (contract.status === "accepted" && !sig) chips.push({ label: "Accepted", className: "bg-accent-100 text-accent-800 border-accent-200" });
  if (sig) chips.push(sig);
  const showRequest = canWrite && contract.advisor_request_id;
  if (!chips.length && !showRequest) return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
      {chips.map((c) => (
        <StatusChip key={c.label} label={c.label} className={c.className} />
      ))}
      {showRequest && (
        <Link href={`/legal/requests/${encodeURIComponent(contract.advisor_request_id as string)}`} className={linkBtn}>
          Sent to your legal advisor: open the request
        </Link>
      )}
    </div>
  );
}
