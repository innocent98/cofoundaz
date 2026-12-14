'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  LifeBuoy,
  Plus,
  ArrowLeft,
  Send,
  AlertCircle,
  RotateCcw,
  X,
  MessageSquare,
} from 'lucide-react';
import {
  getFounderTickets,
  createFounderTicket,
  getFounderTicket,
  sendFounderMessage,
  FOUNDER_CATEGORY_LABELS,
  type FounderTicketItem,
  type FounderTicketDetail,
  type SupportCategory,
  ApiError,
} from '@/lib/api/support';
import { formatApiErrorMessage } from '@/lib/api/client';

export interface HelpTabProps {
  initialTicketId?: string | null;
}

function formatRelativeTime(dateStr?: string): string {
  if (!dateStr) return '';
  try {
    const diffMs = Date.now() - new Date(dateStr).getTime();
    if (diffMs < 0) return 'just now';
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `${days}d ago`;
    const months = Math.floor(days / 30);
    return `${months}mo ago`;
  } catch {
    return dateStr;
  }
}

export function HelpTab({ initialTicketId }: HelpTabProps): React.JSX.Element {
  const router = useRouter();

  // Navigation / View State
  const [activeTicketId, setActiveTicketId] = useState<string | null>(initialTicketId || null);
  const [filterStatus, setFilterStatus] = useState<'all' | 'open' | 'resolved'>('all');

  // List State
  const [tickets, setTickets] = useState<FounderTicketItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  // New Ticket Modal State
  const [isNewTicketOpen, setIsNewTicketOpen] = useState(false);
  const [newCategory, setNewCategory] = useState<SupportCategory>('bug');
  const [newSubject, setNewSubject] = useState('');
  const [newMessage, setNewMessage] = useState('');
  const [submittingTicket, setSubmittingTicket] = useState(false);
  const [newTicketError, setNewTicketError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Thread Detail State
  const [threadDetail, setThreadDetail] = useState<FounderTicketDetail | null>(null);
  const [loadingThread, setLoadingThread] = useState(false);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [isTicketClosedMoreThan14Days, setIsTicketClosedMoreThan14Days] = useState(false);

  // Reply State
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  // Fetch tickets list
  const fetchTickets = useCallback(
    async (reset = true, cursor?: string) => {
      if (reset) {
        setLoadingList(true);
        setListError(null);
      } else {
        setLoadingMore(true);
      }

      try {
        const statusParam = filterStatus === 'all' ? undefined : filterStatus;
        const res = await getFounderTickets({
          status: statusParam,
          cursor,
        });

        if (reset) {
          setTickets(res.tickets);
        } else {
          setTickets((prev) => [...prev, ...res.tickets]);
        }
        setNextCursor(res.next_cursor);
      } catch (err: unknown) {
        setListError(formatApiErrorMessage(err, 'Failed to load tickets.'));
      } finally {
        setLoadingList(false);
        setLoadingMore(false);
      }
    },
    [filterStatus]
  );

  useEffect(() => {
    if (!activeTicketId) {
      queueMicrotask(() => {
        void fetchTickets(true);
      });
    }
  }, [fetchTickets, activeTicketId]);

  // Fetch thread detail when activeTicketId changes
  const fetchThread = useCallback(async (ticketId: string) => {
    setLoadingThread(true);
    setThreadError(null);
    setIsTicketClosedMoreThan14Days(false);
    setReplyError(null);

    try {
      const detail = await getFounderTicket(ticketId);
      setThreadDetail(detail);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 404) {
        setThreadError('Ticket not found.');
      } else {
        setThreadError(formatApiErrorMessage(err, 'Failed to load ticket thread.'));
      }
    } finally {
      setLoadingThread(false);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      if (activeTicketId) {
        void fetchThread(activeTicketId);
      } else {
        setThreadDetail(null);
      }
    });
  }, [activeTicketId, fetchThread]);

  // Open ticket thread
  const handleSelectTicket = (id: string) => {
    setActiveTicketId(id);
    router.push(`/settings/help/${encodeURIComponent(id)}`);
  };

  const handleBackToList = () => {
    setActiveTicketId(null);
    setThreadDetail(null);
    router.push('/settings?tab=help');
  };

  // Submit New Ticket
  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setNewTicketError(null);
    setFieldErrors({});

    const trimmedSubject = newSubject.trim();
    const trimmedMessage = newMessage.trim();

    const localErrors: Record<string, string> = {};
    if (trimmedSubject.length < 3 || trimmedSubject.length > 200) {
      localErrors.subject = 'Subject must be between 3 and 200 characters.';
    }
    if (trimmedMessage.length < 1 || trimmedMessage.length > 5000) {
      localErrors.body = 'Message must be between 1 and 5000 characters.';
    }

    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors);
      return;
    }

    setSubmittingTicket(true);

    try {
      const created = await createFounderTicket({
        category: newCategory,
        subject: trimmedSubject,
        body: trimmedMessage,
      });

      setIsNewTicketOpen(false);
      setNewSubject('');
      setNewMessage('');
      setNewCategory('bug');

      // Navigate to created ticket
      if (created.id) {
        handleSelectTicket(created.id);
      } else {
        try {
          void fetchTickets(true);
        } catch {
          // ignore reload error
        }
      }
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        const data = err.data as { error?: { field_errors?: unknown } } | null;
        // The API sends field_errors as [{ field, message }], e.g. field "body.category".
        const list = Array.isArray(data?.error?.field_errors)
          ? (data.error.field_errors as Array<{ field?: string; message?: string }>)
          : [];
        const mapped: Record<string, string> = {};
        for (const item of list) {
          const key = (item.field ?? '').split('.').pop() ?? '';
          if (key && item.message && !mapped[key]) mapped[key] = item.message;
        }
        const known = ['category', 'subject', 'body'].some((k) => mapped[k]);
        if (err.status === 422 && known) {
          setFieldErrors(mapped);
        } else if (err.status === 422) {
          setNewTicketError(formatApiErrorMessage(err, 'Please check the ticket and try again.'));
        } else if (err.status === 429) {
          setNewTicketError(formatApiErrorMessage(err, 'Rate limit reached. Please try again later.'));
        } else {
          setNewTicketError(formatApiErrorMessage(err, 'Failed to create ticket.'));
        }
      } else {
        setNewTicketError(formatApiErrorMessage(err, 'Failed to create ticket.'));
      }
    } finally {
      setSubmittingTicket(false);
    }
  };

  // Submit Reply — replace thread cleanly from returned ticket payload (T3)
  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicketId) return;

    const trimmed = replyText.trim();
    if (trimmed.length < 1 || trimmed.length > 5000) return;

    setSendingReply(true);
    setReplyError(null);

    try {
      const updatedThread = await sendFounderMessage(activeTicketId, { body: trimmed });
      setReplyText('');
      setThreadDetail(updatedThread);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 409) {
        const data = err.data as { error?: { code?: string } } | null;
        if (data?.error?.code === 'TICKET_CLOSED') {
          setIsTicketClosedMoreThan14Days(true);
          return;
        }
      }
      setReplyError(formatApiErrorMessage(err, 'Failed to send reply.'));
    } finally {
      setSendingReply(false);
    }
  };

  // Format timestamp
  const formatTime = (isoString?: string) => {
    if (!isoString) return '';
    try {
      const d = new Date(isoString);
      return d.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return isoString;
    }
  };

  // =========================================================================
  // VIEW: THREAD DETAIL
  // =========================================================================
  if (activeTicketId) {
    if (loadingThread) {
      return (
        <div className="bg-surface border border-line rounded-card p-8 text-center space-y-4">
          <div className="w-8 h-8 border-2 border-brand-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-ink-muted font-body">Loading ticket thread...</p>
        </div>
      );
    }

    if (threadError || !threadDetail) {
      return (
        <div className="bg-surface border border-line rounded-card p-8 text-center space-y-4 font-body">
          <AlertCircle className="w-10 h-10 text-danger-700 mx-auto" />
          <h3 className="text-base font-semibold text-ink">
            {threadError || 'Ticket not found.'}
          </h3>
          <p className="text-sm text-ink-muted">
            This ticket may have been moved or you may not have permission to view it.
          </p>
          <button
            type="button"
            onClick={handleBackToList}
            className="px-4 py-2 bg-brand-600 text-white rounded-input text-sm font-medium hover:bg-brand-hover transition-colors shadow-card inline-flex items-center gap-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to tickets
          </button>
        </div>
      );
    }

    const isResolved = threadDetail.status === 'resolved';

    return (
      <div className="space-y-6 font-body">
        {/* Header / Nav */}
        <div className="bg-surface border border-line rounded-card p-6 shadow-card">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={handleBackToList}
                className="inline-flex items-center gap-1.5 text-xs text-ink-muted hover:text-ink font-medium mb-1 cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to all tickets
              </button>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="tabular-nums font-semibold text-sm text-ink-muted bg-surface-subtle px-2.5 py-0.5 rounded-[6px] border border-line">
                  {threadDetail.number}
                </span>
                <h2 className="text-lg font-bold text-ink">{threadDetail.subject}</h2>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-ink-muted">
                <span className="font-medium text-ink">
                  {FOUNDER_CATEGORY_LABELS[threadDetail.category] || threadDetail.category}
                </span>
                <span>•</span>
                <span>Created {formatTime(threadDetail.created_at)}</span>
              </div>
            </div>

            {/* Status Chip */}
            <div className="flex items-center gap-3 shrink-0">
              <span
                className={`px-3 py-1 text-xs font-semibold rounded-pill border ${
                  isResolved
                    ? 'bg-neutral-100 text-ink-muted border-line'
                    : 'bg-brand-50 text-brand-700 border-brand-200'
                }`}
              >
                {isResolved ? 'Resolved' : 'Open'}
              </span>
            </div>
          </div>
        </div>

        {/* Message Thread */}
        <div className="bg-surface border border-line rounded-card p-6 shadow-card space-y-6">
          <div className="space-y-4">
            {threadDetail.messages.length === 0 ? (
              <p className="text-sm text-ink-muted text-center py-6">No messages in this ticket yet.</p>
            ) : (
              threadDetail.messages.map((msg) => {
                const isFounderMsg = msg.author_kind === 'founder';

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isFounderMsg ? 'items-end' : 'items-start'}`}
                  >
                    <div className="flex items-center gap-2 mb-1 px-1">
                      <span className="text-xs font-semibold text-ink">{msg.author_name}</span>
                      <span className="text-[11px] text-ink-subtle">{formatTime(msg.created_at)}</span>
                    </div>
                    <div
                      className={`max-w-xl p-4 rounded-card text-sm leading-relaxed whitespace-pre-wrap ${
                        isFounderMsg
                          ? 'bg-brand-50 text-ink border border-brand-200 shadow-card'
                          : 'bg-surface-subtle text-ink border border-line shadow-card'
                      }`}
                    >
                      {msg.body}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Reply Area */}
          <div className="pt-6 border-t border-line">
            {isTicketClosedMoreThan14Days ? (
              <div className="p-4 bg-surface-subtle border border-line rounded-input text-center space-y-3">
                <p className="text-sm text-ink-muted font-medium">
                  This ticket was resolved more than 14 days ago.
                </p>
                <button
                  type="button"
                  onClick={() => setIsNewTicketOpen(true)}
                  className="px-4 py-2 bg-brand-600 text-white rounded-input text-sm font-semibold hover:bg-brand-hover shadow-card inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  Open a new ticket
                </button>
              </div>
            ) : (
              <form onSubmit={handleSendReply} className="space-y-3">
                {replyError && (
                  <div
                    role="alert"
                    className="p-3 bg-danger-50 border border-danger-200 text-danger-700 text-xs rounded-input flex items-center gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{replyError}</span>
                  </div>
                )}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-ink-muted">
                    <label htmlFor="founder-reply-input" className="font-medium text-ink">
                      Your reply
                    </label>
                    <span className="tabular-nums text-ink-subtle">{replyText.length} / 5000</span>
                  </div>
                  <textarea
                    id="founder-reply-input"
                    rows={4}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    disabled={sendingReply}
                    maxLength={5000}
                    placeholder="Type your reply here..."
                    className="w-full px-3.5 py-2.5 text-sm bg-surface-subtle border border-line rounded-input focus:outline-none focus:ring-1 focus:ring-brand-strong text-ink placeholder:text-ink-subtle resize-none disabled:opacity-60"
                  />
                  {isResolved && (
                    <p className="text-xs text-brand-600 font-medium">
                      Replying reopens this ticket.
                    </p>
                  )}
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={sendingReply || replyText.trim().length === 0}
                    className="px-4 py-2 bg-brand-600 text-white text-sm font-semibold rounded-input hover:bg-brand-hover shadow-card disabled:opacity-50 disabled:cursor-not-allowed transition-all inline-flex items-center gap-2 cursor-pointer"
                  >
                    {sendingReply ? (
                      <>
                        <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Sending...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" />
                        <span>Send reply</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW: TICKETS LIST
  // =========================================================================
  return (
    <div className="space-y-6 font-body">
      {/* Top Banner & Action */}
      <div className="bg-surface border border-line rounded-card p-6 shadow-card flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-modal bg-brand-50 flex items-center justify-center text-brand-700 shrink-0">
            <LifeBuoy className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-ink">Help & Support</h2>
            <p className="text-xs text-ink-muted">
              Have questions or run into an issue? Create a support ticket and our team will assist you.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsNewTicketOpen(true)}
          className="px-4 py-2 bg-brand-600 text-white rounded-input text-xs md:text-sm font-semibold hover:bg-brand-hover transition-colors shadow-card inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New ticket</span>
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 border-b border-line pb-2">
        {(['all', 'open', 'resolved'] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setFilterStatus(st)}
            className={`px-3.5 py-1.5 rounded-pill text-xs font-semibold transition-colors cursor-pointer capitalize border ${
              filterStatus === st
                ? 'bg-neutral-900 text-white border-neutral-900 shadow-card'
                : 'text-ink-muted hover:text-ink hover:bg-surface-subtle border-transparent'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {/* Tickets List Card */}
      <div className="bg-surface border border-line rounded-card shadow-card overflow-hidden">
        {loadingList ? (
          <div className="p-8 text-center space-y-3">
            <div className="w-7 h-7 border-2 border-brand-600 border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-xs text-ink-muted">Loading your support tickets...</p>
          </div>
        ) : listError ? (
          <div className="p-8 text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-danger-700 mx-auto" />
            <p className="text-sm font-medium text-ink">{listError}</p>
            <button
              type="button"
              onClick={() => void fetchTickets(true)}
              className="px-3.5 py-1.5 bg-surface-subtle border border-line rounded-input text-xs font-medium hover:bg-neutral-100 text-ink transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Retry
            </button>
          </div>
        ) : tickets.length === 0 ? (
          <div className="p-12 text-center space-y-4">
            <div className="w-12 h-12 rounded-modal bg-surface-subtle border border-line flex items-center justify-center mx-auto text-ink-subtle">
              <MessageSquare className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-ink">No tickets yet</h3>
              <p className="text-xs text-ink-muted max-w-sm mx-auto">
                {filterStatus === 'all'
                  ? 'You have not submitted any support tickets yet. Need help with anything?'
                  : `No ${filterStatus} tickets found.`}
              </p>
            </div>
            {filterStatus === 'all' && (
              <button
                type="button"
                onClick={() => setIsNewTicketOpen(true)}
                className="px-4 py-2 bg-brand-600 text-white rounded-input text-xs font-semibold hover:bg-brand-hover shadow-card inline-flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                New ticket
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-line">
            {tickets.map((t) => {
              const isOpen = t.status === 'open';
              const isWaitingForYou = t.last_author === 'staff' && isOpen;

              return (
                <div
                  key={t.id}
                  onClick={() => handleSelectTicket(t.id)}
                  className="p-4 md:px-6 hover:bg-surface-subtle transition-colors cursor-pointer flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="tabular-nums font-semibold text-xs text-ink-muted bg-surface-subtle px-2 py-0.5 rounded-[6px] border border-line">
                        {t.number}
                      </span>
                      <h4 className="text-sm font-semibold text-ink truncate hover:text-brand-600 transition-colors">
                        {t.subject}
                      </h4>
                      {isWaitingForYou && (
                        <span className="bg-warning-50 text-warning-700 border border-warning-100 text-[11px] font-semibold px-2 py-0.5 rounded-pill">
                          Waiting for you
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                      <span>{FOUNDER_CATEGORY_LABELS[t.category] || t.category}</span>
                      <span>•</span>
                      <span>Last reply {formatRelativeTime(t.last_message_at)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`px-2.5 py-0.5 text-xs font-semibold rounded-pill border ${
                        isOpen
                          ? 'bg-brand-50 text-brand-700 border-brand-200'
                          : 'bg-neutral-100 text-ink-muted border-line'
                      }`}
                    >
                      {isOpen ? 'Open' : 'Resolved'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {nextCursor && !loadingList && (
          <div className="p-4 border-t border-line text-center bg-surface-subtle">
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void fetchTickets(false, nextCursor)}
              className="px-4 py-2 bg-surface border border-line rounded-input text-xs font-semibold text-ink hover:bg-neutral-100 shadow-card transition-colors disabled:opacity-50 cursor-pointer"
            >
              {loadingMore ? 'Loading...' : 'Load more tickets'}
            </button>
          </div>
        )}
      </div>

      {/* New Ticket Modal */}
      {isNewTicketOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-ticket-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150"
        >
          <div
            className="relative w-full max-w-lg bg-surface border border-line rounded-modal shadow-raised overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-line bg-surface-subtle">
              <div className="flex items-center gap-2 text-brand-600">
                <LifeBuoy className="w-5 h-5" />
                <h3 id="new-ticket-modal-title" className="text-base font-bold text-ink">
                  Create Support Ticket
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsNewTicketOpen(false)}
                disabled={submittingTicket}
                className="text-ink-muted hover:text-ink p-1 rounded-[6px] transition-colors cursor-pointer"
                aria-label="Close dialog"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleCreateTicket} className="p-6 space-y-4">
              {newTicketError && (
                <div
                  role="alert"
                  className="p-3 bg-danger-50 border border-danger-200 text-danger-700 text-xs rounded-input flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{newTicketError}</span>
                </div>
              )}

              {/* Category */}
              <div className="space-y-1.5">
                <label htmlFor="ticket-category-select" className="text-xs font-medium text-ink-muted">
                  Category <span className="text-danger-700">*</span>
                </label>
                <select
                  id="ticket-category-select"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as SupportCategory)}
                  disabled={submittingTicket}
                  className="w-full px-3.5 py-2 text-sm bg-surface-subtle border border-line rounded-input focus:outline-none focus:ring-1 focus:ring-brand-strong text-ink"
                >
                  <option value="billing">Billing</option>
                  <option value="account">Account</option>
                  <option value="bug">Something is broken</option>
                  <option value="how_to">How do I...</option>
                  <option value="feature_request">Feature request</option>
                  <option value="other">Other</option>
                </select>
                {fieldErrors.category && (
                  <p className="text-xs text-danger-700">{fieldErrors.category}</p>
                )}
              </div>

              {/* Subject */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <label htmlFor="ticket-subject-input" className="font-medium text-ink">
                    Subject <span className="text-danger-700">*</span>
                  </label>
                  <span className="tabular-nums text-ink-subtle">{newSubject.length} / 200</span>
                </div>
                <input
                  id="ticket-subject-input"
                  type="text"
                  value={newSubject}
                  onChange={(e) => setNewSubject(e.target.value)}
                  disabled={submittingTicket}
                  placeholder="Summary of the issue..."
                  maxLength={200}
                  className="w-full px-3.5 py-2 text-sm bg-surface-subtle border border-line rounded-input focus:outline-none focus:ring-1 focus:ring-brand-strong text-ink placeholder:text-ink-subtle"
                />
                {fieldErrors.subject && (
                  <p className="text-xs text-danger-700">{fieldErrors.subject}</p>
                )}
              </div>

              {/* Message */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <label htmlFor="ticket-message-input" className="font-medium text-ink">
                    Message <span className="text-danger-700">*</span>
                  </label>
                  <span className="tabular-nums text-ink-subtle">{newMessage.length} / 5000</span>
                </div>
                <textarea
                  id="ticket-message-input"
                  rows={4}
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  disabled={submittingTicket}
                  placeholder="Provide as much detail as possible..."
                  maxLength={5000}
                  className="w-full px-3.5 py-2 text-sm bg-surface-subtle border border-line rounded-input focus:outline-none focus:ring-1 focus:ring-brand-strong text-ink placeholder:text-ink-subtle resize-none"
                />
                {fieldErrors.body && (
                  <p className="text-xs text-danger-700">{fieldErrors.body}</p>
                )}
              </div>

              {/* Footer */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-line">
                <button
                  type="button"
                  onClick={() => setIsNewTicketOpen(false)}
                  disabled={submittingTicket}
                  className="px-4 py-2 text-xs md:text-sm font-medium text-ink-muted hover:text-ink rounded-input transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingTicket}
                  className="px-4 py-2 bg-brand-600 text-white text-xs md:text-sm font-semibold rounded-input hover:bg-brand-hover shadow-card disabled:opacity-50 transition-all inline-flex items-center gap-2 cursor-pointer"
                >
                  {submittingTicket ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>Submitting...</span>
                    </>
                  ) : (
                    'Submit ticket'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
