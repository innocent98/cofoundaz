'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AlertTriangle, ArrowLeft, Loader2, Send, Sparkles, Square } from 'lucide-react';
import { useWorkspace } from '@/components/workspace-context';
import { ChatMessage } from '@/components/ai/chat-message';
import { useIdeaCoach } from '@/hooks/useIdeaCoach';
import { useReportedAiMessages } from '@/hooks/useReportedAiMessages';
import { IDEA_AREAS, canEditIdeaBrief, type CoachAllowance, type IdeaAreaKey, type IdeaBrief } from '@/lib/api/idea-brief';
import { IdeaBriefView } from './idea-brief-view';

const isAreaKey = (v: string | null): v is IdeaAreaKey => !!v && IDEA_AREAS.some((a) => a.key === v);

export function allowanceNote(a: CoachAllowance | null | undefined): string | null {
  if (!a) return null;
  return a.left > 0
    ? 'Your first coaching session is free.'
    : 'Your free coaching is used up, so the coach now uses your AI credits.';
}

/** The post-onboarding offer (D-IDEA-1): nothing is created until the founder says yes. */
function OnboardingOffer({ onStart }: { onStart: () => void }) {
  return (
    <section
      aria-labelledby="idea-coach-offer"
      className="bg-white rounded-modal border border-line-soft shadow-card p-6 md:p-8 flex flex-col gap-4 max-w-2xl"
    >
      <h2 id="idea-coach-offer" className="text-2xl font-display font-bold text-ink">Get your idea clear first (about 10 min)</h2>
      <p className="text-sm text-ink-body">
        The Idea Coach asks one question at a time about your problem, customer and solution, and writes your idea brief as
        you talk. Every part of Cofoundaz reads that brief, so the clearer it is, the better the help you get.
      </p>
      <div className="flex gap-2 flex-wrap">
        <button
          type="button"
          onClick={onStart}
          className="min-h-11 md:min-h-0 inline-flex items-center gap-1.5 rounded-card bg-brand-strong px-4 py-2 text-sm font-bold text-white hover:bg-brand-rail-ink"
        >
          <Sparkles className="w-4 h-4" /> Start with the coach
        </button>
        <Link
          href="/dashboard"
          className="min-h-11 md:min-h-0 inline-flex items-center rounded-card border border-line-soft bg-white px-4 py-2 text-sm font-bold text-ink-body hover:bg-surface-ghost"
        >
          Skip to my dashboard
        </Link>
      </div>
      <p className="text-[11px] text-ink-subtle">You can open the coach any time from the Idea Brief tab.</p>
    </section>
  );
}

function CoachChat({
  enabled,
  initialFocus,
  onReplySettled,
}: {
  enabled: boolean;
  initialFocus: IdeaAreaKey | null;
  onReplySettled: () => void;
}) {
  const coach = useIdeaCoach({ enabled, onReplySettled });
  const { reportedIds, markReported } = useReportedAiMessages();
  const [draft, setDraft] = useState('');
  // A chip steers the NEXT message (`focus` on the message body, guide §10.3); it clears once sent.
  const [focus, setFocus] = useState<IdeaAreaKey | null>(initialFocus);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [coach.messages.length]);

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = draft;
    if (!text.trim()) return;
    setDraft('');
    const ok = await coach.send(text, focus);
    if (ok) setFocus(null);
    else setDraft(text);
  };

  const focusLabel = focus ? IDEA_AREAS.find((a) => a.key === focus)?.label : null;
  const last = coach.messages[coach.messages.length - 1];

  if (coach.starting && coach.messages.length === 0) {
    return (
      <p className="flex items-center gap-2 text-sm text-ink-soft py-10 justify-center">
        <Loader2 className="w-4 h-4 animate-spin" /> Opening the Idea Coach…
      </p>
    );
  }
  if (coach.startError) {
    return (
      <div role="alert" className="flex items-center justify-between gap-3 bg-danger-wash border border-danger-xf0d5d5 rounded-card px-4 py-3">
        <span className="flex items-center gap-2 text-sm text-danger-600"><AlertTriangle className="w-4 h-4 shrink-0" /> {coach.startError}</span>
        <button type="button" onClick={() => void coach.start()} className="min-h-11 md:min-h-0 text-xs font-semibold text-danger-600 underline">
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 min-h-0">
      <div className="flex flex-col gap-4 bg-white rounded-modal border border-line-soft shadow-card p-4 md:p-5 max-h-[60vh] overflow-y-auto" aria-live="polite">
        {coach.messages.map((m) => (
          <ChatMessage
            key={m.id}
            message={m}
            isLatest={m.id === last?.id}
            busy={coach.isGenerating}
            compact
            handlers={{
              onRegenerate: (id) => void coach.regenerate(id),
              onFeedback: (id, rating) => void coach.feedback(id, rating),
              onAction: () => undefined,
            }}
            isReported={reportedIds.has(m.id)}
            onReportSuccess={() => markReported(m.id)}
          />
        ))}
        <div ref={endRef} />
      </div>

      <div className="flex flex-col gap-2">
        <p id="idea-coach-chips" className="text-xs font-semibold text-ink-body">Talk about:</p>
        <div role="group" aria-labelledby="idea-coach-chips" className="flex gap-2 flex-wrap">
          {IDEA_AREAS.map((a) => (
            <button
              key={a.key}
              type="button"
              aria-pressed={focus === a.key}
              onClick={() => setFocus((f) => (f === a.key ? null : a.key))}
              className={`min-h-11 md:min-h-0 px-3 py-1.5 rounded-full text-xs font-semibold border ${
                focus === a.key ? 'bg-brand-strong border-brand-strong text-white' : 'bg-white border-line-soft text-ink-body hover:bg-surface-ghost'
              }`}
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={submit} className="flex flex-col gap-2">
        <label htmlFor="idea-coach-input" className="sr-only">Your answer</label>
        <textarea
          id="idea-coach-input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void submit();
            }
          }}
          rows={3}
          maxLength={8000}
          placeholder={focusLabel ? `Tell the coach about your ${focusLabel.toLowerCase()}…` : 'Answer the coach…'}
          disabled={!coach.conversationId}
          className="w-full rounded-input border border-line-soft bg-white px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-mid"
        />
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-[11px] text-ink-subtle">
            {focusLabel ? `Your next message is about: ${focusLabel}` : 'Enter to send, Shift+Enter for a new line'}
          </span>
          {coach.isGenerating ? (
            <button
              type="button"
              onClick={() => void coach.cancel()}
              className="min-h-11 md:min-h-0 inline-flex items-center gap-1.5 rounded-card border border-line-soft bg-white px-4 py-1.5 text-xs font-bold text-ink-body hover:bg-surface-ghost"
            >
              <Square className="w-3.5 h-3.5" /> Cancel
            </button>
          ) : (
            <button
              type="submit"
              disabled={!draft.trim() || !coach.conversationId}
              className="min-h-11 md:min-h-0 inline-flex items-center gap-1.5 rounded-card bg-brand-strong px-4 py-1.5 text-xs font-bold text-white hover:bg-brand-rail-ink disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" /> Send
            </button>
          )}
        </div>
        {coach.error && <p role="alert" className="text-xs font-semibold text-danger-600">{coach.error}</p>}
      </form>
    </div>
  );
}

export function IdeaCoachView() {
  const params = useSearchParams();
  const fromOnboarding = params.get('from') === 'onboarding';
  const focusParam = params.get('focus');
  const initialFocus = isAreaKey(focusParam) ? focusParam : null;

  const { role, loading: roleLoading } = useWorkspace();
  const canEdit = canEditIdeaBrief(role, roleLoading);
  const readOnly = !roleLoading && !canEdit;

  const [accepted, setAccepted] = useState(!fromOnboarding);
  const [refreshKey, setRefreshKey] = useState(0);
  const [panel, setPanel] = useState<'chat' | 'brief'>('chat');
  const [briefDot, setBriefDot] = useState(false);
  const [allowance, setAllowance] = useState<CoachAllowance | null>(null);
  const panelRef = useRef(panel);
  useEffect(() => {
    panelRef.current = panel;
  });

  const onReplySettled = useCallback(() => {
    setRefreshKey((k) => k + 1);
    if (panelRef.current === 'chat') setBriefDot(true);
  }, []);
  const onBrief = useCallback((b: IdeaBrief) => setAllowance(b.coach_allowance ?? null), []);

  if (!accepted && !readOnly) return <OnboardingOffer onStart={() => setAccepted(true)} />;

  const note = allowanceNote(allowance);
  const tabBtn = (key: 'chat' | 'brief', label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={panel === key}
      aria-controls={`idea-coach-${key}`}
      onClick={() => {
        setPanel(key);
        if (key === 'brief') setBriefDot(false);
      }}
      className={`flex-1 min-h-11 inline-flex items-center justify-center gap-1.5 rounded-full text-xs font-bold ${
        panel === key ? 'bg-white shadow-card text-ink' : 'text-ink-muted'
      }`}
    >
      {label}
      {key === 'brief' && briefDot && <span className="w-2 h-2 rounded-full bg-brand-strong" aria-label="Updated" />}
    </button>
  );

  return (
    <>
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3">
        <div className="flex flex-col gap-2 min-w-0">
          <Link href="/business-builder/idea-brief" className="inline-flex items-center gap-1 text-xs font-bold text-ink-body hover:underline min-h-11 md:min-h-0">
            <ArrowLeft className="w-3.5 h-3.5" /> Idea Brief
          </Link>
          <h2 className="text-3xl font-display font-bold text-ink tracking-tight">Idea Coach</h2>
          <p className="text-xs text-ink-soft max-w-xl">
            One question at a time. Your brief fills in as you talk; the coach never overwrites your own words, it suggests instead.
          </p>
        </div>
        {note && canEdit && <p className="text-xs font-semibold text-ink-body">{note}</p>}
      </div>

      {readOnly && (
        <p role="status" className="text-sm font-semibold text-ink-body bg-surface-ghost border border-line-soft rounded-card px-4 py-3">
          The Idea Coach is for founders and team members. You can read the brief below.
        </p>
      )}

      {!readOnly && (
        <div role="tablist" aria-label="Coach view" className="lg:hidden flex gap-1 rounded-full bg-surface-ghost p-1">
          {tabBtn('chat', 'Chat')}
          {tabBtn('brief', 'Brief')}
        </div>
      )}

      <div className={`grid grid-cols-1 gap-6 ${readOnly ? '' : 'lg:grid-cols-2'} items-start`}>
        {!readOnly && (
          <div id="idea-coach-chat" role="tabpanel" aria-label="Chat" className={`${panel === 'chat' ? 'flex' : 'hidden'} lg:flex flex-col gap-4 min-w-0 lg:sticky lg:top-40`}>
            <CoachChat enabled={canEdit && accepted} initialFocus={initialFocus} onReplySettled={onReplySettled} />
          </div>
        )}
        <div
          id="idea-coach-brief"
          role="tabpanel"
          aria-label="Brief"
          className={`${readOnly || panel === 'brief' ? 'flex' : 'hidden'} lg:flex flex-col gap-6 min-w-0`}
        >
          <IdeaBriefView compact refreshKey={refreshKey} onBrief={onBrief} />
        </div>
      </div>
    </>
  );
}
