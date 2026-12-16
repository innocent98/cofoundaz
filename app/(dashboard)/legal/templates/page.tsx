"use client";

import React, { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { listLegalTemplates, type LegalTemplateCard } from "@/lib/api/legal-templates";
import { GENERATE_BUDGET_COPY, MORE_IN_DOCUMENTS, isUnreviewed, jurisdictionLabel } from "@/lib/legal-templates-format";
import { useLegalResource } from "@/hooks/useLegalResource";
import { useToast } from "../ToastContext";
import { useLegalAccess } from "../_components/useLegalAccess";
import { DraftChip, GenerateDrawer } from "../_components/TemplateForms";
import { PageHeader, ResourceGate, SkeletonRows, StatusChip, linkBtn } from "../_components/ui";

export default function LegalTemplatesPage() {
  const { canWrite, loading: accessLoading } = useLegalAccess();
  const { triggerToast } = useToast();
  const router = useRouter();
  const load = useCallback(() => listLegalTemplates(), []);
  const resource = useLegalResource(load);
  const [active, setActive] = useState<LegalTemplateCard | null>(null);

  return (
    <div className="space-y-8 animate-fadeIn pb-12">
      <PageHeader
        title="Contract templates"
        subtitle={
          canWrite
            ? "Pick a standard contract, answer a short form, and get a draft that opens already being checked by the AI review."
            : "The standard contracts founders in this workspace can draft from."
        }
      />

      <ResourceGate
        resource={accessLoading ? { ...resource, status: "loading" } : resource}
        skeleton={<SkeletonRows label="Loading templates" />}
      >
        {(catalogue) => (
          <>
            <p className="text-xs text-neutral-600 leading-relaxed bg-neutral-50 border border-neutral-200 rounded-card p-3">
              {catalogue.disclaimer}
            </p>

            {catalogue.groups.length === 0 ? (
              <p className="text-sm text-neutral-500">No templates are available yet.</p>
            ) : (
              catalogue.groups.map((g) => (
                <section key={g.key} aria-labelledby={`group-${g.key}`} className="space-y-3">
                  <div>
                    <h2 id={`group-${g.key}`} className="text-xs font-bold uppercase tracking-wider text-accent-600">
                      {g.label}
                    </h2>
                    {g.note && <p className="text-sm text-neutral-600 mt-1">{g.note}</p>}
                  </div>
                  <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {g.templates.map((t) => (
                      <li
                        key={t.key}
                        className="bg-white rounded-modal border border-neutral-200/90 p-5 shadow-card flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-2">
                          <h3 className="font-semibold text-base text-neutral-900">{t.name}</h3>
                          <p className="text-sm text-neutral-600">{t.one_liner}</p>
                          <div className="flex flex-wrap gap-1.5" aria-label="Jurisdictions">
                            {t.jurisdictions.map((j) => (
                              <StatusChip key={j} label={jurisdictionLabel(j)} className="bg-neutral-50 text-neutral-700 border-neutral-200" />
                            ))}
                          </div>
                          {isUnreviewed(t.review_status) && <DraftChip />}
                        </div>
                        {canWrite && (
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={() => setActive(t)}
                              aria-label={`Use template: ${t.name}`}
                              className="inline-flex items-center gap-1 max-md:min-h-11 text-sm font-semibold text-neutral-900 hover:text-accent-600 transition-colors"
                            >
                              Use template
                              <ArrowRight className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              ))
            )}

            {canWrite && (
              <Link href="/documents/templates" className={linkBtn}>
                {MORE_IN_DOCUMENTS}
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            )}
          </>
        )}
      </ResourceGate>

      {active && (
        <GenerateDrawer
          template={active}
          onClose={() => setActive(null)}
          onGenerated={(result) => {
            setActive(null);
            if (result.review.status === "skipped_budget") triggerToast(GENERATE_BUDGET_COPY);
            else triggerToast("Draft created. The AI review is reading it now.");
            router.push(`/legal/review/${encodeURIComponent(result.contract.id)}`);
          }}
        />
      )}
    </div>
  );
}
