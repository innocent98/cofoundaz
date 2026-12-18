"use client";

import React, { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileSearch } from "lucide-react";
import { listContracts, type Contract } from "@/lib/api/legal-contracts";
import { formatTimestamp } from "@/lib/legal-format";
import { SEVERITY_CHIP, SOURCE_LABEL, contractTypeLabel, reviewStatusLabel, signatureChip } from "@/lib/legal-review";
import { useLegalResource } from "@/hooks/useLegalResource";
import { useToast } from "../ToastContext";
import { useLegalAccess } from "../_components/useLegalAccess";
import { NewReviewDrawer } from "../_components/ReviewForms";
import { EmptyBlock, PageHeader, ResourceGate, SkeletonRows, StatusChip, primaryBtn } from "../_components/ui";

/** Chip colour for a row: the most serious finding, or neutral while pending or failed. */
function rowChipClass(c: Contract): string {
  const r = c.latest_review;
  if (r?.status === "ready" && r.counts) {
    if (r.counts.high > 0) return SEVERITY_CHIP.high;
    if (r.counts.caution > 0) return SEVERITY_CHIP.caution;
    return SEVERITY_CHIP.fyi;
  }
  if (r?.status === "failed") return SEVERITY_CHIP.high;
  return "bg-accent-100 text-accent-800 border-accent-200";
}

/** Accepted / awaiting signature / signed, read from the contract (API L3-C). */
function StateChip({ c }: { c: Contract }) {
  const sig = signatureChip(c.signature, formatTimestamp);
  if (sig) return <StatusChip label={sig.label} className={sig.className} />;
  if (c.status === "accepted") return <StatusChip label="Accepted" className="bg-accent-100 text-accent-800 border-accent-200" />;
  return null;
}

function rowMeta(c: Contract): string {
  return [contractTypeLabel(c.contract_type), c.counterparty, SOURCE_LABEL[c.source]].filter(Boolean).join(" · ");
}

export default function ContractReviewListPage() {
  const { canWrite, loading: accessLoading } = useLegalAccess();
  const { triggerToast } = useToast();
  const router = useRouter();
  const [showArchived, setShowArchived] = useState(false);
  const load = useCallback(() => listContracts(showArchived), [showArchived]);
  const resource = useLegalResource(load);
  const [creating, setCreating] = useState(false);

  const newButton = (
    <button type="button" onClick={() => setCreating(true)} className={primaryBtn}>
      <FileSearch className="w-4 h-4" aria-hidden="true" />
      <span>Review a contract</span>
    </button>
  );

  return (
    <div className="space-y-6 animate-fadeIn pb-12">
      <PageHeader
        title="Contract review"
        subtitle={
          canWrite
            ? "Upload a contract, or pick one from Documents, and get its unusual or one-sided terms explained in plain language."
            : "Contracts a founder sent you with an advisor request, with their AI review."
        }
        action={canWrite ? newButton : undefined}
      />

      {canWrite && (
        <label className="inline-flex items-center gap-2 max-md:min-h-11 text-sm text-neutral-600 cursor-pointer">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
            className="w-4 h-4 accent-accent-600"
          />
          Show archived
        </label>
      )}

      <ResourceGate
        resource={accessLoading ? { ...resource, status: "loading" } : resource}
        skeleton={<SkeletonRows label="Loading contracts" />}
      >
        {(contracts) => (
          <div className="bg-white rounded-modal border border-neutral-200/90 shadow-card overflow-hidden">
            {contracts.length === 0 ? (
              canWrite ? (
                <EmptyBlock
                  title="Never sign blind again."
                  body="Upload a contract someone sent you, or pick one from Documents. The review explains unusual or one-sided terms in plain language. It is AI-assisted guidance, not legal advice."
                >
                  {newButton}
                </EmptyBlock>
              ) : (
                <EmptyBlock
                  title="Nothing to review yet"
                  body="When a founder sends you a contract with an advisor request, it appears here with its AI review."
                />
              )
            ) : (
              <>
                <ul className="md:hidden divide-y divide-neutral-100" aria-label="Contracts">
                  {contracts.map((c) => (
                    <li key={c.id} className="p-4 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <Link
                          href={`/legal/review/${encodeURIComponent(c.id)}`}
                          className="min-w-0 min-h-11 inline-flex items-center font-semibold text-neutral-900 break-words hover:underline"
                        >
                          {c.title}
                        </Link>
                        {c.status === "archived" && <StatusChip label="Archived" className="bg-neutral-100 text-neutral-600 border-neutral-200" />}
                      </div>
                      <p className="text-xs text-neutral-500 break-words">{rowMeta(c)}</p>
                      <div className="flex items-center justify-between gap-3">
                        <span className="flex flex-wrap gap-1.5">
                          <StatusChip label={reviewStatusLabel(c.latest_review)} className={rowChipClass(c)} />
                          <StateChip c={c} />
                        </span>
                        <span className="text-xs text-neutral-500">{formatTimestamp(c.created_at)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[760px]">
                    <thead>
                      <tr className="bg-neutral-50/50 border-b border-neutral-100 text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                        <th className="py-4 px-6">Contract</th>
                        <th className="py-4 px-6">Other party</th>
                        <th className="py-4 px-6">Review</th>
                        <th className="py-4 px-6">Added</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 text-sm">
                      {contracts.map((c) => (
                        <tr key={c.id} className="hover:bg-neutral-50/60 transition-colors">
                          <td className="py-4 px-6">
                            <Link href={`/legal/review/${encodeURIComponent(c.id)}`} className="font-semibold text-neutral-900 hover:underline">
                              {c.title}
                            </Link>
                            <p className="text-xs text-neutral-500 mt-0.5">
                              {[contractTypeLabel(c.contract_type), SOURCE_LABEL[c.source]].filter(Boolean).join(" · ")}
                              {c.status === "archived" ? " · Archived" : ""}
                            </p>
                          </td>
                          <td className="py-4 px-6 text-neutral-600 break-words">{c.counterparty ?? ""}</td>
                          <td className="py-4 px-6">
                            <span className="flex flex-wrap gap-1.5">
                              <StatusChip label={reviewStatusLabel(c.latest_review)} className={rowChipClass(c)} />
                              <StateChip c={c} />
                            </span>
                          </td>
                          <td className="py-4 px-6 text-neutral-600">{formatTimestamp(c.created_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}
      </ResourceGate>

      {creating && (
        <NewReviewDrawer
          onClose={() => setCreating(false)}
          onCreated={(result) => {
            setCreating(false);
            triggerToast(result.deduplicated ? "This file was already reviewed. Opening that review." : "Review started.");
            router.push(`/legal/review/${encodeURIComponent(result.contract.id)}`);
          }}
        />
      )}
    </div>
  );
}
