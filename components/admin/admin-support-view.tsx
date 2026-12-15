'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  LifeBuoy,
  Search,
  AlertCircle,
  Send,
  ShieldAlert,
  Lock,
  User,
  MessageSquare,
  FileText,
  X,
  CheckCircle2,
} from 'lucide-react';
import {
  getAdminSupportCounts,
  getAdminSupportTickets,
  getAdminSupportTicket,
  getAdminSupportAssignees,
  getAdminCannedResponses,
  replyAdminSupportTicket,
  addAdminSupportNote,
  updateAdminSupportPriority,
  assignAdminSupportTicket,
  escalateAdminSupportTicket,
  resolveAdminSupportTicket,
  reopenAdminSupportTicket,
  type AdminSupportCounts,
  type AdminTicketItem,
  type AdminTicketDetail,
  type AdminSupportAssignee,
  type AdminCannedResponse,
  type TicketTab,
  type TicketPriority,
  type SlaState,
  ApiError,
} from '@/lib/api/admin-tickets';
import { type AdminMeResponse } from '@/lib/api/admin';
import { formatApiErrorMessage } from '@/lib/api/client';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import { CannedResponsesDialog } from '@/components/admin/canned-responses-dialog';

export interface AdminSupportViewProps {
  adminMe: AdminMeResponse;
  initialTicketId?: string | null;
  /** Called with every API error; returns true when the staff member was revoked (the page then redirects). */
  onPotentialRevoke?: (err: unknown) => boolean;
}

function errorCode(err: ApiError): string | undefined {
  const data = err.data as { error?: { code?: string } } | null | undefined;
  return data?.error?.code;
}

function renderPriorityBadge(priority: TicketPriority) {
  const map: Record<TicketPriority, string> = {
    P1: 'bg-danger-50 text-danger-700 border-danger-200',
    P2: 'bg-warning-50 text-warning-700 border-warning-100',
    P3: 'bg-brand-50 text-brand-700 border-brand-200',
    P4: 'bg-neutral-100 text-ink-muted border-line',
  };
  return (
    <span className={`px-2 py-0.5 text-xs font-bold rounded-pill border ${map[priority] || map.P4}`}>
      {priority}
    </span>
  );
}

function renderSlaBadge(sla: { state: SlaState; due_at: string | null }) {
  if (sla.state === 'breached') {
    return (
      <span className="px-2 py-0.5 text-xs font-semibold rounded-pill bg-danger-50 text-danger-700 border border-danger-200">
        Overdue
      </span>
    );
  }
  if (sla.state === 'met') {
    return (
      <span className="px-2 py-0.5 text-xs font-semibold rounded-pill bg-success-50 text-success-700 border border-success-100">
        Met
      </span>
    );
  }
  if (sla.state === 'late') {
    return (
      <span className="px-2 py-0.5 text-xs font-semibold rounded-pill bg-neutral-100 text-ink-muted border border-line">
        Answered late
      </span>
    );
  }

  // Countdown calculation for due_soon or ok
  let timeLabel = 'Due soon';
  if (sla.due_at) {
    try {
      const diff = new Date(sla.due_at).getTime() - Date.now();
      if (diff > 0) {
        const hours = Math.floor(diff / (1000 * 60 * 60));
        const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
        timeLabel = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;
      } else {
        timeLabel = 'Overdue';
      }
    } catch {
      timeLabel = 'Due soon';
    }
  }

  if (sla.state === 'due_soon') {
    return (
      <span className="px-2 py-0.5 text-xs font-semibold rounded-pill bg-warning-50 text-warning-700 border border-warning-100">
        {timeLabel}
      </span>
    );
  }

  return (
    <span className="px-2 py-0.5 text-xs font-semibold rounded-pill bg-surface-subtle text-ink-muted border border-line">
      {timeLabel}
    </span>
  );
}

function formatAge(dateStr?: string): string {
  if (!dateStr) return '';
  try {
    const diffMs = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diffMs / 60000);
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  } catch {
    return dateStr;
  }
}

export function AdminSupportView({
  adminMe,
  initialTicketId,
  onPotentialRevoke,
}: AdminSupportViewProps): React.JSX.Element {
  // Revoked mid-session: the page redirects, so the caller stops handling the error.
  const revoked = useCallback((err: unknown) => onPotentialRevoke?.(err) === true, [onPotentialRevoke]);
  const listReqId = useRef(0);
  const detailReqId = useRef(0);
  const [controlError, setControlError] = useState<string | null>(null);
  // Tabs & Counts
  const [activeTab, setActiveTab] = useState<TicketTab>('open');
  const [counts, setCounts] = useState<AdminSupportCounts>({
    open: 0,
    mine: 0,
    resolved: 0,
    breached: 0,
    unassigned: 0,
  });

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<TicketPriority | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [slaFilter, setSlaFilter] = useState<'all' | 'breached' | 'due_soon'>('all');
  const [escalatedOnly, setEscalatedOnly] = useState(false);
  const [unassignedOnly, setUnassignedOnly] = useState(false);

  // Tickets List
  const [tickets, setTickets] = useState<AdminTicketItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  // Selected Ticket & Thread
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(initialTicketId || null);
  const [ticketDetail, setTicketDetail] = useState<AdminTicketDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Thread Sub-Tab: Conversation vs Internal Notes
  const [threadTab, setThreadTab] = useState<'conversation' | 'notes'>('conversation');

  // Assignees & Canned Responses
  const [assignees, setAssignees] = useState<AdminSupportAssignee[]>([]);
  const [cannedResponses, setCannedResponses] = useState<AdminCannedResponse[]>([]);
  const [isCannedManagerOpen, setIsCannedManagerOpen] = useState(false);

  // Reply & Note text states
  const [replyText, setReplyText] = useState('');
  const [isReplying, setIsReplying] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  const [noteText, setNoteText] = useState('');
  const [isAddingNote, setIsAddingNote] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  // Action Modals State
  const [isEscalateModalOpen, setIsEscalateModalOpen] = useState(false);
  const [escalateReason, setEscalateReason] = useState('');
  const [isEscalating, setIsEscalating] = useState(false);
  const [escalateError, setEscalateError] = useState<string | null>(null);

  // Resolve Modal State (No TOTP)
  const [isResolveModalOpen, setIsResolveModalOpen] = useState(false);
  const [closingMessage, setClosingMessage] = useState('');
  const [isResolving, setIsResolving] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);

  // Reopen Modal State
  const [isReopenModalOpen, setIsReopenModalOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState('');
  const [isReopening, setIsReopening] = useState(false);
  const [reopenError, setReopenError] = useState<string | null>(null);
  const escalateDialogRef = useDialogFocus(isEscalateModalOpen, isEscalating ? undefined : () => setIsEscalateModalOpen(false));
  const resolveDialogRef = useDialogFocus(isResolveModalOpen, isResolving ? undefined : () => setIsResolveModalOpen(false));
  const reopenDialogRef = useDialogFocus(isReopenModalOpen, isReopening ? undefined : () => setIsReopenModalOpen(false));

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Fetch counts
  const fetchCounts = useCallback(async () => {
    try {
      const data = await getAdminSupportCounts();
      setCounts(data);
    } catch (err: unknown) {
      revoked(err);
    }
  }, [revoked]);

  // Fetch assignees
  const fetchAssignees = useCallback(async () => {
    try {
      const data = await getAdminSupportAssignees();
      setAssignees(data);
    } catch (err: unknown) {
      revoked(err);
    }
  }, [revoked]);

  // Fetch canned responses
  const fetchCanned = useCallback(async () => {
    try {
      const data = await getAdminCannedResponses();
      setCannedResponses(data);
    } catch (err: unknown) {
      revoked(err);
    }
  }, [revoked]);

  useEffect(() => {
    queueMicrotask(() => {
      void fetchCounts();
      void fetchAssignees();
      void fetchCanned();
    });
  }, [fetchCounts, fetchAssignees, fetchCanned]);

  // Fetch Tickets List
  const fetchTickets = useCallback(
    async (reset = true, cursor?: string) => {
      const reqId = ++listReqId.current;
      if (reset) {
        setLoadingList(true);
        setListError(null);
      } else {
        setLoadingMore(true);
      }

      try {
        const res = await getAdminSupportTickets({
          tab: activeTab,
          priority: priorityFilter,
          category: categoryFilter,
          sla: slaFilter,
          escalated: escalatedOnly,
          unassigned: unassignedOnly,
          query: debouncedQuery,
          cursor,
        });
        // A newer filter change started while this answered: drop the stale list.
        if (reqId !== listReqId.current) return;

        if (reset) {
          setTickets(res.tickets);
          setSelectedTicketId((prev) => prev || (res.tickets.length > 0 ? res.tickets[0].id : null));
        } else {
          setTickets((prev) => [...prev, ...res.tickets]);
        }
        setNextCursor(res.next_cursor);
      } catch (err: unknown) {
        if (reqId !== listReqId.current || revoked(err)) return;
        setListError(formatApiErrorMessage(err, 'Failed to load tickets.'));
      } finally {
        if (reqId === listReqId.current) {
          setLoadingList(false);
          setLoadingMore(false);
        }
      }
    },
    [
      revoked,
      activeTab,
      priorityFilter,
      categoryFilter,
      slaFilter,
      escalatedOnly,
      unassignedOnly,
      debouncedQuery,
    ]
  );

  useEffect(() => {
    queueMicrotask(() => {
      void fetchTickets(true);
    });
  }, [fetchTickets]);

  // Fetch Ticket Detail
  const fetchDetail = useCallback(async (id: string) => {
    const reqId = ++detailReqId.current;
    setLoadingDetail(true);
    setDetailError(null);
    setReplyError(null);
    setNoteError(null);

    try {
      const detail = await getAdminSupportTicket(id);
      // Staff clicked another ticket meanwhile: never show this thread under the new selection.
      if (reqId !== detailReqId.current) return;
      setTicketDetail(detail);
    } catch (err: unknown) {
      if (reqId !== detailReqId.current || revoked(err)) return;
      setDetailError(formatApiErrorMessage(err, 'Failed to load ticket thread.'));
    } finally {
      if (reqId === detailReqId.current) setLoadingDetail(false);
    }
  }, [revoked]);

  useEffect(() => {
    queueMicrotask(() => {
      if (selectedTicketId) {
        void fetchDetail(selectedTicketId);
      } else {
        setTicketDetail(null);
      }
    });
  }, [selectedTicketId, fetchDetail]);

  // -------------------------------------------------------------------------
  // Handlers
  // -------------------------------------------------------------------------

  // Select Canned Response
  const handleSelectCanned = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const id = e.target.value;
    if (!id) return;
    const item = cannedResponses.find((c) => c.id === id);
    if (item) {
      setReplyText((prev) => (prev ? `${prev}\n\n${item.body}` : item.body));
    }
    e.target.value = '';
  };

  // Send Reply — replace thread cleanly from returned ticket payload (T3)
  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicketId) return;
    const body = replyText.trim();
    if (!body) return;

    setIsReplying(true);
    setReplyError(null);

    try {
      const updatedTicket = await replyAdminSupportTicket(selectedTicketId, { body });
      setReplyText('');
      setTicketDetail(updatedTicket);
      setTickets((prev) =>
        prev.map((t) =>
          t.id === updatedTicket.id
            ? {
                ...t,
                assignee: updatedTicket.assignee,
                sla: updatedTicket.sla,
                status: updatedTicket.status,
              }
            : t
        )
      );

      // Reload error isolation (#14)
      try {
        void fetchCounts();
      } catch {
        // ignore background reload failure
      }
    } catch (err: unknown) {
      if (revoked(err)) return;
      if (err instanceof ApiError && errorCode(err) === 'TICKET_RESOLVED') {
        void fetchDetail(selectedTicketId);
      }
      setReplyError(formatApiErrorMessage(err, 'Failed to send reply.'));
    } finally {
      setIsReplying(false);
    }
  };

  // Add Internal Note — replace thread cleanly from returned ticket payload (T3)
  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicketId) return;
    const body = noteText.trim();
    if (!body) return;

    setIsAddingNote(true);
    setNoteError(null);

    try {
      const updatedTicket = await addAdminSupportNote(selectedTicketId, { body });
      setNoteText('');
      setTicketDetail(updatedTicket);
    } catch (err: unknown) {
      if (revoked(err)) return;
      setNoteError(formatApiErrorMessage(err, 'Failed to add internal note.'));
    } finally {
      setIsAddingNote(false);
    }
  };

  // Change Priority: the API answers with the whole ticket, so the SLA chip and assignee stay in step.
  const applyUpdatedTicket = (updated: AdminTicketDetail) => {
    setTicketDetail(updated);
    setTickets((prev) =>
      prev.map((t) =>
        t.id === updated.id
          ? { ...t, priority: updated.priority, assignee: updated.assignee, sla: updated.sla, status: updated.status }
          : t
      )
    );
  };

  const handlePriorityChange = async (newPriority: TicketPriority) => {
    if (!selectedTicketId || !ticketDetail) return;
    setControlError(null);
    try {
      applyUpdatedTicket(await updateAdminSupportPriority(selectedTicketId, newPriority));
    } catch (err: unknown) {
      if (revoked(err)) return;
      setControlError(formatApiErrorMessage(err, 'Failed to update priority.'));
      void fetchDetail(selectedTicketId);
    }
  };

  // Assign Ticket
  const handleAssignTicket = async (assigneeId: string | null) => {
    if (!selectedTicketId || !ticketDetail) return;
    setControlError(null);
    try {
      applyUpdatedTicket(await assignAdminSupportTicket(selectedTicketId, assigneeId));
      void fetchCounts();
    } catch (err: unknown) {
      if (revoked(err)) return;
      setControlError(formatApiErrorMessage(err, 'Failed to assign ticket.'));
      void fetchDetail(selectedTicketId);
    }
  };

  // Escalate Ticket
  const handleEscalate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicketId) return;
    const reason = escalateReason.trim();
    if (reason.length < 10 || reason.length > 500) return;

    setIsEscalating(true);
    setEscalateError(null);

    try {
      await escalateAdminSupportTicket(selectedTicketId, { reason });
      setIsEscalateModalOpen(false);
      setEscalateReason('');

      // Reload error isolation (#14)
      try {
        void fetchDetail(selectedTicketId);
        void fetchCounts();
        void fetchTickets(true);
      } catch {
        // ignore reload error
      }
    } catch (err: unknown) {
      if (revoked(err)) return;
      if (err instanceof ApiError && err.status === 409 && errorCode(err) === 'ALREADY_ESCALATED') {
        setEscalateError('This ticket has already been escalated.');
        void fetchDetail(selectedTicketId);
      } else {
        setEscalateError(formatApiErrorMessage(err, 'Failed to escalate ticket.'));
      }
    } finally {
      setIsEscalating(false);
    }
  };

  // Reopen Ticket (T5: validate optional reason is 10-500 chars when provided)
  const trimmedReopenReason = reopenReason.trim();
  const isReopenReasonInvalid =
    trimmedReopenReason.length > 0 &&
    (trimmedReopenReason.length < 10 || trimmedReopenReason.length > 500);

  const handleReopen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicketId) return;

    if (isReopenReasonInvalid) {
      setReopenError('Reason must be between 10 and 500 characters when provided.');
      return;
    }

    setIsReopening(true);
    setReopenError(null);

    try {
      await reopenAdminSupportTicket(
        selectedTicketId,
        trimmedReopenReason ? { reason: trimmedReopenReason } : undefined
      );
      setIsReopenModalOpen(false);
      setReopenReason('');

      // Reload error isolation (#14)
      try {
        void fetchDetail(selectedTicketId);
        void fetchCounts();
        void fetchTickets(true);
      } catch {
        // ignore reload error
      }
    } catch (err: unknown) {
      if (revoked(err)) return;
      if (err instanceof ApiError && err.status === 409) {
        setReopenError(formatApiErrorMessage(err, 'Ticket state conflict. Refreshing ticket...'));
        try {
          void fetchDetail(selectedTicketId);
        } catch {
          // ignore
        }
      } else {
        setReopenError(formatApiErrorMessage(err, 'Failed to reopen ticket.'));
      }
    } finally {
      setIsReopening(false);
    }
  };

  // Resolve Ticket without TOTP (#3 — Decision T3)
  const handleConfirmResolve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicketId) return;

    setIsResolving(true);
    setResolveError(null);

    try {
      const msg = closingMessage.trim();
      await resolveAdminSupportTicket(selectedTicketId, msg ? { message: msg } : undefined);

      setIsResolveModalOpen(false);
      setClosingMessage('');

      // Post-action reload in separate try/catch (#14)
      try {
        void fetchCounts();
        void fetchTickets(true);
        if (selectedTicketId) {
          void fetchDetail(selectedTicketId);
        }
      } catch {
        // ignore background reload failure
      }
    } catch (err: unknown) {
      if (revoked(err)) return;
      setResolveError(formatApiErrorMessage(err, 'Failed to resolve ticket.'));
    } finally {
      setIsResolving(false);
    }
  };

  return (
    <div className="space-y-6 font-body">
      {/* Header Tabs & Canned Manager Button */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-line pb-4">
        {/* Sub-Tabs */}
        <div className="flex items-center gap-2">
          {(
            [
              { id: 'open', label: 'Open', count: counts.open },
              { id: 'mine', label: 'Mine', count: counts.mine },
              { id: 'resolved', label: 'Resolved', count: counts.resolved },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                setSelectedTicketId(null);
              }}
              className={`px-4 py-2 rounded-pill text-xs font-semibold transition-all inline-flex items-center gap-2 border cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-neutral-900 text-white border-neutral-900 shadow-card'
                  : 'text-ink-muted hover:text-ink hover:bg-surface-subtle border-transparent'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`tabular-nums text-[11px] px-1.5 py-0.2 rounded-full ${
                  activeTab === tab.id ? 'bg-white/20 text-white' : 'bg-surface-subtle text-ink-muted'
                }`}
              >
                {tab.count}
              </span>
            </button>
          ))}

          {/* Breached & Unassigned Quick Chips */}
          <div className="hidden lg:flex items-center gap-2 ml-4 pl-4 border-l border-line">
            {counts.breached > 0 && (
              <span className="px-2.5 py-1 text-xs font-semibold rounded-pill bg-danger-50 text-danger-700 border border-danger-200">
                {counts.breached} overdue
              </span>
            )}
            {counts.unassigned > 0 && (
              <span className="px-2.5 py-1 text-xs font-semibold rounded-pill bg-surface-subtle text-ink-muted border border-line">
                {counts.unassigned} unassigned
              </span>
            )}
          </div>
        </div>

        {/* Manage Canned Responses */}
        <button
          type="button"
          onClick={() => setIsCannedManagerOpen(true)}
          className="px-3.5 py-2 bg-surface-subtle border border-line rounded-input text-xs font-semibold text-ink hover:bg-neutral-100 shadow-card transition-colors inline-flex items-center gap-2 cursor-pointer self-start md:self-auto"
        >
          <MessageSquare className="w-4 h-4 text-brand-600" />
          <span>Manage replies</span>
        </button>
      </div>

      {/* Filters Row */}
      <div className="bg-surface border border-line rounded-card p-4 shadow-card space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {/* Search Box */}
          <div className="md:col-span-2 relative">
            <Search className="w-4 h-4 text-ink-subtle absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search subject, T-1001, person, workspace..."
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-surface-subtle border border-line rounded-input focus:outline-none focus:ring-1 focus:ring-brand-500 text-ink placeholder:text-ink-subtle"
            />
          </div>

          {/* Priority Filter */}
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as TicketPriority | 'all')}
            className="px-3 py-1.5 text-xs bg-surface-subtle border border-line rounded-input focus:outline-none focus:ring-1 focus:ring-brand-500 text-ink"
          >
            <option value="all">All Priorities</option>
            <option value="P1">P1 - Critical</option>
            <option value="P2">P2 - High</option>
            <option value="P3">P3 - Medium</option>
            <option value="P4">P4 - Low</option>
          </select>

          {/* Category Filter */}
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-surface-subtle border border-line rounded-input focus:outline-none focus:ring-1 focus:ring-brand-500 text-ink"
          >
            <option value="all">All Categories</option>
            <option value="billing">Billing</option>
            <option value="account">Account</option>
            <option value="bug">Something is broken</option>
            <option value="how_to">How do I...</option>
            <option value="feature_request">Feature request</option>
            <option value="other">Other</option>
          </select>

          {/* SLA Filter */}
          <select
            value={slaFilter}
            onChange={(e) => setSlaFilter(e.target.value as 'all' | 'breached' | 'due_soon')}
            className="px-3 py-1.5 text-xs bg-surface-subtle border border-line rounded-input focus:outline-none focus:ring-1 focus:ring-brand-500 text-ink"
          >
            <option value="all">All SLA States</option>
            <option value="breached">Breached (Overdue)</option>
            <option value="due_soon">Due Soon</option>
          </select>

          {/* Toggles */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setEscalatedOnly(!escalatedOnly)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-pill border transition-colors cursor-pointer ${
                escalatedOnly
                  ? 'bg-danger-50 text-danger-700 border-danger-200 shadow-card'
                  : 'text-ink-muted border-line hover:bg-surface-subtle'
              }`}
            >
              Escalated
            </button>
            <button
              type="button"
              onClick={() => setUnassignedOnly(!unassignedOnly)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-pill border transition-colors cursor-pointer ${
                unassignedOnly
                  ? 'bg-brand-50 text-brand-700 border-brand-200 shadow-card'
                  : 'text-ink-muted border-line hover:bg-surface-subtle'
              }`}
            >
              Unassigned
            </button>
          </div>
        </div>
      </div>

      {/* Main Split Layout: Tickets List (Left) + Thread Pane (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Tickets List */}
        <div className="lg:col-span-5 bg-surface border border-line rounded-card shadow-card overflow-hidden">
          <div className="px-4 py-3 border-b border-line bg-surface-subtle flex items-center justify-between">
            <h4 className="text-xs font-bold text-ink uppercase tracking-wider">
              {activeTab} Tickets
            </h4>
            <span className="text-xs text-ink-muted font-medium tabular-nums">
              {tickets.length} loaded
            </span>
          </div>

          {loadingList ? (
            <div className="p-8 text-center space-y-2">
              <div className="w-6 h-6 border-2 border-brand-600 border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs text-ink-muted">Loading tickets...</p>
            </div>
          ) : listError ? (
            <div className="p-6 text-center space-y-2">
              <AlertCircle className="w-6 h-6 text-danger-700 mx-auto" />
              <p className="text-xs font-medium text-ink">{listError}</p>
              <button
                type="button"
                onClick={() => void fetchTickets(true)}
                className="px-3 py-1 bg-surface-subtle border border-line rounded-input text-xs font-medium text-ink hover:bg-neutral-100 cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : tickets.length === 0 ? (
            <div className="p-8 text-center text-xs text-ink-muted">
              Nothing matches that search.
            </div>
          ) : (
            <div className="divide-y divide-line max-h-[700px] overflow-y-auto">
              {tickets.map((t) => {
                const isSelected = t.id === selectedTicketId;
                const founderDisplayName = t.founder?.name || t.founder?.email || 'Unknown founder';

                return (
                  <div
                    key={t.id}
                    onClick={() => setSelectedTicketId(t.id)}
                    className={`p-4 transition-colors cursor-pointer space-y-2 ${
                      isSelected
                        ? 'bg-brand-50 border-l-4 border-l-brand-600'
                        : 'hover:bg-surface-subtle'
                    }`}
                  >
                    {/* Top Row: Number, Priority, Escalated, SLA */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="tabular-nums font-bold text-xs text-ink-muted bg-surface-subtle px-1.5 py-0.5 rounded-[4px] border border-line">
                          {t.number}
                        </span>
                        {renderPriorityBadge(t.priority)}
                        {t.escalated && (
                          <span className="px-1.5 py-0.2 text-[10px] font-bold uppercase rounded-pill bg-danger text-white">
                            Escalated
                          </span>
                        )}
                      </div>
                      <div className="shrink-0">{renderSlaBadge(t.sla)}</div>
                    </div>

                    {/* Subject */}
                    <h5 className="text-sm font-semibold text-ink line-clamp-1">{t.subject}</h5>

                    {/* Details: Founder, Workspace, Assignee, Age */}
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                      <span className="font-medium text-ink">{founderDisplayName}</span>
                      <span>•</span>
                      <span>
                        {t.workspace.name} ({t.workspace.plan_key})
                      </span>
                      <span>•</span>
                      <span className="text-ink-subtle">{formatAge(t.created_at)}</span>
                    </div>

                    <div className="text-[11px] text-ink-subtle flex items-center gap-1">
                      <User className="w-3 h-3" />
                      <span>{t.assignee?.name || 'Unassigned'}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Load More Button */}
          {nextCursor && !loadingList && (
            <div className="p-3 border-t border-line text-center bg-surface-subtle">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void fetchTickets(false, nextCursor)}
                className="px-3.5 py-1.5 bg-surface border border-line rounded-input text-xs font-semibold text-ink hover:bg-neutral-100 shadow-card transition-colors disabled:opacity-50 cursor-pointer"
              >
                {loadingMore ? 'Loading...' : 'Load more'}
              </button>
            </div>
          )}
        </div>

        {/* Right Column: Thread Pane */}
        <div className="lg:col-span-7 bg-surface border border-line rounded-card shadow-card overflow-hidden">
          {!selectedTicketId ? (
            <div className="p-12 text-center text-xs text-ink-muted space-y-2">
              <LifeBuoy className="w-8 h-8 text-ink-subtle mx-auto" />
              <p>Select a ticket from the list to view conversation and take action.</p>
            </div>
          ) : loadingDetail ? (
            <div className="p-12 text-center space-y-2">
              <div className="w-7 h-7 border-2 border-brand-600 border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs text-ink-muted">Loading ticket thread...</p>
            </div>
          ) : detailError || !ticketDetail ? (
            <div className="p-8 text-center space-y-3">
              <AlertCircle className="w-8 h-8 text-danger-700 mx-auto" />
              <p className="text-sm font-semibold text-ink">{detailError || 'Ticket not found.'}</p>
              <button
                type="button"
                onClick={() => void fetchDetail(selectedTicketId)}
                className="px-3.5 py-1.5 bg-surface-subtle border border-line rounded-input text-xs font-medium text-ink hover:bg-neutral-100 cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : (
            <div className="flex flex-col h-full">
              {/* Thread Header */}
              <div className="p-5 border-b border-line bg-surface-subtle space-y-4">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="tabular-nums font-bold text-xs bg-surface px-2 py-0.5 rounded-[4px] border border-line text-ink-muted">
                        {ticketDetail.number}
                      </span>
                      <span className="text-xs text-ink-muted font-medium capitalize">
                        {ticketDetail.category}
                      </span>
                      {ticketDetail.escalated && (
                        <span className="px-2 py-0.5 text-xs font-bold uppercase rounded-pill bg-danger text-white">
                          Escalated
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-bold text-ink">{ticketDetail.subject}</h3>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted pt-0.5">
                      <span className="font-semibold text-ink">
                        {ticketDetail.founder?.name || ticketDetail.founder?.email || 'Unknown founder'}
                      </span>
                      {ticketDetail.founder?.email && <span>({ticketDetail.founder.email})</span>}
                      <span>•</span>
                      <span>
                        {ticketDetail.workspace.name} · {ticketDetail.workspace.plan_key}
                      </span>
                    </div>
                  </div>

                  {/* Actions Toolbar */}
                  <div className="flex items-center gap-2 shrink-0">
                    {ticketDetail.status !== 'resolved' ? (
                      <>
                        {!ticketDetail.escalated && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsEscalateModalOpen(true);
                              setEscalateReason('');
                              setEscalateError(null);
                            }}
                            className="px-3 py-1.5 bg-danger-50 text-danger-700 border border-danger-200 rounded-input text-xs font-semibold hover:bg-danger-100 shadow-card transition-colors cursor-pointer"
                          >
                            Escalate
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setIsResolveModalOpen(true);
                            setClosingMessage('');
                            setResolveError(null);
                          }}
                          className="px-3.5 py-1.5 bg-brand-600 text-white rounded-input text-xs font-semibold hover:bg-brand-hover shadow-card transition-colors cursor-pointer"
                        >
                          Resolve ticket
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setIsReopenModalOpen(true);
                          setReopenReason('');
                          setReopenError(null);
                        }}
                        className="px-3.5 py-1.5 bg-surface border border-line rounded-input text-xs font-semibold text-ink hover:bg-neutral-100 shadow-card transition-colors cursor-pointer"
                      >
                        Reopen ticket
                      </button>
                    )}
                  </div>
                </div>

                {controlError && (
                  <div role="alert" className="p-2.5 bg-danger-50 border border-danger-200 text-danger-700 text-xs rounded-input flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{controlError}</span>
                  </div>
                )}

                {/* Priority & Assignee Selects */}
                <div className="flex flex-wrap items-center gap-4 pt-3 border-t border-line text-xs">
                  <div className="flex items-center gap-2">
                    <span className="text-ink-muted font-medium">Priority:</span>
                    <select
                      value={ticketDetail.priority}
                      disabled={ticketDetail.status === 'resolved'}
                      title={ticketDetail.status === 'resolved' ? 'Reopen the ticket to change this.' : undefined}
                      onChange={(e) => void handlePriorityChange(e.target.value as TicketPriority)}
                      className="px-2.5 py-1 text-xs bg-surface border border-line rounded-input focus:outline-none focus:ring-1 focus:ring-brand-500 text-ink font-semibold"
                    >
                      <option value="P1">P1 - Critical</option>
                      <option value="P2">P2 - High</option>
                      <option value="P3">P3 - Medium</option>
                      <option value="P4">P4 - Low</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-ink-muted font-medium">Assignee:</span>
                    <select
                      value={ticketDetail.assignee?.id || ''}
                      disabled={ticketDetail.status === 'resolved'}
                      title={ticketDetail.status === 'resolved' ? 'Reopen the ticket to change this.' : undefined}
                      onChange={(e) => void handleAssignTicket(e.target.value || null)}
                      className="px-2.5 py-1 text-xs bg-surface border border-line rounded-input focus:outline-none focus:ring-1 focus:ring-brand-500 text-ink"
                    >
                      <option value="">Unassigned</option>
                      {assignees.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name || a.email}
                        </option>
                      ))}
                    </select>
                    {ticketDetail.status !== 'resolved' && (!ticketDetail.assignee || ticketDetail.assignee.id !== adminMe.user_id) && (
                      <button
                        type="button"
                        onClick={() => void handleAssignTicket(adminMe.user_id)}
                        className="text-brand-600 hover:underline font-semibold cursor-pointer"
                      >
                        Assign to me
                      </button>
                    )}
                  </div>
                </div>

                {/* Escalation Reason Banner (if escalated) */}
                {ticketDetail.escalated && (
                  <div className="p-3 bg-danger-50 border border-danger-200 rounded-input text-xs space-y-1">
                    <div className="flex items-center gap-1.5 text-danger-700 font-bold">
                      <ShieldAlert className="w-4 h-4" />
                      <span>Ticket Escalated to P1</span>
                    </div>
                    <p className="text-ink leading-relaxed">
                      {ticketDetail.escalation_reason || 'Escalated by staff member.'}
                    </p>
                  </div>
                )}
              </div>

              {/* Thread Tabs: Conversation vs Internal notes */}
              <div className="flex items-center gap-4 px-6 border-b border-line bg-surface">
                <button
                  type="button"
                  onClick={() => setThreadTab('conversation')}
                  className={`py-3 text-xs font-semibold border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                    threadTab === 'conversation'
                      ? 'border-brand-600 text-brand-600'
                      : 'border-transparent text-ink-muted hover:text-ink'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Conversation ({ticketDetail.messages.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setThreadTab('notes')}
                  className={`py-3 text-xs font-semibold border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                    threadTab === 'notes'
                      ? 'border-brand-600 text-brand-600'
                      : 'border-transparent text-ink-muted hover:text-ink'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Internal notes ({ticketDetail.notes.length})</span>
                  <span className="text-[10px] bg-warning-50 text-warning-700 px-1.5 py-0.2 rounded-full font-bold ml-1">
                    Staff only
                  </span>
                </button>
              </div>

              {/* Thread Messages Body */}
              <div className="p-6 overflow-y-auto space-y-4 max-h-[480px]">
                {threadTab === 'conversation' ? (
                  ticketDetail.messages.length === 0 ? (
                    <p className="text-xs text-ink-muted text-center py-8">No messages yet.</p>
                  ) : (
                    ticketDetail.messages.map((m) => {
                      const isFounder = m.author_kind === 'founder';
                      const authorName = isFounder
                        ? m.author?.name || m.author?.email || 'Deleted user'
                        : m.author?.name || 'Cofoundaz Support';

                      return (
                        <div
                          key={m.id}
                          className={`flex flex-col ${isFounder ? 'items-start' : 'items-end'}`}
                        >
                          <div className="flex items-center gap-2 mb-1 px-1">
                            <span className="text-xs font-semibold text-ink">{authorName}</span>
                            <span className="text-[11px] text-ink-subtle">{formatAge(m.created_at)}</span>
                          </div>
                          <div
                            className={`max-w-lg p-3.5 rounded-card text-xs leading-relaxed whitespace-pre-wrap ${
                              isFounder
                                ? 'bg-surface-subtle text-ink border border-line shadow-card'
                                : 'bg-brand-50 text-ink border border-brand-200 shadow-card'
                            }`}
                          >
                            {m.body}
                          </div>
                        </div>
                      );
                    })
                  )
                ) : ticketDetail.notes.length === 0 ? (
                  <div className="text-center py-8 text-xs text-ink-muted space-y-1">
                    <Lock className="w-5 h-5 text-ink-subtle mx-auto" />
                    <p>No internal notes added yet.</p>
                  </div>
                ) : (
                  ticketDetail.notes.map((n) => (
                    <div
                      key={n.id}
                      className="p-3.5 bg-warning-50 border border-warning-100 rounded-card space-y-1 text-xs"
                    >
                      <div className="flex items-center justify-between text-ink-muted">
                        <span className="font-semibold text-warning-700">
                          {n.author?.name || n.author?.email || 'Deleted staff'} (Staff Note)
                        </span>
                        <span className="text-[11px] text-ink-subtle">{formatAge(n.created_at)}</span>
                      </div>
                      <p className="text-ink whitespace-pre-wrap leading-relaxed">{n.body}</p>
                    </div>
                  ))
                )}
              </div>

              {/* Reply or Add Note Bottom Area */}
              <div className="p-5 border-t border-line bg-surface-subtle">
                {threadTab === 'conversation' && ticketDetail.status === 'resolved' ? (
                  <p className="text-xs text-ink-muted text-center">
                    This ticket is resolved. Reopen it to reply.
                  </p>
                ) : threadTab === 'conversation' ? (
                  <form onSubmit={handleSendReply} className="space-y-3">
                    {replyError && (
                      <div
                        role="alert"
                        className="p-2.5 bg-danger-50 border border-danger-200 text-danger-700 text-xs rounded-input flex items-center gap-2"
                      >
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{replyError}</span>
                      </div>
                    )}

                    {/* Canned Picker */}
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="admin-reply-box" className="font-semibold text-ink">
                        Reply to Founder
                      </label>
                      <div className="flex items-center gap-2">
                        <span className="text-ink-muted">Insert reply:</span>
                        <select
                          onChange={handleSelectCanned}
                          defaultValue=""
                          className="px-2 py-1 text-xs bg-surface border border-line rounded-input text-ink"
                        >
                          <option value="" disabled>
                            Select canned response...
                          </option>
                          {cannedResponses.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <textarea
                      id="admin-reply-box"
                      rows={3}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      maxLength={5000}
                      disabled={isReplying}
                      placeholder="Type reply to founder..."
                      className="w-full px-3 py-2 text-xs bg-surface border border-line rounded-input focus:outline-none focus:ring-1 focus:ring-brand-500 text-ink placeholder:text-ink-subtle resize-none"
                    />

                    <div className="flex items-center justify-between text-xs">
                      <span className="text-ink-subtle">
                        {ticketDetail.founder?.email ? `Sends an email to ${ticketDetail.founder.email}` : 'Sends an email to the founder'} · {replyText.length} / 5000
                      </span>
                      <button
                        type="submit"
                        disabled={isReplying || replyText.trim().length === 0}
                        className="px-4 py-2 bg-brand-600 text-white rounded-input text-xs font-semibold hover:bg-brand-hover shadow-card disabled:opacity-50 transition-all inline-flex items-center gap-2 cursor-pointer"
                      >
                        {isReplying ? (
                          <>
                            <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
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
                ) : (
                  // Add Internal Note Form
                  <form onSubmit={handleAddNote} className="space-y-3">
                    {noteError && (
                      <div
                        role="alert"
                        className="p-2.5 bg-danger-50 border border-danger-200 text-danger-700 text-xs rounded-input flex items-center gap-2"
                      >
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{noteError}</span>
                      </div>
                    )}

                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="admin-note-box" className="font-semibold text-ink">
                        Add Internal Staff Note
                      </label>
                      <span className="text-warning-700 font-medium">
                        Only staff see this, never emailed
                      </span>
                    </div>

                    <textarea
                      id="admin-note-box"
                      rows={3}
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      maxLength={5000}
                      disabled={isAddingNote}
                      placeholder="Internal notes visible to staff only..."
                      className="w-full px-3 py-2 text-xs bg-surface border border-line rounded-input focus:outline-none focus:ring-1 focus:ring-brand-500 text-ink placeholder:text-ink-subtle resize-none"
                    />

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={isAddingNote || noteText.trim().length === 0}
                        className="px-4 py-2 bg-neutral-900 text-white rounded-input text-xs font-semibold hover:bg-neutral-800 shadow-card disabled:opacity-50 transition-all cursor-pointer"
                      >
                        {isAddingNote ? 'Saving note...' : 'Save internal note'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Escalate Modal */}
      {isEscalateModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          ref={escalateDialogRef}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
        >
          <div
            className="w-full max-w-md bg-surface border border-line rounded-modal shadow-raised overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-line bg-surface-subtle">
              <div className="flex items-center gap-2 text-danger-700">
                <ShieldAlert className="w-5 h-5" />
                <h4 className="text-base font-bold text-ink">Escalate Ticket</h4>
              </div>
              <button
                type="button"
                onClick={() => setIsEscalateModalOpen(false)}
                className="text-ink-muted hover:text-ink p-1 cursor-pointer"
                aria-label="Close escalate modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleEscalate} className="p-6 space-y-4">
              <div className="p-3 bg-danger-50 border border-danger-200 rounded-input text-xs font-medium text-danger-700">
                Escalating sets the ticket to P1 and cannot be undone here.
              </div>

              {escalateError && (
                <div className="p-2.5 bg-danger-50 border border-danger-200 text-danger-700 text-xs rounded-input flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{escalateError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <label htmlFor="escalate-reason-input" className="font-medium text-ink">
                    Reason <span className="text-danger-700">*</span>
                  </label>
                  <span className="tabular-nums text-ink-subtle">
                    {escalateReason.trim().length} / 500 (min 10)
                  </span>
                </div>
                <textarea
                  id="escalate-reason-input"
                  rows={3}
                  value={escalateReason}
                  onChange={(e) => setEscalateReason(e.target.value)}
                  disabled={isEscalating}
                  placeholder="Explain why this ticket is being escalated (10-500 chars)..."
                  className="w-full px-3 py-2 text-sm bg-surface-subtle border border-line rounded-input focus:outline-none focus:ring-1 focus:ring-brand-500 text-ink placeholder:text-ink-subtle resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-line">
                <button
                  type="button"
                  onClick={() => setIsEscalateModalOpen(false)}
                  disabled={isEscalating}
                  className="px-3.5 py-1.5 text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    isEscalating ||
                    escalateReason.trim().length < 10 ||
                    escalateReason.trim().length > 500
                  }
                  className="px-4 py-1.5 bg-danger text-white text-xs font-semibold rounded-input hover:bg-danger-700 shadow-card disabled:opacity-50 cursor-pointer"
                >
                  {isEscalating ? 'Escalating...' : 'Confirm escalate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Resolve Confirmation Modal Without TOTP (#3 — Decision T3) */}
      {isResolveModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          ref={resolveDialogRef}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
        >
          <div
            className="w-full max-w-md bg-surface border border-line rounded-modal shadow-raised overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-line bg-surface-subtle">
              <div className="flex items-center gap-2 text-ink">
                <CheckCircle2 className="w-5 h-5 text-success-700" />
                <h4 className="text-base font-bold text-ink">
                  Resolve Ticket {ticketDetail?.number || ''}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setIsResolveModalOpen(false)}
                className="text-ink-muted hover:text-ink p-1 cursor-pointer"
                aria-label="Close resolve modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmResolve} className="p-6 space-y-4">
              <p className="text-xs text-ink-muted leading-relaxed">
                This sends the founder a closing email.
              </p>

              {resolveError && (
                <div className="p-2.5 bg-danger-50 border border-danger-200 text-danger-700 text-xs rounded-input flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{resolveError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="resolve-message-input" className="text-xs font-medium text-ink-muted">
                  Closing message (optional)
                </label>
                <textarea
                  id="resolve-message-input"
                  rows={3}
                  value={closingMessage}
                  onChange={(e) => setClosingMessage(e.target.value)}
                  disabled={isResolving}
                  placeholder="Optional closing message sent to founder..."
                  className="w-full px-3 py-2 text-sm bg-surface-subtle border border-line rounded-input focus:outline-none focus:ring-1 focus:ring-brand-500 text-ink placeholder:text-ink-subtle resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-line">
                <button
                  type="button"
                  onClick={() => setIsResolveModalOpen(false)}
                  disabled={isResolving}
                  className="px-3.5 py-1.5 text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isResolving}
                  className="px-4 py-1.5 bg-brand-600 text-white text-xs font-semibold rounded-input hover:bg-brand-hover shadow-card disabled:opacity-50 cursor-pointer"
                >
                  {isResolving ? 'Resolving...' : 'Confirm resolution'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reopen Modal */}
      {isReopenModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          ref={reopenDialogRef}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
        >
          <div
            className="w-full max-w-md bg-surface border border-line rounded-modal shadow-raised overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-line bg-surface-subtle">
              <h4 className="text-base font-bold text-ink">Reopen Ticket</h4>
              <button
                type="button"
                onClick={() => setIsReopenModalOpen(false)}
                className="text-ink-muted hover:text-ink p-1 cursor-pointer"
                aria-label="Close reopen modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleReopen} className="p-6 space-y-4">
              {reopenError && (
                <div
                  role="alert"
                  className="p-2.5 bg-danger-50 border border-danger-200 text-danger-700 text-xs rounded-input flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{reopenError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <label htmlFor="reopen-reason-input" className="font-medium text-ink">
                    Reason (optional)
                  </label>
                  <span
                    className={`tabular-nums ${
                      isReopenReasonInvalid ? 'text-danger-700 font-semibold' : 'text-ink-subtle'
                    }`}
                  >
                    {trimmedReopenReason.length} / 500 (10-500 chars if provided)
                  </span>
                </div>
                <textarea
                  id="reopen-reason-input"
                  rows={3}
                  value={reopenReason}
                  onChange={(e) => {
                    setReopenReason(e.target.value);
                    if (reopenError) setReopenError(null);
                  }}
                  disabled={isReopening}
                  placeholder="Optional reason for reopening (10-500 chars if provided)..."
                  className="w-full px-3 py-2 text-sm bg-surface-subtle border border-line rounded-input focus:outline-none focus:ring-1 focus:ring-brand-500 text-ink placeholder:text-ink-subtle resize-none"
                />
                {isReopenReasonInvalid && (
                  <p className="text-xs text-danger-700">
                    Reason must be between 10 and 500 characters when provided.
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-line">
                <button
                  type="button"
                  onClick={() => setIsReopenModalOpen(false)}
                  disabled={isReopening}
                  className="px-3.5 py-1.5 text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isReopening || isReopenReasonInvalid}
                  className="px-4 py-1.5 bg-brand-600 text-white text-xs font-semibold rounded-input hover:bg-brand-hover shadow-card disabled:opacity-50 cursor-pointer"
                >
                  {isReopening ? 'Reopening...' : 'Confirm reopen'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Canned Responses Manager Dialog */}
      <CannedResponsesDialog
        isOpen={isCannedManagerOpen}
        onPotentialRevoke={revoked}
        onClose={() => {
          setIsCannedManagerOpen(false);
          void fetchCanned();
        }}
        onSelect={(selected) => {
          setReplyText((prev) => (prev ? `${prev}\n\n${selected.body}` : selected.body));
        }}
      />
    </div>
  );
}
