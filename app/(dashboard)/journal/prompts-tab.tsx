'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { getPromptLibrary, isJournalNotConfigured, type JournalPrompt } from '@/lib/api/journal';
import { formatApiErrorMessage } from '@/lib/api/client';

export const PROMPT_THEMES = ['decisions', 'energy', 'team', 'wins'] as const;
type Theme = (typeof PROMPT_THEMES)[number];
type Filter = 'all' | Theme;

const THEME_LABEL: Record<Theme, string> = {
  decisions: 'Decisions',
  energy: 'Energy',
  team: 'Team',
  wins: 'Wins',
};

export function PromptsTab({
  onWrite,
}: {
  /** Sets the prompt on Today and opens the editor. */
  onWrite: (prompt: JournalPrompt) => void;
}): React.JSX.Element {
  const [prompts, setPrompts] = useState<JournalPrompt[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setPrompts(await getPromptLibrary());
    } catch (err) {
      setError(
        isJournalNotConfigured(err)
          ? 'Journal storage is temporarily unavailable.'
          : formatApiErrorMessage(err, 'Could not load prompts.')
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void load();
    });
  }, [load]);

  const groups = useMemo(() => {
    const themes = filter === 'all' ? PROMPT_THEMES : [filter];
    return themes
      .map((t) => ({ theme: t, items: (prompts ?? []).filter((p) => p.theme === t) }))
      .filter((g) => g.items.length > 0);
  }, [prompts, filter]);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div>
        <h1 className="text-3xl font-display text-ink-strong tracking-tight">Prompts</h1>
        <p className="text-xs text-ink-subtle mt-0.5">Questions to write from, grouped by theme.</p>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar" role="group" aria-label="Filter prompts by theme">
        {(['all', ...PROMPT_THEMES] as Filter[]).map((f) => {
          const active = filter === f;
          return (
            <button
              key={f}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(f)}
              className={
                active
                  ? 'px-4 py-1.5 rounded-full text-xs font-semibold bg-accent-200 text-ink shadow-card shrink-0 cursor-pointer min-h-11 md:min-h-0 inline-flex items-center justify-center'
                  : 'px-4 py-1.5 rounded-full text-xs font-medium text-ink-muted bg-white border border-line hover:bg-neutral-xefefee shrink-0 cursor-pointer min-h-11 md:min-h-0 inline-flex items-center justify-center'
              }
            >
              {f === 'all' ? 'All' : THEME_LABEL[f]}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="p-3 bg-danger-50 border border-danger-200 rounded-card flex items-center justify-between text-xs text-danger-800">
          <span>{error}</span>
          <button type="button" onClick={() => void load()} className="font-semibold underline cursor-pointer ml-3 shrink-0 min-h-11 md:min-h-0 inline-flex items-center justify-center">
            Retry
          </button>
        </div>
      )}

      {loading && !prompts && (
        <div className="bg-white border border-line rounded-[24px] p-12 text-center shadow-card text-xs text-ink-subtle">
          Loading prompts...
        </div>
      )}

      {prompts && groups.length === 0 && (
        <div className="bg-white border border-line rounded-[24px] p-8 text-center shadow-card text-xs text-ink-muted">
          No prompts to show.
        </div>
      )}

      {groups.map((g) => (
        <section key={g.theme} aria-label={THEME_LABEL[g.theme]} className="space-y-3">
          <h2 className="text-[10px] font-bold tracking-wider text-brand-strong uppercase">{THEME_LABEL[g.theme]}</h2>
          {g.items.map((p) => (
            <div
              key={p.prompt}
              className="bg-white border border-line rounded-[24px] p-5 shadow-card flex flex-col md:flex-row md:items-center justify-between gap-3 hover:border-neutral-xd1d1cb transition-all"
            >
              <p className="text-sm text-ink leading-relaxed">{p.prompt}</p>
              <button
                type="button"
                onClick={() => onWrite(p)}
                aria-label={`Write about this: ${p.prompt}`}
                className="text-xs font-semibold text-accent-x9e7c3e hover:underline cursor-pointer shrink-0 self-end md:self-auto min-h-11 md:min-h-0 inline-flex items-center justify-center"
              >
                Write about this
              </button>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
