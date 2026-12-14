'use client';

import React, { useState } from 'react';
import { Check, Loader2, Pencil, Sparkles, X } from 'lucide-react';
import { IDEA_AREA_MAX_CHARS, type IdeaArea } from '@/lib/api/idea-brief';
import { relativeTime } from '@/lib/relative-time';
import { ClarityBadge } from './clarity';

export type SaveResult = { ok: true } | { ok: false; message: string };

interface Props {
  area: IdeaArea;
  canEdit: boolean;
  /** A 409 is pending: the user must reload before saving again (their text stays in the editor). */
  blocked: boolean;
  onSave: (key: IdeaArea['key'], text: string) => Promise<SaveResult>;
  /** Accept / Dismiss the coach's suggestion (writers only). Omit to show the suggestion read-only. */
  onSuggestion?: (key: IdeaArea['key'], verb: 'accept' | 'dismiss') => Promise<SaveResult>;
  /** The text changed on the last re-read (a coach reply or another member): briefly highlight it. */
  changed?: boolean;
}

export function authorLine(area: Pick<IdeaArea, 'source' | 'updated_by' | 'updated_at'>): string | null {
  const when = relativeTime(area.updated_at ?? undefined);
  if (area.source === 'onboarding') return when ? `From onboarding, ${when}` : 'From onboarding';
  if (area.source === 'coach' && !area.updated_by) return when ? `Written by the Idea Coach, ${when}` : 'Written by the Idea Coach';
  if (area.updated_by) return when ? `Edited by ${area.updated_by.name}, ${when}` : `Edited by ${area.updated_by.name}`;
  return null;
}

function SuggestionBox({
  area,
  onSuggestion,
}: {
  area: IdeaArea;
  onSuggestion?: Props['onSuggestion'];
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<'accept' | 'dismiss' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const s = area.suggestion;
  if (!s) return null;

  const act = async (verb: 'accept' | 'dismiss') => {
    if (!onSuggestion) return;
    setBusy(verb);
    setError(null);
    const out = await onSuggestion(area.key, verb);
    setBusy(null);
    if (!out.ok) setError(out.message);
    else setConfirming(false);
  };

  return (
    <div className="rounded-card border border-brand-mid/40 bg-brand-tint px-3 py-3 flex flex-col gap-2">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="inline-flex items-center gap-1 text-xs font-bold text-brand-strong">
          <Sparkles className="w-3.5 h-3.5" /> Coach suggests
        </span>
        {/* Trap (guide §14): this is the level the area WOULD have with the suggested text. */}
        <ClarityBadge level={s.level} />
      </div>
      <p className="text-sm text-ink-body whitespace-pre-wrap break-words">{s.text}</p>
      {onSuggestion &&
        (confirming ? (
          <div className="flex flex-col gap-2">
            <p className="text-xs text-ink-body">This replaces the current text. The old text stays in History.</p>
            <div className="flex gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => act('accept')}
                disabled={busy !== null}
                className="min-h-11 md:min-h-0 inline-flex items-center gap-1.5 rounded-card bg-brand-strong px-3 py-1.5 text-xs font-bold text-white hover:bg-brand-rail-ink disabled:opacity-60"
              >
                {busy === 'accept' && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Replace my text
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                disabled={busy !== null}
                className="min-h-11 md:min-h-0 rounded-card border border-line-soft bg-white px-3 py-1.5 text-xs font-bold text-ink-body hover:bg-surface-ghost"
              >
                Keep mine
              </button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => (area.text.trim() ? setConfirming(true) : act('accept'))}
              disabled={busy !== null}
              aria-label={`Accept the suggestion for ${area.label}`}
              className="min-h-11 md:min-h-0 inline-flex items-center gap-1.5 rounded-card bg-brand-strong px-3 py-1.5 text-xs font-bold text-white hover:bg-brand-rail-ink disabled:opacity-60"
            >
              {busy === 'accept' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />} Accept
            </button>
            <button
              type="button"
              onClick={() => act('dismiss')}
              disabled={busy !== null}
              aria-label={`Dismiss the suggestion for ${area.label}`}
              className="min-h-11 md:min-h-0 inline-flex items-center gap-1.5 rounded-card border border-line-soft bg-white px-3 py-1.5 text-xs font-bold text-ink-body hover:bg-surface-ghost disabled:opacity-60"
            >
              {busy === 'dismiss' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <X className="w-3.5 h-3.5" />} Dismiss
            </button>
          </div>
        ))}
      {error && <p role="alert" className="text-xs font-semibold text-danger-600">{error}</p>}
    </div>
  );
}

export function AreaCard({ area, canEdit, blocked, onSave, onSuggestion, changed = false }: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const headingId = `idea-area-${area.key}`;
  const tooLong = draft.length > IDEA_AREA_MAX_CHARS;
  const author = authorLine(area);

  const start = () => {
    setDraft(area.text);
    setError(null);
    setEditing(true);
  };

  const save = async () => {
    if (tooLong) return;
    setSaving(true);
    setError(null);
    const out = await onSave(area.key, draft);
    setSaving(false);
    if (out.ok) setEditing(false);
    else setError(out.message);
  };

  return (
    <section
      aria-labelledby={headingId}
      data-changed={changed ? 'true' : undefined}
      className={`bg-white rounded-modal border shadow-card p-5 md:p-6 flex flex-col gap-3 transition-colors ${changed ? 'border-brand-mid ring-2 ring-brand-mid/30' : 'border-line-soft'}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 id={headingId} className="text-base font-bold text-ink">{area.label}</h3>
            <ClarityBadge level={area.level} />
            {changed && <span className="text-[11px] font-bold text-brand-strong">Updated</span>}
            {area.edited_since_check && !!area.text.trim() && (
              <span className="text-[11px] font-semibold text-ink-subtle">Edited since last check</span>
            )}
          </div>
          {area.hint && <p className="text-xs text-ink-soft">{area.hint}</p>}
        </div>
        {canEdit && !editing && (
          <button
            type="button"
            onClick={start}
            aria-label={`Edit ${area.label}`}
            className="min-h-11 md:min-h-0 shrink-0 inline-flex items-center gap-1.5 rounded-input border border-line-soft px-3 py-1.5 text-xs font-bold text-ink-body hover:bg-surface-ghost"
          >
            <Pencil className="w-3.5 h-3.5" /> Edit
          </button>
        )}
      </div>

      {editing ? (
        <div className="flex flex-col gap-2">
          <label htmlFor={`${headingId}-text`} className="sr-only">{area.label} text</label>
          <textarea
            id={`${headingId}-text`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={area.question}
            rows={5}
            aria-invalid={tooLong || !!error}
            aria-describedby={`${headingId}-count`}
            className="w-full rounded-input border border-line-soft bg-white px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-mid"
          />
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span id={`${headingId}-count`} className={`text-[11px] ${tooLong ? 'text-danger-600 font-bold' : 'text-ink-subtle'}`}>
              {draft.length} / {IDEA_AREA_MAX_CHARS}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => { setEditing(false); setError(null); }}
                disabled={saving}
                className="min-h-11 md:min-h-0 rounded-card border border-neutral-xdcdcd6 bg-white px-4 py-1.5 text-xs font-bold hover:bg-surface-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={save}
                disabled={saving || tooLong || blocked}
                className="min-h-11 md:min-h-0 inline-flex items-center gap-1.5 rounded-card bg-brand-strong px-4 py-1.5 text-xs font-bold text-white hover:bg-brand-rail-ink disabled:opacity-60"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Save
              </button>
            </div>
          </div>
          {tooLong && <p className="text-xs text-danger-600">Keep it under {IDEA_AREA_MAX_CHARS} characters.</p>}
          {error && <p role="alert" className="text-xs font-semibold text-danger-600">{error}</p>}
        </div>
      ) : area.text ? (
        <p className="text-sm text-ink-body whitespace-pre-wrap break-words">{area.text}</p>
      ) : (
        // The hint already carries the question for an empty area; do not repeat it.
        <p className="text-sm italic text-ink-subtle">{area.hint === area.question ? 'Not written yet.' : area.question}</p>
      )}

      {author && !editing && <p className="text-[11px] text-ink-subtle">{author}</p>}
      <SuggestionBox area={area} onSuggestion={canEdit ? onSuggestion : undefined} />
    </section>
  );
}
