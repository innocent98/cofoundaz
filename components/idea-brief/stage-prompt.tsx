'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Flag, Loader2 } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { apiErrorInfo } from '@/lib/api/api-error';
import { ideaBriefApi, STAGE_ALREADY_CHANGED, type StageAnswerResult, type StageSuggestion } from '@/lib/api/idea-brief';

export const STAGE_ALREADY_CHANGED_COPY = 'Your stage was already changed, so there is nothing to move.';

/**
 * "Move to the Validation stage?" (D-IDEA-6, guide §17.3). Asked once; everyone who reads
 * the brief sees it, only the founder (`can_answer`) answers. Yes moves the stage at once and
 * OFFERS roadmap templates (nothing is applied until the founder clicks one).
 */
export function StagePrompt({
  suggestion,
  onAnswered,
}: {
  suggestion: StageSuggestion;
  /** Re-read the brief after an answer (the question is gone either way). */
  onAnswered: () => void;
}) {
  const [busy, setBusy] = useState<'accept' | 'dismiss' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<StageAnswerResult | null>(null);
  const [closed, setClosed] = useState<string | null>(null);
  const [applying, setApplying] = useState<string | null>(null);
  const [applied, setApplied] = useState<string[]>([]);
  const [applyError, setApplyError] = useState<string | null>(null);

  const answer = async (verb: 'accept' | 'dismiss') => {
    setBusy(verb);
    setError(null);
    try {
      const res = await ideaBriefApi.answerStage(verb);
      if (res.stage_suggestion === 'accepted') setResult(res);
      else setClosed('Okay, we will not ask again. You can change your stage any time in Settings.');
    } catch (err) {
      const info = apiErrorInfo(err, 'Could not answer. Try again.');
      if (info.code === STAGE_ALREADY_CHANGED) setClosed(STAGE_ALREADY_CHANGED_COPY);
      else if (info.status === 404) setClosed('This question was already answered.');
      else setError(info.message);
    } finally {
      setBusy(null);
    }
  };

  const apply = async (id: string) => {
    setApplying(id);
    setApplyError(null);
    try {
      await apiClient(`/roadmap/templates/${encodeURIComponent(id)}/apply`, { method: 'POST' });
      setApplied((a) => [...a, id]);
    } catch (err) {
      setApplyError(apiErrorInfo(err, 'Could not add it to your roadmap. Try again.').message);
    } finally {
      setApplying(null);
    }
  };

  const box = 'bg-white rounded-modal border border-brand-mid/50 shadow-card p-5 md:p-6 flex flex-col gap-3';

  if (closed) {
    return (
      <section aria-label="Stage question" className={box}>
        <p role="status" className="text-sm text-ink-body">{closed}</p>
        <div>
          <button type="button" onClick={onAnswered} className="min-h-11 md:min-h-0 text-xs font-bold text-brand-strong underline">
            Close
          </button>
        </div>
      </section>
    );
  }

  if (result) {
    const templates = result.roadmap_offer?.templates ?? [];
    return (
      <section aria-label="Stage question" className={box}>
        <p role="status" className="flex items-center gap-2 text-sm font-bold text-ink">
          <CheckCircle2 className="w-4 h-4 text-brand-strong" /> You are now in the Validation stage.
        </p>
        {templates.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-xs text-ink-body">Want a plan for it? Add one to your roadmap (optional):</p>
            {templates.map((t) => {
              const done = t.applied || applied.includes(t.id);
              return (
                <div key={t.id} className="flex items-center justify-between gap-3 flex-wrap rounded-card border border-line-soft px-3 py-2">
                  <span className="text-sm text-ink-body">
                    {t.title} <span className="text-[11px] text-ink-subtle">({t.milestone_count} milestones, {t.task_count} tasks)</span>
                  </span>
                  {done ? (
                    <Link href="/roadmap" className="min-h-11 md:min-h-0 inline-flex items-center text-xs font-bold text-brand-strong underline">
                      On your roadmap
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => apply(t.id)}
                      disabled={applying !== null}
                      className="min-h-11 md:min-h-0 inline-flex items-center gap-1.5 rounded-card bg-brand-strong px-3 py-1.5 text-xs font-bold text-white hover:bg-brand-rail-ink disabled:opacity-60"
                    >
                      {applying === t.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Add to roadmap
                    </button>
                  )}
                </div>
              );
            })}
            {applyError && <p role="alert" className="text-xs font-semibold text-danger-600">{applyError}</p>}
          </div>
        )}
        <div>
          <button type="button" onClick={onAnswered} className="min-h-11 md:min-h-0 text-xs font-bold text-brand-strong underline">
            Done
          </button>
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Stage question" className={box}>
      <p className="flex items-center gap-2 text-base font-bold text-ink">
        <Flag className="w-4 h-4 text-brand-strong" /> Your idea brief is clear. Move to the Validation stage?
      </p>
      <p className="text-xs text-ink-soft">Validation is where you test your riskiest assumptions with real customers.</p>
      {suggestion.can_answer ? (
        <>
          <div className="flex gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => answer('accept')}
              disabled={busy !== null}
              className="min-h-11 md:min-h-0 inline-flex items-center gap-1.5 rounded-card bg-brand-strong px-4 py-1.5 text-xs font-bold text-white hover:bg-brand-rail-ink disabled:opacity-60"
            >
              {busy === 'accept' && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Yes, move to Validation
            </button>
            <button
              type="button"
              onClick={() => answer('dismiss')}
              disabled={busy !== null}
              className="min-h-11 md:min-h-0 inline-flex items-center gap-1.5 rounded-card border border-line-soft bg-white px-4 py-1.5 text-xs font-bold text-ink-body hover:bg-surface-ghost disabled:opacity-60"
            >
              {busy === 'dismiss' && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Not now
            </button>
          </div>
          <p className="text-[11px] text-ink-subtle">We ask once. You can change your stage any time in Settings.</p>
        </>
      ) : (
        <p className="text-xs font-semibold text-ink-body">Your founder can move the stage.</p>
      )}
      {error && <p role="alert" className="text-xs font-semibold text-danger-600">{error}</p>}
    </section>
  );
}
