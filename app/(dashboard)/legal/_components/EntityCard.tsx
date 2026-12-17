"use client";

import React, { useState } from "react";
import { Building2, Pencil } from "lucide-react";
import { getLegalEntity, saveLegalEntity, toLegalError, type LegalEntityState } from "@/lib/api/legal";
import { formatDate, todayIso } from "@/lib/legal-format";
import { useLegalResource } from "@/hooks/useLegalResource";
import { useToast } from "../ToastContext";
import { useLegalAccess } from "./useLegalAccess";
import { ErrorBlock, Field, FormError, darkBtn, inputCls, secondaryBtn } from "./ui";

const NAME_MAX = 200;
const REG_NO_MAX = 60;

/**
 * The company's legal entity (gap row 8, D-LEG-31): founder and team member edit, the legal
 * advisor reads, every other role gets a 403 and so no card at all. The same data pre-fills
 * contract templates ("From your company details").
 */
export function EntityCard() {
  const { canWrite } = useLegalAccess();
  const resource = useLegalResource(getLegalEntity);
  const [editing, setEditing] = useState(false);

  if (resource.status === "forbidden") return null;
  if (resource.status === "loading") {
    return <div role="status" aria-label="Loading company details" className="h-28 rounded-modal border border-neutral-200 bg-white shadow-card animate-pulse" />;
  }
  if (resource.status === "error" || !resource.data) {
    return <ErrorBlock message={resource.error ?? "Couldn't load your company details. Try again."} onRetry={() => void resource.reload()} />;
  }

  const state = resource.data;
  const { entity } = state;

  return (
    <section aria-labelledby="entity-card-title" className="bg-white rounded-modal border border-neutral-200/90 shadow-card p-5 md:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <span className="w-10 h-10 shrink-0 rounded-card bg-brand-50 text-brand-700 flex items-center justify-center" aria-hidden="true">
            <Building2 className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h2 id="entity-card-title" className="text-lg font-display font-bold text-neutral-900">
              Company details
            </h2>
            <p className="text-sm text-neutral-500">Your legal entity. Contract templates fill these in for you.</p>
          </div>
        </div>
        {canWrite && !editing && entity && (
          <button type="button" className={secondaryBtn} onClick={() => setEditing(true)}>
            <Pencil className="w-4 h-4" aria-hidden="true" />
            Edit details
          </button>
        )}
      </div>

      {editing ? (
        <EntityForm
          state={state}
          onCancel={() => setEditing(false)}
          onSaved={(next) => {
            resource.setData(next);
            setEditing(false);
          }}
        />
      ) : entity ? (
        <dl className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3 text-sm">
          <Item label="Company name">{entity.name}</Item>
          <Item label="Entity type">{entity.entity_type_label}</Item>
          <Item label="Jurisdiction">{entity.jurisdiction_name}</Item>
          <Item label="Registration number">{entity.reg_no ?? "Not added"}</Item>
          <Item label="Formed on">{entity.formed_on ? formatDate(entity.formed_on) : "Not added"}</Item>
        </dl>
      ) : canWrite ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-dashed border-neutral-300 p-4">
          <p className="text-sm text-neutral-600">Add your company&apos;s name, type and registration number once you are formed.</p>
          <button type="button" className={darkBtn} onClick={() => setEditing(true)}>
            Add company details
          </button>
        </div>
      ) : (
        <p className="text-sm text-neutral-500">No company details added yet.</p>
      )}
    </section>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">{label}</dt>
      <dd className="text-neutral-900 font-medium break-words">{children}</dd>
    </div>
  );
}

export function EntityForm({
  state,
  onCancel,
  onSaved,
}: {
  state: LegalEntityState;
  onCancel: () => void;
  onSaved: (next: LegalEntityState) => void;
}) {
  const { triggerToast } = useToast();
  const { entity, options } = state;
  const [jurisdiction, setJurisdiction] = useState(entity?.jurisdiction ?? options.jurisdictions[0]?.code ?? "");
  const [entityType, setEntityType] = useState(entity?.entity_type ?? options.entity_types[0]?.code ?? "");
  const [name, setName] = useState(entity?.name ?? "");
  const [regNo, setRegNo] = useState(entity?.reg_no ?? "");
  const [formedOn, setFormedOn] = useState(entity?.formed_on ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const today = todayIso();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = "Enter the company's registered name.";
    if (formedOn && formedOn > today) errs.formed_on = "The formation date can't be in the future.";
    if (Object.keys(errs).length) return setFieldErrors(errs);
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      // PUT replaces the whole card: every field goes, empty ones as null, or a saved value would vanish.
      const next = await saveLegalEntity({
        jurisdiction,
        entity_type: entityType,
        name: name.trim(),
        reg_no: regNo.trim() || null,
        formed_on: formedOn || null,
      });
      triggerToast("Company details saved.");
      onSaved(next);
    } catch (err) {
      const le = toLegalError(err, "Couldn't save your company details. Try again.");
      setFieldErrors(le.fieldErrors);
      setError(Object.keys(le.fieldErrors).length > 0 ? null : le.message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4" noValidate aria-label="Company details">
      <FormError message={error} />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Field label="Company name" htmlFor="entity-name" error={fieldErrors.name}>
          <input id="entity-name" value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)} placeholder="As registered" className={inputCls} />
        </Field>
        <Field label="Entity type" htmlFor="entity-type" error={fieldErrors.entity_type}>
          <select id="entity-type" value={entityType} onChange={(e) => setEntityType(e.target.value)} className={inputCls}>
            {options.entity_types.map((t) => (
              <option key={t.code} value={t.code}>
                {t.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Jurisdiction" htmlFor="entity-jurisdiction" error={fieldErrors.jurisdiction} hint="Where the company is registered.">
          <select id="entity-jurisdiction" value={jurisdiction} onChange={(e) => setJurisdiction(e.target.value)} className={inputCls}>
            {options.jurisdictions.map((j) => (
              <option key={j.code} value={j.code}>
                {j.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Registration number (optional)" htmlFor="entity-reg-no" error={fieldErrors.reg_no}>
          <input id="entity-reg-no" value={regNo} maxLength={REG_NO_MAX} onChange={(e) => setRegNo(e.target.value)} placeholder="e.g. RC 1234567" className={inputCls} />
        </Field>
        <Field label="Formed on (optional)" htmlFor="entity-formed-on" error={fieldErrors.formed_on}>
          <input id="entity-formed-on" type="date" value={formedOn} max={today} onChange={(e) => setFormedOn(e.target.value)} className={inputCls} />
        </Field>
      </div>
      <div className="flex flex-wrap gap-3 justify-end">
        <button type="button" onClick={onCancel} className={secondaryBtn} disabled={busy}>
          Cancel
        </button>
        <button type="submit" className={darkBtn} disabled={busy}>
          {busy ? "Saving" : "Save details"}
        </button>
      </div>
    </form>
  );
}
