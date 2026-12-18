"use client";

import React, { useEffect, useRef, useState } from "react";
import { ModalDialog } from "@/components/modal-dialog";
import { listMembers, memberLabel, type TeamMember } from "@/lib/api/members";
import { listDocuments, listFiles, type DocSummary, type FileSummary } from "@/lib/api/documents";
import {
  addComplianceLink,
  createComplianceItem,
  removeComplianceLink,
  proofFileProblem,
  toLegalError,
  updateComplianceItem,
  uploadComplianceProof,
  type ComplianceInput,
  type ComplianceItem,
  type Recurrence,
} from "@/lib/api/legal";
import { RECURRENCE_LABEL, formatDate, linkLabel } from "@/lib/legal-format";
import { Drawer, Field, FormError, darkBtn, inputCls, secondaryBtn } from "./ui";

const RECURRENCES: Recurrence[] = ["none", "monthly", "quarterly", "annually"];

/** Create or edit a filing. Status is never edited here: marking done has its own flow. */
export function FilingDrawer({
  item,
  onClose,
  onSaved,
  onGone,
}: {
  item: ComplianceItem | null;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
  /** The filing was deleted elsewhere: the page closes this, says so and refreshes the list. */
  onGone: () => Promise<void>;
}) {
  const isEdit = item !== null;
  const [title, setTitle] = useState(item?.title ?? "");
  const [authority, setAuthority] = useState(item?.authority ?? "");
  const [dueOn, setDueOn] = useState(item?.due_on ?? "");
  const [recurrence, setRecurrence] = useState<Recurrence>(item?.recurrence ?? "none");
  const [ownerId, setOwnerId] = useState(item?.owner_id ?? "");
  const owners = useOwnerOptions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const errs: Record<string, string> = {};
    if (!title.trim()) errs.title = "Enter what is being filed.";
    if (!dueOn) errs.due_on = "Pick a due date.";
    if (Object.keys(errs).length) return setFieldErrors(errs);
    setBusy(true);
    setError(null);
    setFieldErrors({});
    const input: ComplianceInput = { title: title.trim(), authority: authority.trim() || null, due_on: dueOn, recurrence };
    // Send the owner only when it changed (null clears it): a former owner then never blocks an unrelated edit.
    const prevOwner = item?.owner_id ?? "";
    if (ownerId !== prevOwner) input.owner_id = ownerId || null;
    try {
      if (item) await updateComplianceItem(item.id, input);
      else await createComplianceItem(input);
      await onSaved(item ? "Filing updated." : "Filing added.");
    } catch (err) {
      const le = toLegalError(err, "Couldn't save this filing. Try again.");
      if (le.notFound) return void onGone();
      setFieldErrors(le.fieldErrors);
      setError(le.message);
      setBusy(false);
    }
  };

  return (
    <Drawer
      title={isEdit ? "Edit filing" : "Add filing"}
      onClose={onClose}
      footer={
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className={`${secondaryBtn} flex-1`} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="filing-form" className={`${darkBtn} flex-1`} disabled={busy}>
            {busy ? "Saving" : isEdit ? "Save changes" : "Save filing"}
          </button>
        </div>
      }
    >
      <form id="filing-form" onSubmit={(e) => void submit(e)} className="space-y-5" noValidate>
        <FormError message={error} />
        <Field label="Filing" htmlFor="filing-title" error={fieldErrors.title}>
          <input id="filing-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. VAT return" className={inputCls} />
        </Field>
        <Field label="Authority (optional)" htmlFor="filing-authority" error={fieldErrors.authority}>
          <input id="filing-authority" value={authority} onChange={(e) => setAuthority(e.target.value)} placeholder="e.g. FIRS" className={inputCls} />
        </Field>
        <Field
          label="Due date"
          htmlFor="filing-due"
          error={fieldErrors.due_on}
          hint="A date that has already passed is fine: the filing shows as overdue straight away."
        >
          <input id="filing-due" type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} className={inputCls} />
        </Field>
        <Field
          label="Repeats"
          htmlFor="filing-recurrence"
          error={fieldErrors.recurrence}
          hint="When you mark a repeating filing done, the next one is created for you."
        >
          <select id="filing-recurrence" value={recurrence} onChange={(e) => setRecurrence(e.target.value as Recurrence)} className={inputCls}>
            {RECURRENCES.map((r) => (
              <option key={r} value={r}>
                {RECURRENCE_LABEL[r]}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Owner (optional)"
          htmlFor="filing-owner"
          error={fieldErrors.owner_id ?? owners.error ?? undefined}
          hint={
            item?.owner && !item.owner.active && ownerId === item.owner_id
              ? "The current owner has left this workspace or changed role. Pick a new owner."
              : "A founder or team member. They are notified when you assign them."
          }
        >
          <select id="filing-owner" value={ownerId} onChange={(e) => setOwnerId(e.target.value)} className={inputCls} disabled={owners.members === null}>
            <option value="">{owners.members === null ? "Loading members" : "No owner"}</option>
            {item?.owner && !owners.members?.some((m) => m.user_id === item.owner?.id) && (
              <option value={item.owner.id}>{item.owner.active ? item.owner.name : "Former member"}</option>
            )}
            {owners.members?.map((m) => (
              <option key={m.user_id} value={m.user_id}>
                {memberLabel(m)}
              </option>
            ))}
          </select>
        </Field>
      </form>
    </Drawer>
  );
}

/** Founders and team members only: the API refuses any other owner with a 422. */
function useOwnerOptions(): { members: TeamMember[] | null; error: string | null } {
  const [members, setMembers] = useState<TeamMember[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    listMembers()
      .then((all) => {
        if (live) setMembers(all.filter((m) => m.role === "founder" || m.role === "team_member"));
      })
      .catch(() => {
        if (!live) return;
        setMembers([]);
        setError("Couldn't load your team. You can still save without an owner.");
      });
    return () => {
      live = false;
    };
  }, []);
  return { members, error };
}

function ProofPicker({ file, onPick, error }: { file: File | null; onPick: (f: File | null) => void; error: string | null }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="space-y-1.5">
      <label htmlFor="proof-file" className="text-xs font-bold text-neutral-500 uppercase tracking-wider">
        Proof of filing
      </label>
      <input
        id="proof-file"
        ref={ref}
        type="file"
        accept="image/png,image/jpeg,application/pdf"
        onChange={(e) => onPick(e.target.files?.[0] ?? null)}
        className="block w-full text-sm text-neutral-700 file:mr-3 file:rounded-card file:border file:border-neutral-200 file:bg-white file:px-3 file:py-2 file:text-sm file:font-semibold"
      />
      <p className="text-xs text-neutral-500">PNG, JPEG or PDF, up to 10 MB.{file ? ` Selected: ${file.name}` : ""}</p>
      {error && <p className="text-xs font-medium text-danger-600">{error}</p>}
    </div>
  );
}

const dialogOverlay = "fixed inset-0 z-[90] flex items-center justify-center bg-black/40 p-4";
const dialogPanel = "bg-white rounded-modal p-6 w-full max-w-md shadow-accent space-y-5 outline-none";

/** Mark a filing done, optionally attaching proof first. Proof is never required. */
export function MarkDoneDialog({
  item,
  onClose,
  onDone,
  onGone,
}: {
  item: ComplianceItem;
  onClose: () => void;
  onDone: (item: ComplianceItem) => Promise<void>;
  onGone: () => Promise<void>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = (f: File | null) => {
    setFile(f);
    setFileError(f ? proofFileProblem(f) : null);
  };

  const confirm = async () => {
    if (busy || fileError) return;
    setBusy(true);
    setError(null);
    try {
      // Proof goes up first: if it is rejected the filing stays open and nothing is half done.
      if (file) await uploadComplianceProof(item.id, file);
      await updateComplianceItem(item.id, { status: "done" });
      await onDone(item);
    } catch (err) {
      const le = toLegalError(err, "Couldn't mark this done. Try again.");
      if (le.notFound) return void onGone();
      setError(le.message);
      setBusy(false);
    }
  };

  return (
    <ModalDialog label="Mark filing done" onClose={onClose} overlayClassName={dialogOverlay} className={dialogPanel}>
      <h2 className="text-xl font-display font-bold text-neutral-900">Mark as done</h2>
      <p className="text-sm text-neutral-600">
        {item.title}, due {formatDate(item.due_on)}.
        {item.recurrence !== "none" && ` This filing repeats ${RECURRENCE_LABEL[item.recurrence].toLowerCase()}, so the next one is added for you.`}
      </p>
      <FormError message={error} />
      <ProofPicker file={file} onPick={pick} error={fileError} />
      <p className="text-xs text-neutral-500">Proof is optional. You can attach it later.</p>
      <div className="flex gap-3 justify-end">
        <button type="button" onClick={onClose} className={secondaryBtn} disabled={busy}>
          Cancel
        </button>
        <button type="button" onClick={() => void confirm()} className={darkBtn} disabled={busy || fileError !== null}>
          {busy ? "Saving" : "Mark done"}
        </button>
      </div>
    </ModalDialog>
  );
}

/** Attach or replace proof without changing the filing's status. */
export function ProofDialog({
  item,
  onClose,
  onUploaded,
  onGone,
}: {
  item: ComplianceItem;
  onClose: () => void;
  onUploaded: () => Promise<void>;
  onGone: () => Promise<void>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = (f: File | null) => {
    setFile(f);
    setFileError(f ? proofFileProblem(f) : null);
  };

  const upload = async () => {
    if (!file) return setFileError("Choose a file first.");
    if (busy || fileError) return;
    setBusy(true);
    setError(null);
    try {
      await uploadComplianceProof(item.id, file);
      await onUploaded();
    } catch (err) {
      const le = toLegalError(err, "Couldn't upload that file. Try again.");
      if (le.notFound) return void onGone();
      setError(le.message);
      setBusy(false);
    }
  };

  return (
    <ModalDialog label={item.proof_url ? "Replace proof" : "Attach proof"} onClose={onClose} overlayClassName={dialogOverlay} className={dialogPanel}>
      <h2 className="text-xl font-display font-bold text-neutral-900">{item.proof_url ? "Replace proof" : "Attach proof"}</h2>
      <p className="text-sm text-neutral-600">
        {item.title}. This does not change the filing&apos;s status.{item.proof_url ? " The current file is replaced." : ""}
      </p>
      <FormError message={error} />
      <ProofPicker file={file} onPick={pick} error={fileError} />
      <div className="flex gap-3 justify-end">
        <button type="button" onClick={onClose} className={secondaryBtn} disabled={busy}>
          Cancel
        </button>
        <button type="button" onClick={() => void upload()} className={darkBtn} disabled={busy || fileError !== null}>
          {busy ? "Uploading" : "Upload"}
        </button>
      </div>
    </ModalDialog>
  );
}

/**
 * Linked documents on a filing (gap row 22, D-LEG-32): founder and team member add and remove
 * documents or uploaded files from Documents. Each write returns the whole item, so the dialog
 * redraws from the reply and hands it to the page.
 */
export function LinksDialog({
  item,
  onClose,
  onChanged,
  onGone,
}: {
  item: ComplianceItem;
  onClose: () => void;
  onChanged: (item: ComplianceItem) => void;
  onGone: () => Promise<void>;
}) {
  const [current, setCurrent] = useState(item);
  const [docs, setDocs] = useState<{ documents: DocSummary[]; files: FileSummary[] } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [target, setTarget] = useState(""); // "document:<id>" or "file:<id>"
  const [busy, setBusy] = useState<string | null>(null); // "add" or a link id
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([listDocuments(), listFiles()])
      .then(([documents, files]) => {
        if (live) setDocs({ documents, files: files.filter((f) => f.scan_status === "clean") });
      })
      .catch((err) => {
        if (live) setLoadError(toLegalError(err, "Couldn't load your documents. Try again.").message);
      });
    return () => {
      live = false;
    };
  }, [attempt]);

  const linked = new Set(current.links.map((l) => (l.kind === "document" ? `document:${l.document_id}` : `file:${l.file_id}`)));
  const choices = docs
    ? [
        ...docs.documents.map((d) => ({ value: `document:${d.id}`, label: d.title })),
        ...docs.files.map((f) => ({ value: `file:${f.id}`, label: f.filename })),
      ].filter((c) => !linked.has(c.value))
    : [];

  const apply = (next: ComplianceItem) => {
    setCurrent(next);
    onChanged(next);
  };

  const add = async () => {
    if (!target || busy) return;
    const [kind, id] = target.split(":");
    setBusy("add");
    setError(null);
    try {
      apply(await addComplianceLink(current.id, kind === "document" ? { document_id: id } : { file_id: id }));
      setTarget("");
    } catch (err) {
      const le = toLegalError(err, "Couldn't link that document. Try again.");
      if (le.notFound) {
        // The filing or the document went away; re-check which before blaming the filing.
        setError("That document or filing is no longer available. Refresh and try again.");
      } else {
        setError(le.fieldErrors[""] ?? le.message);
      }
    } finally {
      setBusy(null);
    }
  };

  const remove = async (linkId: string) => {
    if (busy) return;
    setBusy(linkId);
    setError(null);
    try {
      apply(await removeComplianceLink(current.id, linkId));
    } catch (err) {
      const le = toLegalError(err, "Couldn't remove that link. Try again.");
      if (le.notFound) return void onGone();
      setError(le.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Drawer
      title="Linked documents"
      onClose={onClose}
      footer={
        <button type="button" onClick={onClose} className={`${secondaryBtn} w-full`}>
          Done
        </button>
      }
    >
      <p className="text-sm text-neutral-600">
        {current.title}, due {formatDate(current.due_on)}. Attach the filing receipt, a resolution or anything else from Documents.
      </p>
      <FormError message={error} />
      {current.links.length === 0 ? (
        <p className="text-sm text-neutral-500">No documents linked yet.</p>
      ) : (
        <ul className="divide-y divide-neutral-100 rounded-card border border-neutral-200" aria-label="Linked documents">
          {current.links.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="min-w-0 text-sm">
                <span className={`block break-words font-medium ${l.trashed ? "line-through text-neutral-400" : "text-neutral-900"}`}>{linkLabel(l)}</span>
                <span className="block text-xs text-neutral-500">{l.kind === "file" ? "Uploaded file" : "Document"}</span>
              </span>
              <button
                type="button"
                onClick={() => void remove(l.id)}
                disabled={busy !== null}
                aria-label={`Remove ${l.name ?? "link"}`}
                className="shrink-0 inline-flex items-center min-h-11 px-2 text-xs font-bold text-danger-600 hover:underline disabled:opacity-50"
              >
                {busy === l.id ? "Removing" : "Remove"}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="space-y-2">
        <label htmlFor="link-target" className="text-xs font-bold text-neutral-500 uppercase tracking-wider">
          Add from Documents
        </label>
        {loadError ? (
          <div className="space-y-2">
            <FormError message={loadError} />
            <button type="button" className={secondaryBtn} onClick={() => { setLoadError(null); setAttempt((n) => n + 1); }}>
              Retry
            </button>
          </div>
        ) : (
          <div className="flex flex-col md:flex-row gap-2">
            <select
              id="link-target"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              disabled={docs === null || choices.length === 0}
              className={inputCls}
            >
              <option value="">
                {docs === null ? "Loading documents" : choices.length === 0 ? "Nothing else to link" : "Choose a document or file"}
              </option>
              {choices.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
            <button type="button" className={darkBtn} onClick={() => void add()} disabled={!target || busy !== null}>
              {busy === "add" ? "Linking" : "Link"}
            </button>
          </div>
        )}
      </div>
    </Drawer>
  );
}
