"use client";

import React, { useEffect, useState } from "react";
import { toLegalError } from "@/lib/api/legal";
import {
  generateFromTemplate,
  getLegalTemplate,
  type GenerateResult,
  type LegalFormField,
  type LegalTemplateCard,
  type LegalTemplateDetail,
} from "@/lib/api/legal-templates";
import { createErrorMessage } from "@/lib/legal-review";
import {
  DRAFT_CHIP,
  TEMPLATE_GONE_COPY,
  isUnreviewed,
  jurisdictionLabel,
  sourceChip,
  valuesFieldErrors,
} from "@/lib/legal-templates-format";
import { Drawer, FormError, StatusChip, darkBtn, inputCls, labelCls, secondaryBtn } from "./ui";

const TITLE_MAX = 200;

/** D-LEG-20: shown wherever `review_status` is not `reviewed`. Wraps on phones; not uppercase (it is a sentence). */
export function DraftChip() {
  return (
    <span className="inline-block text-[11px] font-semibold leading-snug px-2.5 py-1 rounded-full border bg-warning-50 text-warning-800 border-warning-100">
      {DRAFT_CHIP}
    </span>
  );
}

/**
 * The generator: one input per template field (from `form.fields`), prefilled from the workspace
 * with a chip saying where each value came from. Generate creates the draft in Documents, a
 * contract and a queued review (API L3-C). Founder and team member only.
 */
export function GenerateDrawer({
  template,
  onClose,
  onGenerated,
}: {
  template: LegalTemplateCard;
  onClose: () => void;
  onGenerated: (result: GenerateResult) => void;
}) {
  const [detail, setDetail] = useState<LegalTemplateDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [values, setValues] = useState<Record<string, string>>({});
  const [title, setTitle] = useState("");
  const [counterparty, setCounterparty] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    let live = true;
    getLegalTemplate(template.key)
      .then((d) => {
        if (!live) return;
        setDetail(d);
        setValues(Object.fromEntries(d.form.fields.map((f) => [f.key, f.value ?? ""])));
      })
      .catch((err) => {
        if (!live) return;
        const le = toLegalError(err, "Couldn't load this template. Try again.");
        setLoadError(le.notFound ? TEMPLATE_GONE_COPY : le.message);
      });
    return () => {
      live = false;
    };
  }, [template.key, attempt]);

  const setValue = (key: string, v: string) => {
    setValues((s) => ({ ...s, [key]: v }));
    setFieldErrors((e) => (e[key] ? { ...e, [key]: "" } : e));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setError(null);
    // The API refuses every empty required field (422, one entry each); say so before the round trip.
    const missing: Record<string, string> = {};
    for (const f of detail.form.fields) {
      if (f.required && !values[f.key]?.trim()) missing[f.key] = `Fill in ${f.label}.`;
    }
    if (Object.keys(missing).length) {
      setFieldErrors(missing);
      setError("Fill in the highlighted fields.");
      return;
    }
    setBusy(true);
    try {
      const sent: Record<string, string> = {};
      for (const f of detail.form.fields) if (values[f.key]?.trim()) sent[f.key] = values[f.key].trim();
      onGenerated(
        await generateFromTemplate(template.key, {
          values: sent,
          ...(title.trim() ? { title: title.trim() } : {}),
          ...(counterparty.trim() ? { counterparty: counterparty.trim() } : {}),
        }),
      );
    } catch (err) {
      const le = toLegalError(err, "Couldn't create the draft. Try again.");
      setFieldErrors(valuesFieldErrors(le.fieldErrors));
      setError(le.notFound ? TEMPLATE_GONE_COPY : createErrorMessage(le.code, le.message));
      setBusy(false);
    }
  };

  return (
    <Drawer
      title={template.name}
      onClose={onClose}
      footer={
        detail ? (
          <div className="flex gap-3 justify-end">
            <button type="button" onClick={onClose} className={secondaryBtn} disabled={busy}>
              Cancel
            </button>
            <button type="submit" form="generate-form" className={darkBtn} disabled={busy}>
              {busy ? "Creating the draft" : "Generate draft"}
            </button>
          </div>
        ) : undefined
      }
    >
      <div className="space-y-2">
        <p className="text-sm text-neutral-600">{template.one_liner}</p>
        <div className="flex flex-wrap gap-1.5">
          {template.jurisdictions.map((j) => (
            <StatusChip key={j} label={jurisdictionLabel(j)} className="bg-neutral-50 text-neutral-700 border-neutral-200" />
          ))}
          {isUnreviewed(template.review_status) && <DraftChip />}
        </div>
      </div>

      {loadError ? (
        <div className="space-y-2">
          <FormError message={loadError} />
          {loadError !== TEMPLATE_GONE_COPY && (
            <button
              type="button"
              className={secondaryBtn}
              onClick={() => {
                setLoadError(null);
                setAttempt((a) => a + 1);
              }}
            >
              Retry
            </button>
          )}
        </div>
      ) : !detail ? (
        <p role="status" className="text-sm text-neutral-500">
          Loading the template
        </p>
      ) : (
        <form id="generate-form" onSubmit={submit} className="space-y-5" noValidate>
          {detail.form.fields.map((f) => (
            <TemplateField key={f.key} field={f} value={values[f.key] ?? ""} error={fieldErrors[f.key]} onChange={(v) => setValue(f.key, v)} />
          ))}
          <div className="space-y-1.5">
            <label htmlFor="generate-title" className={labelCls}>
              Draft title (optional)
            </label>
            <input
              id="generate-title"
              value={title}
              maxLength={TITLE_MAX}
              placeholder={detail.name}
              onChange={(e) => setTitle(e.target.value)}
              className={inputCls}
              aria-describedby="generate-title-hint"
            />
            <p id="generate-title-hint" className="text-xs text-neutral-500">
              Leave empty to use the template name.
            </p>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="generate-counterparty" className={labelCls}>
              Other party (optional)
            </label>
            <input
              id="generate-counterparty"
              value={counterparty}
              maxLength={TITLE_MAX}
              onChange={(e) => setCounterparty(e.target.value)}
              className={inputCls}
              aria-describedby="generate-counterparty-hint"
            />
            <p id="generate-counterparty-hint" className="text-xs text-neutral-500">
              Shown on your list of contracts.
            </p>
          </div>
          <p className="text-xs text-neutral-500">
            The draft is saved in Documents and opens in Contract review, where an AI review reads it. The review uses part of
            today&apos;s AI allowance.
          </p>
          <p className="text-xs text-neutral-600 leading-relaxed bg-neutral-50 border border-neutral-200 rounded-card p-3">
            {detail.disclaimer}
          </p>
          <FormError message={error} />
        </form>
      )}
    </Drawer>
  );
}

function TemplateField({
  field: f,
  value,
  error,
  onChange,
}: {
  field: LegalFormField;
  value: string;
  error?: string;
  onChange: (v: string) => void;
}) {
  const id = `field-${f.key}`;
  const chip = sourceChip(value === f.value ? f.source : null);
  const describedBy = error ? `${id}-error` : undefined;
  const common = {
    id,
    value,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value),
    className: inputCls,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy,
    "aria-required": f.required || undefined,
  };
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className={labelCls}>
          {f.label}
          {f.required ? "" : " (optional)"}
        </label>
        {chip && <span className="text-[11px] font-semibold text-accent-800 bg-accent-100 rounded-full px-2 py-0.5">{chip}</span>}
      </div>
      {f.type === "longtext" ? (
        <textarea {...common} rows={3} />
      ) : (
        <input {...common} type={f.type === "date" ? "date" : "text"} />
      )}
      {error && (
        <p id={`${id}-error`} className="text-xs font-medium text-danger-600">
          {error}
        </p>
      )}
    </div>
  );
}
