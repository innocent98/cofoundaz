"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Send } from "lucide-react";
import { ModalDialog } from "@/components/modal-dialog";
import { ApiError } from "@/lib/api/client";
import { toLegalError } from "@/lib/api/legal";
import {
  acceptContract,
  getContract,
  getFileScanStatus,
  type AcceptInput,
  type ContractDetail,
  type ReviewStatus,
} from "@/lib/api/legal-contracts";
import {
  HIGH_RISK_CHECKBOX,
  PREPARING_PDF_COPY,
  SCAN_POLL_LIMIT_MS,
  SCAN_POLL_MS,
  SEVERITY_CHIP,
  SEVERITY_LABEL,
  UNREVIEWED_QUESTION,
  footerLine,
  highRiskQuestion,
  isPending,
  reviewProblem,
  safeSignPath,
  unreviewedBody,
} from "@/lib/legal-review";
import { useToast } from "../ToastContext";
import { SendToAdvisorDrawer } from "./RequestForms";
import { FormError, StatusChip, darkBtn, linkBtn, primaryBtn, secondaryBtn } from "./ui";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The extra fields the two accept 422s carry beside `code` (guide §4.1, §4.1b). */
function acceptGate(err: unknown): { kind: "high"; high: number } | { kind: "unreviewed"; reviewStatus: string | null } | null {
  if (!(err instanceof ApiError) || err.status !== 422) return null;
  const e = (err.data as { error?: { code?: string; high?: number; review_status?: string | null } } | null)?.error;
  if (e?.code === "HIGH_RISK_NOT_ACKNOWLEDGED") return { kind: "high", high: typeof e.high === "number" ? e.high : 0 };
  if (e?.code === "CONTRACT_NOT_REVIEWED") return { kind: "unreviewed", reviewStatus: e.review_status ?? null };
  return null;
}

/**
 * Row 39 hand-offs on the review page, founder and team member only: "Send to my legal advisor"
 * (slice 2 request, linked) and "Accept & continue to signature" (export if needed, then the
 * Documents signatures page). The dialogs are driven by the API's 422s, never by `latest_review`,
 * because the gate reads the review of the text that will be signed (guide §6).
 */
export function HandoffActions({
  contract,
  onChanged,
  onRunReview,
}: {
  contract: ContractDetail;
  onChanged: () => Promise<void>;
  onRunReview: () => void;
}) {
  const router = useRouter();
  const { triggerToast } = useToast();
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [gate, setGate] = useState<{ kind: "high"; high: number } | { kind: "unreviewed"; reviewStatus: string | null } | null>(null);
  const [acks, setAcks] = useState<AcceptInput>({});

  const archived = contract.status === "archived";

  const routeWhenClean = async (fileId: string, firstStatus: string, signPath: string | null) => {
    if (!signPath) {
      setError("Couldn't open the signing page. Open the file from Documents instead.");
      return;
    }
    let status = firstStatus;
    const started = Date.now();
    setBusy(PREPARING_PDF_COPY);
    while (status === "pending" && Date.now() - started < SCAN_POLL_LIMIT_MS) {
      await wait(SCAN_POLL_MS);
      try {
        status = await getFileScanStatus(fileId);
      } catch {
        break;
      }
    }
    if (status === "clean") {
      router.push(signPath);
      return;
    }
    setBusy(null);
    setError(
      status === "pending"
        ? "The PDF is still being checked for viruses. Try Accept again in a moment."
        : "The PDF did not pass the virus scan, so it can't be sent for signature.",
    );
  };

  const accept = async (next: AcceptInput) => {
    setGate(null);
    setError(null);
    setAcks(next);
    setBusy("Preparing");
    try {
      const res = await acceptContract(contract.id, next);
      triggerToast("Accepted. Next, send it for signature.");
      await routeWhenClean(res.file_id, res.file_scan_status, safeSignPath(res.sign_path));
    } catch (err) {
      setBusy(null);
      const g = acceptGate(err);
      if (g) {
        setGate(g);
        return;
      }
      setError(toLegalError(err, "Couldn't continue to signature. Try again.").message);
    }
  };

  return (
    <div className="bg-white rounded-modal border border-neutral-200/90 shadow-card p-5 space-y-3">
      <h2 className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Next step</h2>
      {archived ? (
        <p className="text-sm text-neutral-600">This contract is archived. Unarchive it to send it to an advisor or continue to signature.</p>
      ) : (
        <div className="flex flex-col md:flex-row gap-3">
          <button type="button" onClick={() => setSending(true)} className={`${secondaryBtn} flex-1`} disabled={busy !== null}>
            <Send className="w-4 h-4" aria-hidden="true" />
            Send to my legal advisor
          </button>
          <button type="button" onClick={() => void accept({})} className={`${primaryBtn} flex-1`} disabled={busy !== null}>
            {busy ?? "Accept & continue to signature"}
            {!busy && <ArrowRight className="w-4 h-4" aria-hidden="true" />}
          </button>
        </div>
      )}
      {busy === PREPARING_PDF_COPY && (
        <p role="status" className="text-sm text-neutral-600">
          {PREPARING_PDF_COPY}
        </p>
      )}
      <FormError message={error} />
      <p className="text-xs text-neutral-500">Accepting does not sign anything. You choose who signs on the next page.</p>

      {gate?.kind === "high" && (
        <HighRiskDialog high={gate.high} onCancel={() => setGate(null)} onConfirm={() => void accept({ ...acks, acknowledge_high_risk: true })} />
      )}
      {gate?.kind === "unreviewed" && (
        <UnreviewedDialog
          reviewStatus={gate.reviewStatus}
          onCancel={() => setGate(null)}
          onRunReview={
            isPending(gate.reviewStatus as ReviewStatus | null)
              ? undefined
              : () => {
                  setGate(null);
                  onRunReview();
                }
          }
          onConfirm={() => void accept({ ...acks, acknowledge_unreviewed: true })}
        />
      )}
      {sending && (
        <SendToAdvisorDrawer
          contract={contract}
          onClose={() => setSending(false)}
          onSent={(request) => {
            setSending(false);
            triggerToast("Sent. Your advisor has been notified.");
            void onChanged();
            router.push(`/legal/requests/${encodeURIComponent(request.id)}`);
          }}
        />
      )}
    </div>
  );
}

/** D-LEG-27, first dialog: high risk findings need an explicit read confirmation. */
function HighRiskDialog({ high, onCancel, onConfirm }: { high: number; onCancel: () => void; onConfirm: () => void }) {
  const [read, setRead] = useState(false);
  const title = "High risk findings";
  return (
    <ModalDialog
      label={title}
      onClose={onCancel}
      overlayClassName="fixed inset-0 z-[90] flex items-center justify-center bg-black/40 p-4"
      className="bg-white rounded-modal p-6 w-full max-w-md shadow-accent space-y-5 outline-none"
    >
      <h2 className="text-xl font-display font-bold text-neutral-900">{title}</h2>
      <p className="text-sm text-neutral-700">{highRiskQuestion(high)}</p>
      <label className="flex items-center gap-3 min-h-11 text-sm text-neutral-800 cursor-pointer">
        <input type="checkbox" checked={read} onChange={(e) => setRead(e.target.checked)} className="w-5 h-5 accent-accent-600" />
        {HIGH_RISK_CHECKBOX}
      </label>
      <div className="flex gap-3 justify-end">
        <button type="button" onClick={onCancel} className={secondaryBtn}>
          Go back
        </button>
        <button type="button" onClick={onConfirm} className={darkBtn} disabled={!read}>
          Continue to signature
        </button>
      </div>
    </ModalDialog>
  );
}

/** D-LEG-27, second dialog: the text to be signed has no finished review. */
function UnreviewedDialog({
  reviewStatus,
  onCancel,
  onRunReview,
  onConfirm,
}: {
  reviewStatus: string | null;
  onCancel: () => void;
  onRunReview?: () => void;
  onConfirm: () => void;
}) {
  return (
    <ModalDialog
      label={UNREVIEWED_QUESTION}
      onClose={onCancel}
      overlayClassName="fixed inset-0 z-[90] flex items-center justify-center bg-black/40 p-4"
      className="bg-white rounded-modal p-6 w-full max-w-md shadow-accent space-y-5 outline-none"
    >
      <h2 className="text-xl font-display font-bold text-neutral-900">{UNREVIEWED_QUESTION}</h2>
      <p className="text-sm text-neutral-700">{unreviewedBody(reviewStatus)}</p>
      <div className="flex flex-col md:flex-row gap-3 md:justify-end">
        <button type="button" onClick={onCancel} className={secondaryBtn}>
          Go back
        </button>
        {onRunReview && (
          <button type="button" onClick={onRunReview} className={secondaryBtn}>
            Run review
          </button>
        )}
        <button type="button" onClick={onConfirm} className={darkBtn}>
          Continue without a review
        </button>
      </div>
    </ModalDialog>
  );
}

/**
 * The advisor's read-only "AI review" on a request that came from Contract review (D-LEG-25).
 * A 404 (no link any more, cancelled request) means there is nothing to show, never an error.
 */
export function RequestAiReview({ contractId }: { contractId: string }) {
  const [state, setState] = useState<{ contract: ContractDetail | null; error: string | null; loading: boolean }>({
    contract: null,
    error: null,
    loading: true,
  });

  useEffect(() => {
    let live = true;
    getContract(contractId)
      .then((c) => live && setState({ contract: c, error: null, loading: false }))
      .catch((err) => {
        if (!live) return;
        const le = toLegalError(err, "Couldn't load the AI review.");
        setState({ contract: null, error: le.notFound || le.forbidden ? null : le.message, loading: false });
      });
    return () => {
      live = false;
    };
  }, [contractId]);

  if (state.loading) return null;
  if (state.error) return <FormError message={state.error} />;
  const review = state.contract?.latest_review;
  if (!state.contract || !review) return null;
  const problem = reviewProblem(review);

  return (
    <section aria-labelledby="request-ai-review" className="bg-white rounded-modal border border-neutral-200/90 shadow-card p-5 md:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="request-ai-review" className="text-lg font-display font-bold text-neutral-900">
          AI review
        </h2>
        <Link href={`/legal/review/${encodeURIComponent(state.contract.id)}`} className={linkBtn}>
          Open the full review
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      </div>
      {isPending(review.status) ? (
        <p className="text-sm text-neutral-600">The AI review is still reading this contract.</p>
      ) : problem ? (
        <p className="text-sm text-neutral-600">{problem}</p>
      ) : (
        <>
          {review.overview && <p className="text-sm text-neutral-800 leading-relaxed">{review.overview}</p>}
          {review.findings.length > 0 && (
            <ul className="space-y-2" aria-label="AI findings">
              {review.findings.map((f, i) => (
                <li key={i} className="flex items-start gap-2 text-sm text-neutral-800">
                  <StatusChip label={SEVERITY_LABEL[f.severity]} className={SEVERITY_CHIP[f.severity]} />
                  <span className="min-w-0">
                    <span className="font-semibold">{f.title}</span>
                    {f.clause_ref ? <span className="text-neutral-500"> · {f.clause_ref}</span> : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {review.counts && <p className="text-sm font-semibold text-neutral-800">{footerLine(review.counts)}</p>}
        </>
      )}
      <p className="text-xs text-neutral-600 leading-relaxed bg-neutral-50 border border-neutral-200 rounded-card p-3">{review.disclaimer}</p>
    </section>
  );
}
