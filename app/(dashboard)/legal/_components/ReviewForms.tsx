"use client";

import React, { useEffect, useRef, useState } from "react";
import { UploadCloud } from "lucide-react";
import { listDocuments, listFiles, uploadFile, type DocSummary, type FileSummary } from "@/lib/api/documents";
import { toLegalError } from "@/lib/api/legal";
import { createContract, patchContract, type Contract, type CreateContractResult } from "@/lib/api/legal-contracts";
import {
  CONTRACT_ACCEPT,
  NOT_CLEAN_COPY,
  contractFileProblem,
  createErrorMessage,
  isReviewableFile,
} from "@/lib/legal-review";
import { Drawer, Field, FormError, darkBtn, inputCls, secondaryBtn } from "./ui";

const TITLE_MAX = 200;
/** A fresh upload may still be in the virus scan: retry the create a few times before giving up. */
const NOT_CLEAN_RETRIES = 5;
const NOT_CLEAN_WAIT_MS = 2000;

type Mode = "upload" | "library";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Upload a PDF or DOCX, or pick one from Documents, and queue its AI review. Founder and team member only. */
export function NewReviewDrawer({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (result: CreateContractResult) => void;
}) {
  const [mode, setMode] = useState<Mode>("upload");
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [target, setTarget] = useState(""); // "document:<id>" or "file:<id>"
  const [title, setTitle] = useState("");
  const [counterparty, setCounterparty] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | undefined>();
  const inputRef = useRef<HTMLInputElement>(null);

  const [library, setLibrary] = useState<{ documents: DocSummary[]; files: FileSummary[] } | null>(null);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (mode !== "library" || library) return;
    let live = true;
    Promise.all([listDocuments(), listFiles()])
      .then(([documents, files]) => {
        if (live) setLibrary({ documents, files: files.filter(isReviewableFile) });
      })
      .catch((err) => {
        if (live) setLibraryError(toLegalError(err, "Couldn't load your documents. Try again.").message);
      });
    return () => {
      live = false;
    };
  }, [mode, library, attempt]);

  const pickFile = (f: File | null | undefined) => {
    setError(null);
    if (!f) return;
    const problem = contractFileProblem(f);
    setFileError(problem ?? undefined);
    setFile(problem ? null : f);
  };

  /** Create, retrying while the file is still in the virus scan. */
  const createWithRetry = async (input: Parameters<typeof createContract>[0]): Promise<CreateContractResult> => {
    for (let i = 0; ; i++) {
      try {
        return await createContract(input);
      } catch (err) {
        const le = toLegalError(err);
        if (le.code !== "FILE_NOT_CLEAN" || i >= NOT_CLEAN_RETRIES) throw err;
        setBusy(NOT_CLEAN_COPY);
        await wait(NOT_CLEAN_WAIT_MS);
      }
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const extras = {
      ...(title.trim() ? { title: title.trim() } : {}),
      ...(counterparty.trim() ? { counterparty: counterparty.trim() } : {}),
    };
    try {
      if (mode === "upload") {
        if (!file) {
          setFileError("Choose a PDF or DOCX to review.");
          return;
        }
        setBusy("Uploading");
        const uploaded = await uploadFile(file);
        setBusy("Starting the review");
        onCreated(await createWithRetry({ file_id: uploaded.id, source: "upload", ...extras }));
      } else {
        if (!target) {
          setError("Pick a document to review.");
          return;
        }
        const [kind, id] = target.split(":");
        setBusy("Starting the review");
        const ref = kind === "document" ? { document_id: id } : { file_id: id };
        onCreated(await createWithRetry({ ...ref, source: "library", ...extras }));
      }
    } catch (err) {
      const le = toLegalError(err, "Couldn't start the review. Try again.");
      setError(createErrorMessage(le.code, le.message));
      setBusy(null);
    }
  };

  const tabCls = (on: boolean) =>
    `flex-1 px-3 py-2 max-md:min-h-11 rounded-input text-sm font-semibold transition-colors ${
      on ? "bg-white text-neutral-900 shadow-card" : "text-neutral-500 hover:text-neutral-800"
    }`;

  return (
    <Drawer
      title="Review a contract"
      onClose={onClose}
      footer={
        <div className="flex gap-3 justify-end">
          <button type="button" onClick={onClose} className={secondaryBtn} disabled={busy !== null}>
            Cancel
          </button>
          <button type="submit" form="new-review-form" className={darkBtn} disabled={busy !== null}>
            {busy ?? "Start review"}
          </button>
        </div>
      }
    >
      <form id="new-review-form" onSubmit={submit} className="space-y-5" noValidate>
        <div role="tablist" aria-label="Where the contract comes from" className="flex gap-1 p-1 bg-neutral-100 rounded-card">
          <button type="button" role="tab" aria-selected={mode === "upload"} className={tabCls(mode === "upload")} onClick={() => setMode("upload")}>
            Upload a file
          </button>
          <button type="button" role="tab" aria-selected={mode === "library"} className={tabCls(mode === "library")} onClick={() => setMode("library")}>
            Pick from Documents
          </button>
        </div>

        {mode === "upload" ? (
          <div className="space-y-1.5">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                pickFile(e.dataTransfer.files?.[0]);
              }}
              className={`flex flex-col items-center justify-center text-center gap-2 p-6 border-2 border-dashed rounded-card transition-colors ${
                dragOver ? "border-accent-600 bg-accent-100" : "border-neutral-200 bg-neutral-50"
              }`}
            >
              <UploadCloud className="w-7 h-7 text-neutral-400" aria-hidden="true" />
              <p className="text-sm font-semibold text-neutral-900">Drop a contract here: PDF or DOCX</p>
              <p className="text-xs text-neutral-500">Up to 15 MB. Scanned PDFs can&apos;t be read, so use the original file.</p>
              <button type="button" onClick={() => inputRef.current?.click()} className={secondaryBtn}>
                Browse files
              </button>
              {file && <p className="text-sm text-neutral-700 break-all">Selected: {file.name}</p>}
              <input
                ref={inputRef}
                type="file"
                accept={CONTRACT_ACCEPT}
                className="sr-only"
                aria-label="Contract file"
                aria-invalid={fileError ? true : undefined}
                onChange={(e) => {
                  pickFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </div>
            {fileError && <p className="text-xs font-medium text-danger-600">{fileError}</p>}
          </div>
        ) : libraryError ? (
          <div className="space-y-2">
            <FormError message={libraryError} />
            <button
              type="button"
              className={secondaryBtn}
              onClick={() => {
                setLibraryError(null);
                setAttempt((a) => a + 1);
              }}
            >
              Retry
            </button>
          </div>
        ) : !library ? (
          <p role="status" className="text-sm text-neutral-500">
            Loading your documents
          </p>
        ) : library.documents.length + library.files.length === 0 ? (
          <p className="text-sm text-neutral-500">
            Nothing in Documents can be reviewed yet. A review reads documents you wrote in Documents, and uploaded PDF or DOCX files that
            passed the virus scan.
          </p>
        ) : (
          <Field label="Document" htmlFor="review-target" hint="Documents you wrote, and PDF or DOCX files that passed the virus scan.">
            <select id="review-target" value={target} onChange={(e) => setTarget(e.target.value)} className={inputCls}>
              <option value="">Choose a document</option>
              {library.documents.length > 0 && (
                <optgroup label="Documents">
                  {library.documents.map((d) => (
                    <option key={d.id} value={`document:${d.id}`}>
                      {d.title}
                    </option>
                  ))}
                </optgroup>
              )}
              {library.files.length > 0 && (
                <optgroup label="Files">
                  {library.files.map((f) => (
                    <option key={f.id} value={`file:${f.id}`}>
                      {f.filename}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </Field>
        )}

        <Field label="Title (optional)" htmlFor="review-title" hint="Leave empty to use the file name.">
          <input id="review-title" value={title} maxLength={TITLE_MAX} onChange={(e) => setTitle(e.target.value)} className={inputCls} />
        </Field>
        <Field label="Other party (optional)" htmlFor="review-counterparty" hint="Leave empty and the review fills it in if it can.">
          <input
            id="review-counterparty"
            value={counterparty}
            maxLength={TITLE_MAX}
            onChange={(e) => setCounterparty(e.target.value)}
            className={inputCls}
          />
        </Field>

        <p className="text-xs text-neutral-500">A review uses part of today&apos;s AI allowance. Reviewing the same file again costs nothing.</p>
        <FormError message={error} />
      </form>
    </Drawer>
  );
}

/** Rename a contract and set or clear the other party. */
export function EditContractDrawer({
  contract,
  onClose,
  onSaved,
}: {
  contract: Pick<Contract, "id" | "title" | "counterparty">;
  onClose: () => void;
  onSaved: (updated: Contract) => void;
}) {
  const [title, setTitle] = useState(contract.title);
  const [counterparty, setCounterparty] = useState(contract.counterparty ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [titleError, setTitleError] = useState<string | undefined>();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setTitleError("Give the contract a title.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onSaved(await patchContract(contract.id, { title: title.trim(), counterparty: counterparty.trim() }));
    } catch (err) {
      const le = toLegalError(err, "Couldn't save. Try again.");
      setTitleError(le.fieldErrors.title);
      setError(le.message);
      setBusy(false);
    }
  };

  return (
    <Drawer
      title="Edit details"
      onClose={onClose}
      footer={
        <div className="flex gap-3 justify-end">
          <button type="button" onClick={onClose} className={secondaryBtn} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="edit-contract-form" className={darkBtn} disabled={busy}>
            {busy ? "Saving" : "Save"}
          </button>
        </div>
      }
    >
      <form id="edit-contract-form" onSubmit={submit} className="space-y-5" noValidate>
        <Field label="Title" htmlFor="contract-title" error={titleError}>
          <input
            id="contract-title"
            value={title}
            maxLength={TITLE_MAX}
            onChange={(e) => {
              setTitle(e.target.value);
              setTitleError(undefined);
            }}
            className={inputCls}
          />
        </Field>
        <Field label="Other party" htmlFor="contract-counterparty" hint="Leave empty to clear it.">
          <input
            id="contract-counterparty"
            value={counterparty}
            maxLength={TITLE_MAX}
            onChange={(e) => setCounterparty(e.target.value)}
            className={inputCls}
          />
        </Field>
        <FormError message={error} />
      </form>
    </Drawer>
  );
}
