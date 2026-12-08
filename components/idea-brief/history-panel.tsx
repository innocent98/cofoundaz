'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, Loader2, RotateCcw, X } from 'lucide-react';
import {
  ideaBriefApi,
  levelFromClarity,
  type IdeaBrief,
  type IdeaVersionDetail,
  type IdeaVersionRow,
} from '@/lib/api/idea-brief';
import { apiErrorInfo } from '@/lib/api/api-error';
import { relativeTime } from '@/lib/relative-time';
import { ClarityBadge, clarityHeadline } from './clarity';

const KIND_LABEL: Record<string, string> = {
  onboarding: 'From onboarding',
  founder: 'Edited',
  team_member: 'Edited',
  restore: 'Restored',
  coach: 'Coach update',
};

export function versionLine(r: IdeaVersionRow): string {
  const when = relativeTime(r.created_at);
  const kind = KIND_LABEL[r.actor_kind] ?? 'Edited';
  const who = r.actor ? ` by ${r.actor.name}` : '';
  return [`${kind}${who}`, when].filter(Boolean).join(', ');
}

interface Props {
  open: boolean;
  canRestore: boolean;
  /** The brief's current version (sent with restore). */
  currentVersion: number;
  onRestored: (brief: IdeaBrief) => void;
  /** The brief moved elsewhere: reload it. */
  onStale: () => Promise<void>;
  onClose: () => void;
}

export function IdeaHistoryPanel({ open, canRestore, currentVersion, onRestored, onStale, onClose }: Props) {
  const [rows, setRows] = useState<IdeaVersionRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [detail, setDetail] = useState<IdeaVersionDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [stale, setStale] = useState(false);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await ideaBriefApi.listVersions());
    } catch (err) {
      setError(apiErrorInfo(err, 'Could not load the history.').message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void (async () => {
      setSelected(null);
      setDetail(null);
      setConfirming(false);
      setStale(false);
      await loadList();
    })();
  }, [open, loadList]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const choose = async (version: number) => {
    setSelected(version);
    setDetail(null);
    setConfirming(false);
    setError(null);
    setDetailLoading(true);
    try {
      setDetail(await ideaBriefApi.getVersion(version));
    } catch (err) {
      setError(apiErrorInfo(err, 'That version is no longer available.').message);
    } finally {
      setDetailLoading(false);
    }
  };

  const restore = async () => {
    if (selected === null) return;
    setRestoring(true);
    setError(null);
    try {
      const brief = await ideaBriefApi.restore(selected, currentVersion);
      onRestored(brief);
      toast.success(`Restored version ${selected} as version ${brief.version}`);
      onClose();
    } catch (err) {
      const info = apiErrorInfo(err, 'Could not restore that version.');
      if (info.status === 409) setStale(true);
      setError(info.message);
    } finally {
      setRestoring(false);
      setConfirming(false);
    }
  };

  const reloadAndRetry = async () => {
    await onStale();
    setStale(false);
    setSelected(null);
    setDetail(null);
    await loadList();
  };

  if (!open) return null;
  const latest = rows[0]?.version;

  return (
    <div className="fixed inset-0 z-[60] flex justify-end bg-brand-x061a12/30" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside role="dialog" aria-modal="true" aria-label="Idea brief history" className="bg-white w-full md:max-w-md h-full shadow-raised flex flex-col">
        <div className="px-6 py-4 border-b border-line flex items-center justify-between bg-surface-faint shrink-0">
          <h3 className="font-bold text-ink">Idea brief history</h3>
          <button type="button" onClick={onClose} className="min-h-11 md:min-h-0 text-ink-subtle hover:text-ink p-1 rounded-input hover:bg-line" aria-label="Close history">
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-5">
          {loading && <div className="flex items-center gap-2 text-xs text-ink-soft"><Loader2 className="w-4 h-4 animate-spin" /> Loading</div>}
          {!loading && rows.length === 0 && !error && <p className="text-sm text-ink-soft">No saved versions yet.</p>}

          {rows.length > 0 && (
            <ul className="flex flex-col gap-2">
              {rows.map((r) => (
                <li key={r.version}>
                  <button
                    type="button"
                    onClick={() => choose(r.version)}
                    aria-pressed={selected === r.version}
                    className={`w-full text-left rounded-card border px-3 py-2.5 transition-colors ${
                      selected === r.version ? 'border-brand-strong bg-brand-50' : 'border-line-soft hover:bg-surface-ghost'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-ink">Version {r.version}</span>
                      {r.version === latest && (
                        <span className="text-[10px] font-bold uppercase tracking-wider text-brand-strong bg-neutral-xe6efea rounded-full px-2 py-0.5">Current</span>
                      )}
                    </div>
                    <p className="text-xs text-ink-body">{versionLine(r)}</p>
                    <p className="text-[11px] text-ink-subtle">{r.clarity.clear_count} of {r.clarity.total} clear</p>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {selected !== null && (
            <div className="border-t border-line-soft pt-4 flex flex-col gap-3">
              <p className="text-xs font-bold text-ink">Preview of version {selected}</p>
              {detailLoading && <Loader2 className="w-4 h-4 animate-spin text-ink-soft" />}
              {detail && (
                <div className="flex flex-col gap-3">
                  <p className="text-xs text-ink-soft">{clarityHeadline(detail.clarity)}</p>
                  {detail.areas.map((a) => (
                    <div key={a.key}>
                      <div className="flex items-center gap-2">
                        <p className="text-[10px] font-bold tracking-wider text-ink-soft uppercase">{a.label}</p>
                        <ClarityBadge level={levelFromClarity(detail.clarity, a.key)} />
                      </div>
                      {a.text ? (
                        <p className="mt-1 text-xs text-ink whitespace-pre-wrap break-words">{a.text}</p>
                      ) : (
                        <p className="mt-1 text-xs italic text-neutral-xb7c0b8">Empty</p>
                      )}
                    </div>
                  ))}
                  <div>
                    <p className="text-[10px] font-bold tracking-wider text-ink-soft uppercase">Assumptions</p>
                    {detail.assumptions.length === 0 ? (
                      <p className="mt-1 text-xs italic text-neutral-xb7c0b8">None</p>
                    ) : (
                      <ul className="mt-1 list-disc list-inside text-xs text-ink space-y-0.5">
                        {detail.assumptions.map((s, i) => <li key={i}>{s.statement} ({s.risk} risk)</li>)}
                      </ul>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {error && (
            <div role="alert" className="flex flex-col gap-2 text-xs font-semibold text-danger-600 bg-danger-wash border border-danger-xf0d5d5 rounded-input px-3 py-2">
              <span className="flex items-start gap-1.5"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {error}</span>
              {stale && <button type="button" onClick={reloadAndRetry} className="min-h-11 md:min-h-0 self-start underline">Reload the latest version</button>}
            </div>
          )}
        </div>

        {canRestore && detail && selected !== latest && (
          <div className="px-6 py-4 border-t border-line shrink-0 flex flex-col gap-2">
            {confirming ? (
              <>
                <p className="text-xs text-ink-body">
                  This replaces the current brief with version {selected}. You can restore the current one from the history afterwards.
                </p>
                <div className="flex gap-3">
                  <button type="button" onClick={() => setConfirming(false)} className="min-h-11 md:min-h-0 flex-1 px-4 py-2 bg-white border border-neutral-xdcdcd6 hover:bg-surface-muted rounded-card text-sm font-bold">Cancel</button>
                  <button type="button" onClick={restore} disabled={restoring} className="min-h-11 md:min-h-0 flex-1 px-4 py-2 bg-brand-strong hover:bg-brand-rail-ink disabled:opacity-60 text-white rounded-card text-sm font-bold">
                    {restoring ? 'Restoring' : 'Restore'}
                  </button>
                </div>
              </>
            ) : (
              <button type="button" onClick={() => setConfirming(true)} className="min-h-11 md:min-h-0 flex items-center justify-center gap-1.5 px-4 py-2 bg-brand-strong hover:bg-brand-rail-ink text-white rounded-card text-sm font-bold">
                <RotateCcw className="w-3.5 h-3.5" /> Restore this version
              </button>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
