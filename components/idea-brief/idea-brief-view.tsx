'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, History, Loader2, RefreshCw } from 'lucide-react';
import { useWorkspace } from '@/components/workspace-context';
import {
  BRIEF_VERSION_CONFLICT,
  canEditIdeaBrief,
  ideaBriefApi,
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

export const CONFLICT_COPY = 'Your idea brief was changed elsewhere. Reload and reapply your edits.';

export function IdeaBriefView() {
  const { role, loading: roleLoading } = useWorkspace();
  const canEdit = canEditIdeaBrief(role, roleLoading);

  const [brief, setBrief] = useState<IdeaBrief | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  /** Set by a 409: saves are blocked until the user reloads; their typed text stays in the editors. */
  const [conflict, setConflict] = useState(false);
  const [reloaded, setReloaded] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setBrief(await ideaBriefApi.get());
    } catch (err) {
      setLoadError(apiErrorInfo(err, 'Could not load your idea brief.').message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => { void load(); });
  }, [load]);

  const patch = useCallback(
    async (body: Omit<IdeaBriefPatch, 'version'>): Promise<SaveResult> => {
      if (!brief) return { ok: false, message: 'The brief is not loaded yet.' };
      try {
        const next = await ideaBriefApi.patch({ version: brief.version, ...body });
        setBrief(next);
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
    [brief],
  );

  const saveArea = useCallback(
    (key: IdeaAreaKey, text: string) => patch({ areas: { [key]: { text } } }),
    [patch],
  );
  const saveAssumptions = useCallback(
    (next: IdeaAssumption[]) => patch({ assumptions: next.map((a) => ({ statement: a.statement, risk: a.risk })) }),
    [patch],
  );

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
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div className="flex flex-col gap-2 min-w-0">
          <h2 className="text-3xl font-display font-bold text-ink tracking-tight">Idea Brief</h2>
          <p className="text-xs text-ink-soft max-w-xl">
            What your idea is, in six areas. Every chat agent reads it, so the clearer it is, the better their help.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setHistoryOpen(true)}
          className="min-h-11 md:min-h-0 self-start md:self-auto inline-flex items-center gap-1.5 rounded-input border border-line-soft bg-white px-3 py-2 text-xs font-bold text-ink-body hover:bg-surface-ghost"
        >
          <History className="w-3.5 h-3.5" /> History
        </button>
      </div>

      <div className="bg-white rounded-modal border border-line-soft shadow-card p-5 md:p-6 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <p className="text-lg font-bold text-ink">{clarityHeadline(brief.clarity)}</p>
          <span className="text-[11px] text-ink-subtle">Version {brief.version}</span>
        </div>
        <ClarityBar clarity={brief.clarity} />
        <p className="text-xs text-ink-soft">
          Areas turn green once they are checked. Until then a written area shows as Rough with what to add.
        </p>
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
      {reloaded && !conflict && (
        <p role="status" className="text-xs font-semibold text-ink-body bg-surface-ghost border border-line-soft rounded-card px-4 py-2">
          Reloaded the latest brief. Check your text in the editor, then save again.
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {brief.areas.map((a) => (
          <AreaCard key={a.key} area={a} canEdit={canEdit} blocked={conflict} onSave={saveArea} />
        ))}
      </div>

      <AssumptionsCard assumptions={brief.assumptions} canEdit={canEdit} blocked={conflict} onSave={saveAssumptions} />

      <IdeaHistoryPanel
        open={historyOpen}
        canRestore={canEdit}
        currentVersion={brief.version}
        onRestored={(b) => { setBrief(b); setConflict(false); setReloaded(false); }}
        onStale={load}
        onClose={() => setHistoryOpen(false)}
      />
    </>
  );
}
