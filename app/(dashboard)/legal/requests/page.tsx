"use client";

import React, { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { listAdvisorRequests, isWriterRequest, type AdvisorRequest, type AdvisorRequestStatus } from "@/lib/api/legal";
import { REQUEST_STATUS_CLASS, REQUEST_STATUS_LABEL, counterpartyLine, formatTimestamp } from "@/lib/legal-format";
import { useLegalResource } from "@/hooks/useLegalResource";
import { useToast } from "../ToastContext";
import { useLegalAccess } from "../_components/useLegalAccess";
import { NewRequestDrawer } from "../_components/RequestForms";
import { EmptyBlock, PageHeader, ResourceGate, SkeletonRows, StatusChip, inputCls, primaryBtn } from "../_components/ui";

const STATUSES: AdvisorRequestStatus[] = ["requested", "in_review", "returned", "cancelled"];

export default function AdvisorRequestsPage() {
  const { canWrite, loading: accessLoading } = useLegalAccess();
  const { triggerToast } = useToast();
  const router = useRouter();
  const [statusFilter, setStatusFilter] = useState<AdvisorRequestStatus | "">("");
  const load = useCallback(() => listAdvisorRequests(statusFilter), [statusFilter]);
  const resource = useLegalResource(load);
  const [creating, setCreating] = useState(false);

  const filtered = statusFilter !== "";

  return (
    <div className="space-y-6 animate-fadeIn pb-12">
      <PageHeader
        title="Advisor requests"
        subtitle={
          canWrite
            ? "Ask a legal advisor in your workspace to review a document and return a marked-up draft."
            : "Documents your founders have asked you to review."
        }
        action={
          canWrite ? (
            <button type="button" onClick={() => setCreating(true)} className={primaryBtn}>
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>New request</span>
            </button>
          ) : undefined
        }
      />

      <div className="space-y-1">
        <label htmlFor="request-status-filter" className="sr-only">
          Filter by status
        </label>
        <select
          id="request-status-filter"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as AdvisorRequestStatus | "")}
          className={`${inputCls} !w-auto`}
        >
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {REQUEST_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </div>

      <ResourceGate resource={accessLoading ? { ...resource, status: "loading" } : resource} skeleton={<SkeletonRows label="Loading advisor requests" />}>
        {(requests) => (
          <div className="bg-white rounded-modal border border-neutral-200/90 shadow-card overflow-hidden">
            {requests.length === 0 ? (
              filtered ? (
                <EmptyBlock title="No requests match this filter" body="Clear the filter to see the rest." />
              ) : canWrite ? (
                <EmptyBlock title="No advisor requests yet" body="Pick a document and a legal advisor, and add a note on what to look at first.">
                  <button type="button" onClick={() => setCreating(true)} className={primaryBtn}>
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    New request
                  </button>
                </EmptyBlock>
              ) : (
                <EmptyBlock title="Nothing to review yet" body="When a founder asks you to review a document, it appears here." />
              )
            ) : (
              <>
                <ul className="md:hidden divide-y divide-neutral-100" aria-label="Advisor requests">
                  {requests.map((r) => (
                    <li key={r.id} className="p-4 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <Link href={`/legal/requests/${encodeURIComponent(r.id)}`} className="min-w-0 min-h-11 inline-flex items-center font-semibold text-neutral-900 break-words hover:underline">
                          {r.subject}
                        </Link>
                        <StatusChip label={REQUEST_STATUS_LABEL[r.status]} className={REQUEST_STATUS_CLASS[r.status]} />
                      </div>
                      <p className="text-xs text-neutral-500 break-words">{r.attachment.title}</p>
                      <p className="text-xs text-neutral-500">{counterpartyLine(r)}</p>
                      <RowMeta r={r} />
                    </li>
                  ))}
                </ul>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[760px]">
                    <thead>
                      <tr className="bg-neutral-50/50 border-b border-neutral-100 text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                        <th className="py-4 px-6">Subject</th>
                        <th className="py-4 px-6">Document</th>
                        <th className="py-4 px-6">{canWrite ? "Advisor" : "Requested by"}</th>
                        <th className="py-4 px-6">Status</th>
                        <th className="py-4 px-6">{canWrite ? "Comments" : "Updated"}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 text-sm">
                      {requests.map((r) => (
                        <tr key={r.id} className="hover:bg-neutral-50/60 transition-colors">
                          <td className="py-4 px-6 font-semibold text-neutral-900">
                            <Link href={`/legal/requests/${encodeURIComponent(r.id)}`} className="hover:underline">
                              {r.subject}
                            </Link>
                          </td>
                          <td className="py-4 px-6 text-neutral-600 break-words">{r.attachment.title}</td>
                          <td className="py-4 px-6 text-neutral-600">{counterpartyLine(r).replace(/^(Advisor: |Requested by )/, "")}</td>
                          <td className="py-4 px-6">
                            <StatusChip label={REQUEST_STATUS_LABEL[r.status]} className={REQUEST_STATUS_CLASS[r.status]} />
                          </td>
                          <td className="py-4 px-6 text-neutral-600">
                            {isWriterRequest(r) ? r.comment_count : r.updated_at ? formatTimestamp(r.updated_at) : ""}
                          </td>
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
        <NewRequestDrawer
          onClose={() => setCreating(false)}
          onCreated={async (created) => {
            setCreating(false);
            triggerToast("Request sent. Your advisor has been notified.");
            router.push(`/legal/requests/${created.id}`);
          }}
        />
      )}
    </div>
  );
}

function RowMeta({ r }: { r: AdvisorRequest }) {
  return (
    <p className="text-xs text-neutral-500">
      {isWriterRequest(r) ? `${r.comment_count} ${r.comment_count === 1 ? "comment" : "comments"}` : r.updated_at ? `Updated ${formatTimestamp(r.updated_at)}` : ""}
    </p>
  );
}
