"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ModalDialog } from "@/components/modal-dialog";
import { listDocuments, listFiles, type DocSummary, type FileSummary } from "@/lib/api/documents";
import { listMembers, memberLabel, type TeamMember } from "@/lib/api/members";
import {
  REVIEWED_DRAFT_ACCEPT,
  createAdvisorRequest,
  reviewedDraftProblem,
  toLegalError,
  uploadReviewedDraft,
  type AdvisorRequest,
  type WriterAdvisorRequest,
} from "@/lib/api/legal";
import { sendToAdvisor } from "@/lib/api/legal-contracts";
import { Drawer, Field, FormError, darkBtn, inputCls, labelCls, secondaryBtn } from "./ui";

const SUBJECT_MAX = 200;
const NOTE_MAX = 2000;

interface Options {
  advisors: TeamMember[];
  documents: DocSummary[];
  /** Uploaded files that passed the virus scan: the API refuses any other with a 422. */
  files: FileSummary[];
}

/** Ask a legal advisor in this workspace to review one document. Founder and team member only. */
export function NewRequestDrawer({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (request: WriterAdvisorRequest) => Promise<void>;
}) {
  const [options, setOptions] = useState<Options | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    Promise.all([listMembers(), listDocuments(), listFiles()])
      .then(([members, documents, files]) => {
        if (!live) return;
        setOptions({
          advisors: members.filter((m) => m.role === "legal_advisor"),
          documents,
          files: files.filter((f) => f.scan_status === "clean"),
        });
      })
      .catch((err) => {
        if (live) setLoadError(toLegalError(err, "Couldn't load your documents and advisors. Try again.").message);
      });
    return () => {
      live = false;
    };
  }, [attempt]);

  const [subject, setSubject] = useState("");
  const [subjectTouched, setSubjectTouched] = useState(false);
  const [target, setTarget] = useState(""); // "document:<id>" or "file:<id>"
  const [advisorId, setAdvisorId] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const titleOf = useMemo(() => {
    const map = new Map<string, string>();
    options?.documents.forEach((d) => map.set(`document:${d.id}`, d.title));
    options?.files.forEach((f) => map.set(`file:${f.id}`, f.filename));
    return map;
  }, [options]);

  const clearError = (key: string) => setFieldErrors((e) => (e[key] ? { ...e, [key]: "" } : e));

  const pickTarget = (value: string) => {
    setTarget(value);
    clearError("target");
    // Offer a subject from the document until the user writes their own.
    if (!subjectTouched) setSubject(value ? `Review of ${titleOf.get(value) ?? ""}`.trim().slice(0, SUBJECT_MAX) : "");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !options) return;
    const next: Record<string, string> = {};
    if (!subject.trim()) next.subject = "Enter a subject.";
    if (!target) next.target = "Choose the document to review.";
    if (!advisorId) next.advisor_user_id = "Choose a legal advisor.";
    if (Object.keys(next).length > 0) return setFieldErrors(next);
    const [kind, id] = target.split(":");
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      const created = await createAdvisorRequest({
        subject: subject.trim(),
        advisor_user_id: advisorId,
        ...(note.trim() ? { note: note.trim() } : {}),
        ...(kind === "document" ? { document_id: id } : { file_id: id }),
      });
      await onCreated(created);
    } catch (err) {
      const le = toLegalError(err, "Couldn't send this request. Try again.");
      const fe = { ...le.fieldErrors };
      // The API names the offending field as document_id / file_id; the form has one picker for both.
      if (fe.document_id || fe.file_id) fe.target = fe.document_id ?? fe.file_id;
      if (le.notFound) fe.target = "That document is no longer available. Choose another.";
      setFieldErrors(fe);
      setError(Object.keys(fe).length > 0 ? null : le.message);
      setBusy(false);
    }
  };

  const noAdvisors = options !== null && options.advisors.length === 0;
  const noDocs = options !== null && options.documents.length === 0 && options.files.length === 0;

  return (
    <Drawer
      title="Ask an advisor to review"
      onClose={onClose}
      footer={
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className={`${secondaryBtn} flex-1`} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="request-form" className={`${darkBtn} flex-1`} disabled={busy || options === null || noAdvisors || noDocs}>
            {busy ? "Sending" : "Send request"}
          </button>
        </div>
      }
    >
      {loadError ? (
        <div role="alert" className="space-y-3">
          <FormError message={loadError} />
          <button type="button" className={secondaryBtn} onClick={() => { setLoadError(null); setAttempt((n) => n + 1); }}>
            Retry
          </button>
        </div>
      ) : options === null ? (
        <p role="status" className="text-sm text-neutral-500">Loading your documents and advisors</p>
      ) : (
        <form id="request-form" onSubmit={(e) => void submit(e)} className="space-y-5" noValidate>
          <FormError message={error} />
          {noAdvisors && (
            <p role="status" className="text-sm text-neutral-600 bg-neutral-50 border border-neutral-200 rounded-input px-3 py-2">
              No legal advisor is in this workspace yet. Invite one from Team with the Legal Advisor role, then come back.
            </p>
          )}
          {noDocs && (
            <p role="status" className="text-sm text-neutral-600 bg-neutral-50 border border-neutral-200 rounded-input px-3 py-2">
              There is nothing to review yet. Add a document or upload a file in Documents first.
            </p>
          )}
          <Field label="Document to review" htmlFor="request-target" error={fieldErrors.target} hint="Uploaded files appear once their virus scan has passed.">
            <select id="request-target" value={target} onChange={(e) => pickTarget(e.target.value)} className={inputCls} disabled={noDocs}>
              <option value="">Choose a document</option>
              {options.documents.length > 0 && (
                <optgroup label="Documents">
                  {options.documents.map((d) => (
                    <option key={d.id} value={`document:${d.id}`}>
                      {d.title}
                    </option>
                  ))}
                </optgroup>
              )}
              {options.files.length > 0 && (
                <optgroup label="Uploaded files">
                  {options.files.map((f) => (
                    <option key={f.id} value={`file:${f.id}`}>
                      {f.filename}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </Field>
          <Field label="Legal advisor" htmlFor="request-advisor" error={fieldErrors.advisor_user_id}>
            <select id="request-advisor" value={advisorId} onChange={(e) => {
                setAdvisorId(e.target.value);
                clearError("advisor_user_id");
              }} className={inputCls} disabled={noAdvisors}>
              <option value="">Choose an advisor</option>
              {options.advisors.map((a) => (
                <option key={a.user_id} value={a.user_id}>
                  {memberLabel(a)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Subject" htmlFor="request-subject" error={fieldErrors.subject}>
            <input
              id="request-subject"
              value={subject}
              maxLength={SUBJECT_MAX}
              onChange={(e) => {
                setSubject(e.target.value);
                setSubjectTouched(true);
                clearError("subject");
              }}
              placeholder="e.g. Please check clause 7 before we sign"
              className={inputCls}
            />
          </Field>
          <Field label="Note to the advisor (optional)" htmlFor="request-note" error={fieldErrors.note} hint="What should they look at first?">
            <textarea
              id="request-note"
              value={note}
              maxLength={NOTE_MAX}
              onChange={(e) => setNote(e.target.value)}
              rows={4}
              className={inputCls}
            />
          </Field>
        </form>
      )}
    </Drawer>
  );
}

const dialogOverlay = "fixed inset-0 z-[90] flex items-center justify-center bg-black/40 p-4";
const dialogPanel = "bg-white rounded-modal p-6 w-full max-w-md shadow-accent space-y-5 outline-none";

/** The advisor sends back a reviewed draft. A second upload replaces the pointer; earlier drafts are kept. */
export function ReviewedDraftDialog({
  request,
  onClose,
  onReturned,
  onGone,
  onRefresh,
}: {
  request: AdvisorRequest;
  onClose: () => void;
  onReturned: (request: AdvisorRequest) => Promise<void>;
  /** The request is no longer yours (404): the page says so. */
  onGone: () => Promise<void>;
  /** The request changed under us (cancelled): the page reloads it. */
  onRefresh: () => Promise<void>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const again = request.status === "returned";

  const pick = (f: File | null) => {
    setFile(f);
    setFileError(f ? reviewedDraftProblem(f) : null);
  };

  const upload = async () => {
    if (!file) return setFileError("Choose a file first.");
    if (busy || fileError) return;
    setBusy(true);
    setError(null);
    try {
      await onReturned(await uploadReviewedDraft(request.id, file));
    } catch (err) {
      const le = toLegalError(err, "Couldn't upload that file. Try again.");
      if (le.notFound) return void onGone();
      setError(le.message);
      setBusy(false);
      if (le.code === "REQUEST_CANCELLED") void onRefresh();
    }
  };

  const title = again ? "Send another draft" : "Upload reviewed draft";
  return (
    <ModalDialog label={title} onClose={onClose} overlayClassName={dialogOverlay} className={dialogPanel}>
      <h2 className="text-xl font-display font-bold text-neutral-900">{title}</h2>
      <p className="text-sm text-neutral-600">
        {request.attachment.title}. The founder is told when you return it.{again ? " Your earlier drafts are kept." : ""}
      </p>
      <FormError message={error} />
      <div className="space-y-1.5">
        <label htmlFor="reviewed-draft-file" className="text-xs font-bold text-neutral-500 uppercase tracking-wider">
          Reviewed draft
        </label>
        <input
          id="reviewed-draft-file"
          ref={input}
          type="file"
          accept={REVIEWED_DRAFT_ACCEPT}
          onChange={(e) => pick(e.target.files?.[0] ?? null)}
          className="block w-full text-sm text-neutral-700 file:mr-3 file:rounded-card file:border file:border-neutral-200 file:bg-white file:px-3 file:py-2 file:text-sm file:font-semibold"
        />
        <p className="text-xs text-neutral-500">PDF, Word, Excel, PowerPoint, image, text, CSV or Markdown, up to 15 MB.{file ? ` Selected: ${file.name}` : ""}</p>
        {fileError && <p className="text-xs font-medium text-danger-600">{fileError}</p>}
      </div>
      <div className="flex gap-3 justify-end">
        <button type="button" onClick={onClose} className={secondaryBtn} disabled={busy}>
          Cancel
        </button>
        <button type="button" onClick={() => void upload()} className={darkBtn} disabled={busy || fileError !== null}>
          {busy ? "Uploading" : "Return draft"}
        </button>
      </div>
    </ModalDialog>
  );
}

/**
 * "Send to my legal advisor" from Contract review (row 39, API L3-C). The slice 2 request, with the
 * contract's own document fixed and the subject set by the API ("Review: {title}"); only the
 * advisor and an optional note are asked. The advisor also sees the AI review (D-LEG-25).
 */
export function SendToAdvisorDrawer({
  contract,
  onClose,
  onSent,
}: {
  contract: { id: string; title: string; target: { name: string } };
  onClose: () => void;
  onSent: (request: WriterAdvisorRequest) => void;
}) {
  const [advisors, setAdvisors] = useState<TeamMember[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [advisorId, setAdvisorId] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    let live = true;
    listMembers()
      .then((members) => {
        if (live) setAdvisors(members.filter((m) => m.role === "legal_advisor"));
      })
      .catch((err) => {
        if (live) setLoadError(toLegalError(err, "Couldn't load your legal advisors. Try again.").message);
      });
    return () => {
      live = false;
    };
  }, [attempt]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!advisorId) return setFieldErrors({ advisor_user_id: "Choose a legal advisor." });
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      const res = await sendToAdvisor(contract.id, { advisor_user_id: advisorId, ...(note.trim() ? { note: note.trim() } : {}) });
      onSent(res.advisor_request);
    } catch (err) {
      const le = toLegalError(err, "Couldn't send this to your advisor. Try again.");
      const fe = { ...le.fieldErrors };
      // An unscanned file is a 422 on file_id (slice 2's rule): there is no file picker here, so show it on the form.
      const fileProblem = fe.file_id ?? fe.document_id;
      delete fe.file_id;
      delete fe.document_id;
      setFieldErrors(fe);
      setError(fileProblem ?? (Object.keys(fe).length > 0 ? null : le.message));
      setBusy(false);
    }
  };

  const noAdvisors = advisors !== null && advisors.length === 0;

  return (
    <Drawer
      title="Send to my legal advisor"
      onClose={onClose}
      footer={
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className={`${secondaryBtn} flex-1`} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="send-advisor-form" className={`${darkBtn} flex-1`} disabled={busy || advisors === null || noAdvisors}>
            {busy ? "Sending" : "Send request"}
          </button>
        </div>
      }
    >
      {loadError ? (
        <div role="alert" className="space-y-3">
          <FormError message={loadError} />
          <button type="button" className={secondaryBtn} onClick={() => { setLoadError(null); setAttempt((n) => n + 1); }}>
            Retry
          </button>
        </div>
      ) : advisors === null ? (
        <p role="status" className="text-sm text-neutral-500">Loading your legal advisors</p>
      ) : (
        <form id="send-advisor-form" onSubmit={(e) => void submit(e)} className="space-y-5" noValidate>
          <FormError message={error} />
          {noAdvisors && (
            <p role="status" className="text-sm text-neutral-600 bg-neutral-50 border border-neutral-200 rounded-input px-3 py-2">
              No legal advisor is in this workspace yet. Invite one from Team with the Legal Advisor role, then come back.
            </p>
          )}
          <div className="space-y-1">
            <p className={labelCls}>Document</p>
            <p className="text-sm text-neutral-900 break-words">{contract.target.name}</p>
            <p className="text-xs text-neutral-500">Subject: Review: {contract.title}</p>
          </div>
          <Field label="Legal advisor" htmlFor="send-advisor" error={fieldErrors.advisor_user_id}>
            <select
              id="send-advisor"
              value={advisorId}
              onChange={(e) => {
                setAdvisorId(e.target.value);
                setFieldErrors((f) => ({ ...f, advisor_user_id: "" }));
              }}
              className={inputCls}
              disabled={noAdvisors}
            >
              <option value="">Choose an advisor</option>
              {advisors.map((a) => (
                <option key={a.user_id} value={a.user_id}>
                  {memberLabel(a)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Note (optional)" htmlFor="send-note" error={fieldErrors.note} hint="What should they look at first?">
            <textarea id="send-note" value={note} maxLength={NOTE_MAX} rows={4} onChange={(e) => setNote(e.target.value)} className={inputCls} />
          </Field>
          <p className="text-xs text-neutral-600 bg-neutral-50 border border-neutral-200 rounded-input px-3 py-2">
            Your advisor will also see the AI review of this contract.
          </p>
        </form>
      )}
    </Drawer>
  );
}
