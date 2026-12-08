'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';
import { ModalDialog } from '@/components/modal-dialog';
import { apiErrorInfo } from '@/lib/api/api-error';
import {
  ASSUMPTIONS_ALREADY_ADDED,
  BRIEF_VERSION_CONFLICT,
  CANVAS_VERSION_CONFLICT,
  NOTHING_NEW_TO_PUSH,
  ideaBriefApi,
  type AssumptionPushResult,
  type CanvasPushResult,
  type CanvasType,
  type IdeaBrief,
  type IdeaClarity,
  areaLabel,
  levelFromClarity,
} from '@/lib/api/idea-brief';

/**
 * Confirm-first pushes (guide §16-20): a dry run shows exactly what will be added,
 * then the real push is sent with the SAME brief `version`. If the brief changed in
 * between, the API answers 409 BRIEF_VERSION_CONFLICT and writes nothing: we re-read
 * the brief, re-run the dry run and show the new list.
 */

export const CANVASES: Record<CanvasType, { label: string; href: string }> = {
  lean: { label: 'Lean Canvas', href: '/business-builder/lean-canvas' },
  business_model: { label: 'Business Model Canvas', href: '/business-builder/business-model-canvas' },
};

const BLOCK_LABELS: Record<string, string> = {
  problem: 'Problem',
  customer_segments: 'Customer segments',
  solution: 'Solution',
  unique_value_proposition: 'Unique value proposition',
  value_propositions: 'Value propositions',
};
/** Canvas block -> the brief area its text comes from (mirrors the API's CANVAS_MAP, push.py). */
const BLOCK_AREA: Record<string, string> = {
  problem: 'problem',
  customer_segments: 'customer',
  solution: 'solution',
  unique_value_proposition: 'solution',
  value_propositions: 'solution',
};

/** Brief areas behind the previewed blocks that are still Rough, in block order, without repeats. */
export function roughAreasFor(blocks: string[], clarity: IdeaClarity): string[] {
  const out: string[] = [];
  for (const b of blocks) {
    const area = BLOCK_AREA[b];
    if (area && levelFromClarity(clarity, area) === 'rough' && !out.includes(area)) out.push(area);
  }
  return out;
}

export function roughWarningCopy(areas: string[]): string {
  const names = areas.map(areaLabel);
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  const verb = names.length === 1 ? 'is' : 'are';
  return `${list} ${verb} still Rough in your idea brief. You can add ${names.length === 1 ? 'it' : 'them'} now, or clarify ${names.length === 1 ? 'it' : 'them'} first so your canvas gets the sharper version.`;
}

const blockLabel = (k: string) => BLOCK_LABELS[k] ?? k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

export const BRIEF_CHANGED_COPY = 'Your idea brief changed, here is the updated list.';
export const COPY_NOTE = 'This adds a copy. Editing your brief later does not change what was sent.';

type Phase =
  | { kind: 'loading' }
  | { kind: 'preview' }
  | { kind: 'nothing'; message: string }
  | { kind: 'error'; message: string }
  | { kind: 'sending' }
  | { kind: 'done'; count: number };

const btnPrimary =
  'min-h-11 md:min-h-0 inline-flex items-center gap-1.5 rounded-card bg-brand-strong px-4 py-2 text-xs font-bold text-white hover:bg-brand-rail-ink disabled:opacity-60';
const btnSecondary =
  'min-h-11 md:min-h-0 inline-flex items-center gap-1.5 rounded-card border border-line-soft bg-white px-4 py-2 text-xs font-bold text-ink-body hover:bg-surface-ghost disabled:opacity-60';

function Shell({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <ModalDialog
      label={title}
      onClose={onClose}
      overlayClassName="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
      className="bg-white rounded-modal shadow-card w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 md:p-6 flex flex-col gap-4"
    >
      <h2 className="text-lg font-bold text-ink">{title}</h2>
      {children}
    </ModalDialog>
  );
}

function Notice({ tone, children }: { tone: 'warn' | 'info'; children: React.ReactNode }) {
  return (
    <p
      role={tone === 'warn' ? 'alert' : 'status'}
      className={`flex items-start gap-2 text-xs rounded-card px-3 py-2 ${tone === 'warn' ? 'bg-warning-50 border border-warning-500/40 text-warning-800' : 'bg-surface-ghost border border-line-soft text-ink-body'}`}
    >
      {tone === 'warn' ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
      <span>{children}</span>
    </p>
  );
}

export function CanvasPushDialog({
  canvasType,
  brief,
  reloadBrief,
  onClose,
}: {
  canvasType: CanvasType;
  brief: IdeaBrief;
  /** Re-reads the brief and returns it (null if that failed). */
  reloadBrief: () => Promise<IdeaBrief | null>;
  onClose: () => void;
}) {
  const canvas = CANVASES[canvasType];
  const [version, setVersion] = useState(brief.version);
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [preview, setPreview] = useState<CanvasPushResult | null>(null);
  const [changedNote, setChangedNote] = useState(false);
  const [clarity, setClarity] = useState<IdeaClarity>(brief.clarity);

  const dryRun = async (v: number): Promise<void> => {
      setPhase({ kind: 'loading' });
      try {
        // `canvas` is null here when the canvas was never opened (guide §21): only `added` is read.
        const res = await ideaBriefApi.pushCanvas({ version: v, canvas_type: canvasType, dry_run: true });
        setPreview(res);
        setPhase({ kind: 'preview' });
      } catch (err) {
        const info = apiErrorInfo(err, 'Could not prepare the preview. Try again.');
        if (info.code === NOTHING_NEW_TO_PUSH) setPhase({ kind: 'nothing', message: `Everything in your idea brief is already on your ${canvas.label}.` });
        else if (info.code === BRIEF_VERSION_CONFLICT) await refresh();
        else setPhase({ kind: 'error', message: info.message });
      }
  };

  const refresh = async () => {
    const next = await reloadBrief();
    if (!next) {
      setPhase({ kind: 'error', message: 'Could not reload your idea brief. Close and try again.' });
      return;
    }
    setChangedNote(true);
    setVersion(next.version);
    setClarity(next.clarity);
    await dryRun(next.version);
  };

  useEffect(() => {
    queueMicrotask(() => {
      void dryRun(brief.version);
    });
    // Run once on open with the version the founder saw.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const confirm = async () => {
    setPhase({ kind: 'sending' });
    setChangedNote(false);
    try {
      const res = await ideaBriefApi.pushCanvas({ version, canvas_type: canvasType });
      setPhase({ kind: 'done', count: Object.values(res.added).reduce((n, items) => n + items.length, 0) });
    } catch (err) {
      const info = apiErrorInfo(err, 'Could not send to the canvas. Try again.');
      if (info.code === BRIEF_VERSION_CONFLICT) await refresh();
      else if (info.code === NOTHING_NEW_TO_PUSH) setPhase({ kind: 'nothing', message: `Everything in your idea brief is already on your ${canvas.label}.` });
      else if (info.code === CANVAS_VERSION_CONFLICT)
        setPhase({ kind: 'error', message: `Your ${canvas.label} was being edited at the same moment, so nothing was added. Reload the preview and try again.` });
      else setPhase({ kind: 'error', message: info.message });
    }
  };

  const items = preview ? Object.entries(preview.added).filter(([, v]) => v.length > 0) : [];
  const count = items.reduce((n, [, v]) => n + v.length, 0);
  const roughAreas = roughAreasFor(items.map(([block]) => block), clarity);

  return (
    <Shell title={`Send to ${canvas.label}`} onClose={onClose}>
      {changedNote && <Notice tone="warn">{BRIEF_CHANGED_COPY}</Notice>}
      {phase.kind === 'loading' && (
        <p className="flex items-center gap-2 text-sm text-ink-soft"><Loader2 className="w-4 h-4 animate-spin" /> Checking what is new…</p>
      )}
      {(phase.kind === 'preview' || phase.kind === 'sending') && (
        <>
          <p className="text-sm text-ink-body">
            {count === 1 ? 'This item' : `These ${count} items`} will be added to your {canvas.label}. Nothing already there is changed.
          </p>
          {roughAreas.length > 0 && <Notice tone="warn">{roughWarningCopy(roughAreas)}</Notice>}
          <div className="flex flex-col gap-3">
            {items.map(([block, texts]) => (
              <div key={block} className="flex flex-col gap-1">
                <p className="flex items-center gap-2 text-xs font-bold text-ink">
                  {blockLabel(block)}
                  {roughAreas.includes(BLOCK_AREA[block]) && (
                    <span className="rounded-full bg-warning-50 border border-warning-500/40 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-warning-800">
                      Still rough
                    </span>
                  )}
                </p>
                <ul className="flex flex-col gap-1">
                  {texts.map((t, i) => (
                    <li key={i} className="text-sm text-ink-body bg-surface-ghost rounded-input px-3 py-2 break-words">{t}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-ink-subtle">{COPY_NOTE}</p>
          <div className="flex gap-2 justify-end flex-wrap">
            <button type="button" onClick={onClose} disabled={phase.kind === 'sending'} className={btnSecondary}>Cancel</button>
            <button type="button" onClick={confirm} disabled={phase.kind === 'sending'} className={btnPrimary}>
              {phase.kind === 'sending' && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Add {count} {count === 1 ? 'item' : 'items'}
            </button>
          </div>
        </>
      )}
      {phase.kind === 'nothing' && (
        <>
          <Notice tone="info">{phase.message}</Notice>
          <div className="flex gap-2 justify-end flex-wrap">
            <Link href={canvas.href} className={btnSecondary}>Open {canvas.label}</Link>
            <button type="button" onClick={onClose} className={btnPrimary}>Close</button>
          </div>
        </>
      )}
      {phase.kind === 'error' && (
        <>
          <Notice tone="warn">{phase.message}</Notice>
          <div className="flex gap-2 justify-end flex-wrap">
            <button type="button" onClick={onClose} className={btnSecondary}>Close</button>
            <button type="button" onClick={() => void dryRun(version)} className={btnPrimary}>
              <RefreshCw className="w-3.5 h-3.5" /> Try again
            </button>
          </div>
        </>
      )}
      {phase.kind === 'done' && (
        <>
          <Notice tone="info">Added {phase.count} {phase.count === 1 ? 'item' : 'items'} to your {canvas.label}.</Notice>
          <div className="flex gap-2 justify-end flex-wrap">
            <button type="button" onClick={onClose} className={btnSecondary}>Close</button>
            <Link href={canvas.href} className={btnPrimary}>Open {canvas.label}</Link>
          </div>
        </>
      )}
    </Shell>
  );
}

const RISK_LABEL = { low: 'Low risk', medium: 'Medium risk', high: 'High risk' } as const;

export function AssumptionsPushDialog({
  brief,
  reloadBrief,
  onClose,
}: {
  brief: IdeaBrief;
  reloadBrief: () => Promise<IdeaBrief | null>;
  onClose: () => void;
}) {
  const [current, setCurrent] = useState(brief);
  const [picked, setPicked] = useState<string[]>(() => brief.assumptions.map((a) => a.statement));
  const riskiest = current.areas.find((a) => a.key === 'riskiest_assumption');
  const hasRiskiest = !!riskiest?.text.trim();
  const [includeRiskiest, setIncludeRiskiest] = useState(hasRiskiest);
  const [step, setStep] = useState<'pick' | 'preview' | 'sending' | 'done'>('pick');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<AssumptionPushResult | null>(null);
  const [done, setDone] = useState<AssumptionPushResult | null>(null);
  const [notice, setNotice] = useState<{ tone: 'warn' | 'info'; text: string } | null>(null);

  const nothingPicked = picked.length === 0 && !includeRiskiest;
  const body = (dry: boolean) => ({
    version: current.version,
    ...(picked.length ? { statements: picked } : {}),
    ...(includeRiskiest ? { include_riskiest: true } : {}),
    ...(dry ? { dry_run: true } : {}),
  });

  const onConflict = async () => {
    const next = await reloadBrief();
    if (next) {
      setCurrent(next);
      const still = next.assumptions.map((a) => a.statement);
      setPicked((p) => p.filter((s) => still.includes(s)));
      setIncludeRiskiest((v) => v && !!next.areas.find((a) => a.key === 'riskiest_assumption')?.text.trim());
    }
    setStep('pick');
    setPreview(null);
    setNotice({ tone: 'warn', text: `${BRIEF_CHANGED_COPY} Check your picks, then preview again.` });
  };

  const handleError = async (err: unknown) => {
    const info = apiErrorInfo(err, 'Could not add to Validation. Try again.');
    if (info.code === BRIEF_VERSION_CONFLICT) return onConflict();
    if (info.code === ASSUMPTIONS_ALREADY_ADDED) {
      setStep('pick');
      setNotice({ tone: 'info', text: 'These are already in Validation.' });
      return;
    }
    setStep('pick');
    setNotice({ tone: 'warn', text: info.fieldErrors[0]?.message ?? info.message });
  };

  const runPreview = async () => {
    setBusy(true);
    setNotice(null);
    try {
      setPreview(await ideaBriefApi.pushAssumptions(body(true)));
      setStep('preview');
    } catch (err) {
      await handleError(err);
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    setStep('sending');
    setNotice(null);
    try {
      setDone(await ideaBriefApi.pushAssumptions(body(false)));
      setStep('done');
    } catch (err) {
      await handleError(err);
    }
  };

  const toggle = (s: string) => setPicked((p) => (p.includes(s) ? p.filter((x) => x !== s) : [...p, s]));

  return (
    <Shell title="Add to Validation" onClose={onClose}>
      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
      {step === 'pick' && (
        <>
          <p className="text-sm text-ink-body">Pick the assumptions to test. They are added to Validation as untested.</p>
          {current.assumptions.length === 0 && !hasRiskiest && (
            <p className="text-sm italic text-ink-subtle">Your brief has no assumptions yet. Add some below, or ask the Idea Coach.</p>
          )}
          <fieldset className="flex flex-col gap-2">
            <legend className="sr-only">Assumptions</legend>
            {current.assumptions.map((a) => (
              <label key={a.statement} className="flex items-start gap-2 text-sm text-ink-body min-h-11 md:min-h-0">
                <input type="checkbox" checked={picked.includes(a.statement)} onChange={() => toggle(a.statement)} className="mt-1" />
                <span className="break-words">
                  {a.statement} <span className="text-[11px] text-ink-subtle">({RISK_LABEL[a.risk]})</span>
                </span>
              </label>
            ))}
            {hasRiskiest && (
              <label className="flex items-start gap-2 text-sm text-ink-body min-h-11 md:min-h-0">
                <input type="checkbox" checked={includeRiskiest} onChange={(e) => setIncludeRiskiest(e.target.checked)} className="mt-1" />
                <span className="break-words">
                  My riskiest assumption <span className="text-[11px] text-ink-subtle">(added as high risk)</span>
                </span>
              </label>
            )}
          </fieldset>
          <p className="text-[11px] text-ink-subtle">{COPY_NOTE}</p>
          <div className="flex gap-2 justify-end flex-wrap">
            <button type="button" onClick={onClose} className={btnSecondary}>Cancel</button>
            <button type="button" onClick={runPreview} disabled={busy || nothingPicked} className={btnPrimary}>
              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Preview
            </button>
          </div>
        </>
      )}
      {(step === 'preview' || step === 'sending') && preview && (
        <>
          <p className="text-sm text-ink-body">
            {preview.added.length === 1 ? 'This assumption' : `These ${preview.added.length} assumptions`} will be added to Validation:
          </p>
          <ul className="flex flex-col gap-1">
            {preview.added.map((a) => (
              <li key={a.statement} className="text-sm text-ink-body bg-surface-ghost rounded-input px-3 py-2 break-words">
                {a.statement} <span className="text-[11px] text-ink-subtle">({RISK_LABEL[a.risk]})</span>
              </li>
            ))}
          </ul>
          {preview.skipped.length > 0 && (
            <p className="text-xs text-ink-soft">Already in Validation, so left out: {preview.skipped.join('; ')}</p>
          )}
          <div className="flex gap-2 justify-end flex-wrap">
            <button type="button" onClick={() => setStep('pick')} disabled={step === 'sending'} className={btnSecondary}>Back</button>
            <button type="button" onClick={confirm} disabled={step === 'sending' || preview.added.length === 0} className={btnPrimary}>
              {step === 'sending' && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Add to Validation
            </button>
          </div>
        </>
      )}
      {step === 'done' && done && (
        <>
          <Notice tone="info">
            Added {done.added.length} {done.added.length === 1 ? 'assumption' : 'assumptions'} to Validation.
            {done.skipped.length > 0 ? ` ${done.skipped.length} already there.` : ''}
          </Notice>
          <div className="flex gap-2 justify-end flex-wrap">
            <button type="button" onClick={onClose} className={btnSecondary}>Close</button>
            <Link href="/validation/assumptions" className={btnPrimary}>Open assumptions</Link>
          </div>
        </>
      )}
    </Shell>
  );
}
