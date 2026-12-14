'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, History, Loader2, MessageSquare, RefreshCw, Send } from 'lucide-react';
import { useWorkspace } from '@/components/workspace-context';
import {
  BRIEF_VERSION_CONFLICT,
  RECHECK_IN_PROGRESS,
  canEditIdeaBrief,
  ideaBriefApi,
  ideaCoachHref,
  type CanvasType,
  type RecheckJobResult,
  type IdeaAreaKey,
  type IdeaAssumption,
  type IdeaBrief,
  type IdeaBriefPatch,
} from '@/lib/api/idea-brief';
import { apiErrorInfo } from '@/lib/api/api-error';
import { AreaCard, type SaveResult } from './area-card';
import { AssumptionsCard } from './assumptions-card';
import { ClarityBar, clarityHeadline } from './clarity';
import { IdeaHistoryPanel } from './history-panel';
import { AssumptionsPushDialog, CanvasPushDialog, COPY_NOTE } from './push-dialogs';
import { StagePrompt } from './stage-prompt';
import { waitForJob } from '@/lib/api/bb-jobs';

export const CONFLICT_COPY = 'Your idea brief was changed elsewhere. Reload and reapply your edits.';

export const RECHECK_COPY = {
  running: 'Checking your brief…',
  done: 'Checked. Levels and hints are up to date.',
  nothing: 'Write at least one area first, then check it.',
  overBudget: "Today's AI limit is used up, try again tomorrow.",
  failed: 'The check did not finish. Try again in a moment.',
};

interface ViewProps {
  /** Inside the coach split view: one column, no page header (the coach page has its own). */
  compact?: boolean;
  /** Bump to re-read the brief (a coach reply turned ready). */
  refreshKey?: number;
  /** Told about every brief the view loads or saves (the coach page reads the allowance). */
  onBrief?: (brief: IdeaBrief) => void;
}

/** Keys whose text differs between two loads of the brief. */
function changedKeys(prev: IdeaBrief | null, next: IdeaBrief): Set<string> {
  if (!prev) return new Set();
  const before = new Map(prev.areas.map((a) => [a.key, a.text]));
  return new Set(next.areas.filter((a) => before.has(a.key) && before.get(a.key) !== a.text).map((a) => a.key));
}

export function IdeaBriefView({ compact = false, refreshKey = 0, onBrief }: ViewProps = {}) {
  const { role, loading: roleLoading } = useWorkspace();
  const canEdit = canEditIdeaBrief(role, roleLoading);

  const [brief, setBrief] = useState<IdeaBrief | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  /** Set by a 409: saves are blocked until the user reloads; their typed text stays in the editors. */
  const [conflict, setConflict] = useState(false);
  const [reloaded, setReloaded] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [changed, setChanged] = useState<Set<string>>(new Set());
  /** A view-level note that must outlive the card that raised it (e.g. a suggestion gone on reload). */
  const [notice, setNotice] = useState<string | null>(null);
  const [push, setPush] = useState<CanvasType | 'assumptions' | null>(null);
  const [recheck, setRecheck] = useState<{ running: boolean; message: string | null }>({ running: false, message: null });

  const briefRef = useRef<IdeaBrief | null>(null);
  const onBriefRef = useRef(onBrief);
  useEffect(() => {
    onBriefRef.current = onBrief;
  });

  /** Every brief the view shows goes through here: highlights what changed and tells the page. */
  const show = useCallback((next: IdeaBrief, highlight: boolean) => {
    setChanged(highlight ? changedKeys(briefRef.current, next) : new Set());
    briefRef.current = next;
    setBrief(next);
    onBriefRef.current?.(next);
  }, []);

  const load = useCallback(
    async (highlight = false): Promise<IdeaBrief | null> => {
      setLoadError(null);
      try {
        const next = await ideaBriefApi.get();
        show(next, highlight);
        return next;
      } catch (err) {
        setLoadError(apiErrorInfo(err, 'Could not load your idea brief.').message);
        return null;
      } finally {
        setLoading(false);
      }
    },
    [show],
  );

  useEffect(() => {
    // refreshKey > 0: a coach reply landed, so highlight what it changed.
    queueMicrotask(() => { void load(refreshKey > 0); });
  }, [load, refreshKey]);

  const patch = useCallback(
    async (body: Omit<IdeaBriefPatch, 'version'>): Promise<SaveResult> => {
      if (!brief) return { ok: false, message: 'The brief is not loaded yet.' };
      try {
        const next = await ideaBriefApi.patch({ version: brief.version, ...body });
        show(next, false);
        setReloaded(false);
        return { ok: true };
      } catch (err) {
        const info = apiErrorInfo(err, 'Could not save. Try again.');
        if (info.status === 409 || info.code === BRIEF_VERSION_CONFLICT) {
          setConflict(true);
          setReloaded(false);
          return { ok: false, message: info.message || CONFLICT_COPY };
        }
        return { ok: false, message: info.fieldErrors[0]?.message ?? info.message };
      }
    },
    [brief, show],
  );

  const answerSuggestion = useCallback(
    async (key: IdeaAreaKey, verb: 'accept' | 'dismiss'): Promise<SaveResult> => {
      try {
        show(await ideaBriefApi.answerSuggestion(key, verb), false);
        return { ok: true };
      } catch (err) {
        const info = apiErrorInfo(err, 'Could not update the suggestion. Try again.');
        if (info.status === 404) {
          // Answered elsewhere (another member, or a restore dropped it): the reload removes the card's box.
          setNotice('That suggestion is no longer there. The brief was reloaded.');
          await load();
          return { ok: true };
        }
        return { ok: false, message: info.message };
      }
    },
    [load, show],
  );

  const runRecheck = async () => {
    setRecheck({ running: true, message: null });
    try {
      const { job_id } = await ideaBriefApi.recheck();
      const out = await waitForJob<RecheckJobResult>(job_id);
      if (out.state !== 'succeeded') {
        setRecheck({ running: false, message: RECHECK_COPY.failed });
        return;
      }
      const status = out.result?.status;
      if (status === 'ready') await load(true);
      setRecheck({
        running: false,
        message:
          status === 'ready'
            ? RECHECK_COPY.done
            : status === 'nothing_to_check'
              ? RECHECK_COPY.nothing
              : status === 'over_budget'
                ? RECHECK_COPY.overBudget
                : RECHECK_COPY.failed,
      });
    } catch (err) {
      const info = apiErrorInfo(err, RECHECK_COPY.failed);
      setRecheck({
        running: false,
        message: info.code === RECHECK_IN_PROGRESS ? info.message : info.status === 429 ? RECHECK_COPY.overBudget : info.message,
      });
    }
  };

  const saveArea = useCallback(
    (key: IdeaAreaKey, text: string) => patch({ areas: { [key]: { text } } }),
    [patch],
  );
  const saveAssumptions = useCallback(
    (next: IdeaAssumption[]) => patch({ assumptions: next.map((a) => ({ statement: a.statement, risk: a.risk })) }),
    [patch],
  );

  const reloadForPush = useCallback(() => load(), [load]);

  const reloadAfterConflict = async () => {
    await load();
    setConflict(false);
    setReloaded(true);
  };

  if (loading && !brief) {
    return (
      <div className="flex items-center justify-center gap-2 text-ink-soft py-16">
        <Loader2 className="w-5 h-5 animate-spin" /> <span className="text-sm">Loading your idea brief…</span>
      </div>
    );
  }

  if (!brief) {
    return (
      <div role="alert" className="flex items-center justify-between gap-3 bg-danger-wash border border-danger-xf0d5d5 rounded-card px-4 py-3">
        <span className="flex items-center gap-2 text-sm text-danger-600"><AlertTriangle className="w-4 h-4 shrink-0" /> {loadError}</span>
        <button type="button" onClick={() => { setLoading(true); void load(); }} className="min-h-11 md:min-h-0 text-xs font-semibold text-danger-600 underline">Retry</button>
      </div>
    );
  }

  return (
    <>
      {!compact && (
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
          <div className="flex flex-col gap-2 min-w-0">
            <h2 className="text-3xl font-display font-bold text-ink tracking-tight">Idea Brief</h2>
            <p className="text-xs text-ink-soft max-w-xl">
              What your idea is, in six areas. Every chat agent reads it, so the clearer it is, the better their help.
            </p>
          </div>
          <div className="flex gap-2 flex-wrap self-start md:self-auto">
            {canEdit && (
              <Link
                href={ideaCoachHref()}
                className="min-h-11 md:min-h-0 inline-flex items-center gap-1.5 rounded-input bg-brand-strong px-3 py-2 text-xs font-bold text-white hover:bg-brand-rail-ink"
              >
                <MessageSquare className="w-3.5 h-3.5" /> {brief.coach_conversation_id ? 'Continue with the coach' : 'Start with the coach'}
              </Link>
            )}
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="min-h-11 md:min-h-0 inline-flex items-center gap-1.5 rounded-input border border-line-soft bg-white px-3 py-2 text-xs font-bold text-ink-body hover:bg-surface-ghost"
            >
              <History className="w-3.5 h-3.5" /> History
            </button>
          </div>
        </div>
      )}

      {brief.stage_suggestion?.status === 'pending' && (
        <StagePrompt suggestion={brief.stage_suggestion} onAnswered={() => void load()} />
      )}

      <div className="bg-white rounded-modal border border-line-soft shadow-card p-5 md:p-6 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <p className="text-lg font-bold text-ink">{clarityHeadline(brief.clarity)}</p>
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-[11px] text-ink-subtle">Version {brief.version}</span>
            {compact && (
              <button type="button" onClick={() => setHistoryOpen(true)} className="min-h-11 md:min-h-0 inline-flex items-center gap-1 text-xs font-bold text-ink-body hover:underline">
                <History className="w-3.5 h-3.5" /> History
              </button>
            )}
          </div>
        </div>
        <ClarityBar clarity={brief.clarity} />
        <p className="text-xs text-ink-soft">
          Areas turn green once they are checked. Until then a written area shows as Rough with what to add.
        </p>
        {canEdit && (
          <div className="flex items-center gap-3 flex-wrap">
            <button
              type="button"
              onClick={runRecheck}
              disabled={recheck.running}
              className="min-h-11 md:min-h-0 inline-flex items-center gap-1.5 rounded-input border border-line-soft bg-white px-3 py-1.5 text-xs font-bold text-ink-body hover:bg-surface-ghost disabled:opacity-60"
            >
              {recheck.running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />} Re-check my brief
            </button>
            {recheck.running && <span role="status" className="text-xs text-ink-soft">{RECHECK_COPY.running}</span>}
            {!recheck.running && recheck.message && <span role="status" className="text-xs font-semibold text-ink-body">{recheck.message}</span>}
          </div>
        )}
        {!canEdit && !roleLoading && (
          <p className="text-xs font-semibold text-ink-body">View only. Founders and team members edit the brief.</p>
        )}
      </div>

      {conflict && (
        <div role="alert" className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-warning-50 border border-warning-500/40 rounded-card px-4 py-3">
          <span className="flex items-start gap-2 text-sm text-warning-800">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> {CONFLICT_COPY} Your text is kept in the editor.
          </span>
          <button
            type="button"
            onClick={reloadAfterConflict}
            className="min-h-11 md:min-h-0 self-start md:self-auto shrink-0 inline-flex items-center gap-1.5 rounded-card bg-brand-strong px-3 py-1.5 text-xs font-bold text-white hover:bg-brand-rail-ink"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Reload latest
          </button>
        </div>
      )}
      {notice && (
        <p role="status" className="flex items-center justify-between gap-3 text-xs font-semibold text-ink-body bg-surface-ghost border border-line-soft rounded-card px-4 py-2">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="min-h-11 md:min-h-0 text-xs font-bold underline">
            OK
          </button>
        </p>
      )}
      {reloaded && !conflict && (
        <p role="status" className="text-xs font-semibold text-ink-body bg-surface-ghost border border-line-soft rounded-card px-4 py-2">
          Reloaded the latest brief. Check your text in the editor, then save again.
        </p>
      )}

      <div className={`grid grid-cols-1 gap-6 ${compact ? '' : 'lg:grid-cols-2'}`}>
        {brief.areas.map((a) => (
          <AreaCard
            key={a.key}
            area={a}
            canEdit={canEdit}
            blocked={conflict}
            onSave={saveArea}
            onSuggestion={answerSuggestion}
            changed={changed.has(a.key)}
          />
        ))}
      </div>

      <AssumptionsCard assumptions={brief.assumptions} canEdit={canEdit} blocked={conflict} onSave={saveAssumptions} />

      {canEdit && (
        <section aria-labelledby="idea-use-brief" className="bg-white rounded-modal border border-line-soft shadow-card p-5 md:p-6 flex flex-col gap-3">
          <h3 id="idea-use-brief" className="text-base font-bold text-ink">Use your brief</h3>
          <p className="text-xs text-ink-soft">Each button shows exactly what will be added before anything is sent. {COPY_NOTE}</p>
          <div className="flex gap-2 flex-wrap">
            {([
              ['lean', 'Send to Lean Canvas'],
              ['business_model', 'Send to Business Model Canvas'],
              ['assumptions', 'Add to Validation'],
            ] as const).map(([kind, label]) => (
              <button
                key={kind}
                type="button"
                onClick={() => setPush(kind)}
                disabled={conflict}
                className="min-h-11 md:min-h-0 inline-flex items-center gap-1.5 rounded-input border border-line-soft bg-white px-3 py-2 text-xs font-bold text-ink-body hover:bg-surface-ghost disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" /> {label}
              </button>
            ))}
          </div>
        </section>
      )}

      {push && push !== 'assumptions' && (
        <CanvasPushDialog canvasType={push} brief={brief} reloadBrief={reloadForPush} onClose={() => setPush(null)} />
      )}
      {push === 'assumptions' && (
        <AssumptionsPushDialog brief={brief} reloadBrief={reloadForPush} onClose={() => setPush(null)} />
      )}

      <IdeaHistoryPanel
        open={historyOpen}
        canRestore={canEdit}
        currentVersion={brief.version}
        onRestored={(b) => { show(b, false); setConflict(false); setReloaded(false); }}
        onStale={async () => { await load(); }}
        onClose={() => setHistoryOpen(false)}
      />
    </>
  );
}
