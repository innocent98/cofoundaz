'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import type { JournalRetro, RetroAnswers, RetroOffer } from '@/lib/api/journal';
import type { UseJournalRetrosReturn } from '@/hooks/useJournalRetros';

export const RETRO_MAX = 4000;
const COUNTER_FROM = 3500;

const FIELDS: Array<{ key: keyof RetroAnswers; label: string; placeholder: string }> = [
  { key: 'what_worked', label: 'What worked', placeholder: 'What helped you get this done?' },
  { key: 'what_didnt', label: "What didn't", placeholder: 'What got in the way, or took longer than it should?' },
  { key: 'what_change', label: "What we'll change", placeholder: 'What will you do differently next time?' },
];

const EMPTY: RetroAnswers = { what_worked: '', what_didnt: '', what_change: '' };

export function formatRetroDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function RetroForm({
  milestoneTitle,
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  milestoneTitle: string;
  initial: RetroAnswers;
  submitLabel: string;
  onSubmit: (answers: RetroAnswers) => Promise<{ ok: boolean; error?: string }>;
  onCancel: () => void;
}): React.JSX.Element {
  const [answers, setAnswers] = useState<RetroAnswers>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasText = FIELDS.some((f) => answers[f.key].trim().length > 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasText || busy) return;
    setBusy(true);
    setError(null);
    const res = await onSubmit(answers);
    setBusy(false);
    if (!res.ok) setError(res.error ?? 'Could not save this retro.');
  };

  return (
    <form
      onSubmit={handleSubmit}
      aria-label={`Retro for ${milestoneTitle}`}
      className="bg-white border border-line rounded-[24px] p-6 shadow-card space-y-4"
    >
      <div className="space-y-1">
        <span className="text-[10px] font-bold tracking-wider text-brand-strong uppercase">Retro</span>
        <h3 className="font-display text-lg text-ink-strong">{milestoneTitle}</h3>
      </div>
      {FIELDS.map((f) => {
        const id = `retro-${f.key}`;
        const len = answers[f.key].length;
        return (
          <div key={f.key} className="space-y-1.5">
            <label htmlFor={id} className="block text-[10px] font-bold tracking-wider text-ink-subtle uppercase">
              {f.label}
            </label>
            <textarea
              id={id}
              value={answers[f.key]}
              maxLength={RETRO_MAX}
              rows={3}
              onChange={(e) => setAnswers((prev) => ({ ...prev, [f.key]: e.target.value }))}
              placeholder={f.placeholder}
              className="w-full border border-line rounded-modal px-3.5 py-2.5 text-sm text-ink placeholder-neutral-xa0a8a2 focus:outline-none focus:border-accent-gold resize-y leading-relaxed"
            />
            {len > COUNTER_FROM && (
              <p className="text-[10px] text-ink-subtle text-right">
                {len} / {RETRO_MAX}
              </p>
            )}
          </div>
        );
      })}
      {error && (
        <p role="alert" className="text-xs text-danger-700">
          {error}
        </p>
      )}
      <div className="flex flex-col-reverse md:flex-row md:items-center md:justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 bg-white border border-line rounded-modal text-xs font-semibold text-ink hover:bg-neutral-50 transition-colors cursor-pointer min-h-11 md:min-h-0 inline-flex items-center justify-center"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={!hasText || busy}
          className="px-5 py-2 bg-brand-strong hover:bg-brand-900 text-white rounded-modal text-xs font-semibold shadow-card transition-colors cursor-pointer disabled:opacity-50 min-h-11 md:min-h-0 inline-flex items-center justify-center"
        >
          {busy ? 'Saving...' : submitLabel}
        </button>
      </div>
      {!hasText && <p className="text-[10px] text-ink-subtle">Write at least one answer to save.</p>}
    </form>
  );
}

function RetroCard({
  retro,
  onEdit,
  onDelete,
}: {
  retro: JournalRetro;
  onEdit: () => void;
  onDelete: () => Promise<{ ok: boolean; error?: string }>;
}): React.JSX.Element {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const edited = retro.updated_at !== retro.created_at;
  const title = retro.milestone_title || 'Milestone';

  return (
    <article
      aria-label={`Retro: ${title}`}
      className="bg-white border border-line rounded-[24px] p-6 shadow-card space-y-4 hover:border-neutral-xd1d1cb transition-all"
    >
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-2">
        <div className="space-y-1">
          <span className="text-[10px] font-bold tracking-wider text-brand-strong uppercase">Milestone</span>
          <h3 className="font-display text-lg text-ink-strong">{title}</h3>
          <p className="text-[11px] text-ink-subtle">
            Written {formatRetroDate(retro.created_at)}
            {edited ? `, edited ${formatRetroDate(retro.updated_at)}` : ''}
          </p>
        </div>
        <Link href="/roadmap" className="self-start text-xs font-semibold text-accent-x9e7c3e hover:underline shrink-0 min-h-11 md:min-h-0 inline-flex items-center justify-center">
          View on roadmap
        </Link>
      </div>
      <dl className="space-y-3">
        {FIELDS.map((f) => (
          <div key={f.key} className="space-y-0.5">
            <dt className="text-[10px] font-bold tracking-wider text-ink-subtle uppercase">{f.label}</dt>
            <dd className={`text-sm leading-relaxed whitespace-pre-wrap ${retro[f.key] ? 'text-ink' : 'text-ink-subtle italic'}`}>
              {retro[f.key] || 'Nothing written'}
            </dd>
          </div>
        ))}
      </dl>
      {error && (
        <p role="alert" className="text-xs text-danger-700">
          {error}
        </p>
      )}
      <div className="border-t border-neutral-xf2f2ec pt-3 flex flex-wrap items-center justify-end gap-2">
        {confirming ? (
          <>
            <span className="text-xs text-ink-muted mr-auto">Delete this retro? This cannot be undone.</span>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="px-3.5 py-1.5 bg-white border border-line rounded-modal text-xs font-semibold text-ink hover:bg-neutral-50 cursor-pointer min-h-11 md:min-h-0 inline-flex items-center justify-center"
            >
              Keep it
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError(null);
                const res = await onDelete();
                setBusy(false);
                if (!res.ok) {
                  setError(res.error ?? 'Could not delete this retro.');
                  setConfirming(false);
                }
              }}
              className="px-3.5 py-1.5 bg-danger-600 hover:bg-danger-700 text-white rounded-modal text-xs font-semibold cursor-pointer disabled:opacity-50 min-h-11 md:min-h-0 inline-flex items-center justify-center"
            >
              {busy ? 'Deleting...' : 'Delete retro'}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={onEdit}
              className="px-3.5 py-1.5 bg-white border border-line rounded-modal text-xs font-semibold text-ink hover:bg-neutral-50 cursor-pointer min-h-11 md:min-h-0 inline-flex items-center justify-center"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="px-3.5 py-1.5 bg-white border border-line rounded-modal text-xs font-semibold text-danger-700 hover:bg-danger-50 cursor-pointer min-h-11 md:min-h-0 inline-flex items-center justify-center"
            >
              Delete
            </button>
          </>
        )}
      </div>
    </article>
  );
}

export function RetroOfferCard({
  offer,
  onStart,
  onDismiss,
}: {
  offer: RetroOffer;
  onStart: () => void;
  onDismiss: () => Promise<{ ok: boolean; error?: string }>;
}): React.JSX.Element {
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="bg-neutral-xf4efe6 border border-accent-xebe3d3 rounded-[24px] p-4 text-xs space-y-2">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center space-x-3 text-accent-x5a4d35">
          <span className="p-2 bg-accent-xe2d4bc rounded-card" aria-hidden="true">🏁</span>
          <div>
            <p className="font-medium">{offer.prompt}</p>
            <p className="text-[11px] text-accent-x9e7c3e">Completed {formatRetroDate(offer.completed_at)}</p>
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0 self-end md:self-auto">
          <button
            type="button"
            onClick={async () => {
              setError(null);
              const res = await onDismiss();
              if (!res.ok) setError(res.error ?? 'Could not dismiss this offer.');
            }}
            className="text-ink-subtle hover:text-ink font-semibold cursor-pointer min-h-11 md:min-h-0 inline-flex items-center justify-center"
          >
            Dismiss
          </button>
          <button
            type="button"
            onClick={onStart}
            className="px-3.5 py-1.5 bg-brand-strong hover:bg-brand-900 text-white rounded-modal font-semibold shadow-card cursor-pointer min-h-11 md:min-h-0 inline-flex items-center justify-center"
          >
            Start retro
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="text-danger-700">
          {error}
        </p>
      )}
    </div>
  );
}

export function RetrosTab({
  retrosState,
  startMilestoneId = null,
}: {
  retrosState: UseJournalRetrosReturn;
  /** Set by the Today offer line: the tab mounts with this milestone's form open. */
  startMilestoneId?: string | null;
}): React.JSX.Element {
  const { offers, retros, loading, loaded, error, reload, dismissOffer, create, update, remove } = retrosState;
  const [openOffer, setOpenOffer] = useState<string | null>(startMilestoneId);
  const [editingId, setEditingId] = useState<string | null>(null);

  const isEmpty = loaded && offers.length === 0 && retros.length === 0;

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div>
        <h1 className="text-3xl font-display text-ink-strong tracking-tight">Retros</h1>
        <p className="text-xs text-ink-subtle mt-0.5">
          Five minutes after a milestone: what worked, what didn&apos;t, what you&apos;ll change.
        </p>
      </div>

      {error && (
        <div className="p-3 bg-danger-50 border border-danger-200 rounded-card flex items-center justify-between text-xs text-danger-800">
          <span>{error}</span>
          <button type="button" onClick={() => void reload()} className="font-semibold underline cursor-pointer ml-3 shrink-0 min-h-11 md:min-h-0 inline-flex items-center justify-center">
            Retry
          </button>
        </div>
      )}

      {loading && !loaded && (
        <div className="bg-white border border-line rounded-[24px] p-12 text-center shadow-card text-xs text-ink-subtle">
          Loading retros...
        </div>
      )}

      {offers.length > 0 && (
        <section aria-label="Retros to run" className="space-y-3">
          {offers.map((offer) =>
            openOffer === offer.milestone_id ? (
              <RetroForm
                key={offer.milestone_id}
                milestoneTitle={offer.milestone_title}
                initial={EMPTY}
                submitLabel="Save retro"
                onCancel={() => setOpenOffer(null)}
                onSubmit={async (answers) => {
                  const res = await create(offer.milestone_id, answers);
                  if (res.ok) setOpenOffer(null);
                  return res;
                }}
              />
            ) : (
              <RetroOfferCard
                key={offer.milestone_id}
                offer={offer}
                onStart={() => setOpenOffer(offer.milestone_id)}
                onDismiss={() => dismissOffer(offer.milestone_id)}
              />
            )
          )}
        </section>
      )}

      {isEmpty && (
        <div className="bg-white border border-line rounded-[24px] p-8 text-center shadow-card text-xs text-ink-muted">
          No retros yet. When you complete a roadmap milestone, it shows up here for a five-minute retro.
        </div>
      )}

      {retros.length > 0 && (
        <section aria-label="Past retros" className="space-y-4">
          <h2 className="text-[10px] font-bold tracking-wider text-ink-subtle uppercase">Past retros</h2>
          {retros.map((retro) =>
            editingId === retro.id ? (
              <RetroForm
                key={retro.id}
                milestoneTitle={retro.milestone_title || 'Milestone'}
                initial={{ what_worked: retro.what_worked, what_didnt: retro.what_didnt, what_change: retro.what_change }}
                submitLabel="Save changes"
                onCancel={() => setEditingId(null)}
                onSubmit={async (answers) => {
                  const res = await update(retro.id, answers);
                  if (res.ok) setEditingId(null);
                  return res;
                }}
              />
            ) : (
              <RetroCard key={retro.id} retro={retro} onEdit={() => setEditingId(retro.id)} onDelete={() => remove(retro.id)} />
            )
          )}
        </section>
      )}
    </div>
  );
}
