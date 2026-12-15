'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, RefreshCw } from 'lucide-react';
import {
  getDangerZone,
  listApprovals,
  requestApproval,
  approveRequest,
  rejectRequest,
  cancelRequest,
  disableMaintenance,
  personLabel,
  type ApprovalAction,
  type ApprovalRequest,
  type ApprovalStatus,
  type DangerZoneOverview,
  type StepUp,
} from '@/lib/api/admin-danger';
import { ApiError, formatApiErrorMessage } from '@/lib/api/client';
import { isHidden404, type AdminMeResponse } from '@/lib/api/admin';
import { clearSession } from '@/lib/auth/session';
import { StaffActionDialog } from '@/components/admin/staff-action-dialog';

export const SIGNOUT_NOTICE = 'Everyone has been signed out, including you. Sign in again to continue.';
export const MAINTENANCE_CONFIRM = "Every founder's saves are blocked until someone switches maintenance off. Reading still works.";
export const SIGNOUT_CONFIRM =
  "Everyone is signed out, every founder and every staff member, including you once it's approved.";
const MESSAGE_PLACEHOLDER = 'Cofoundaz is being upgraded. Your work is safe.';
const NEED_APPROVER = 'Another active Super Admin is needed to approve this.';

type Filter = ApprovalStatus | 'all';
const FILTERS: Array<{ key: Filter; label: string }> = [
  { key: 'pending', label: 'Pending' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'expired', label: 'Expired' },
  { key: 'cancelled', label: 'Cancelled' },
  { key: 'all', label: 'All' },
];

const ACTION_LABEL: Record<ApprovalAction, string> = {
  maintenance_enable: 'Turn on maintenance mode',
  global_signout: 'Sign everyone out',
};

type Dialog =
  | { kind: 'request'; action: ApprovalAction }
  | { kind: 'decide'; verb: 'approve' | 'reject' | 'cancel'; req: ApprovalRequest }
  | { kind: 'disable' };

function fmt(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? iso : d.toLocaleString();
}

export function SuperAdminDangerView({
  currentStaff,
  onAccessLost,
}: {
  currentStaff: AdminMeResponse | null;
  onAccessLost: () => void;
}): React.JSX.Element {
  const [overview, setOverview] = useState<DangerZoneOverview | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [requests, setRequests] = useState<ApprovalRequest[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('pending');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Request-dialog fields
  const [approverId, setApproverId] = useState('');
  const [message, setMessage] = useState('');

  const filterRef = useRef<Filter>(filter);
  useEffect(() => {
    filterRef.current = filter;
  }, [filter]);
  const listSeq = useRef(0);
  const overviewSeq = useRef(0);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const me = currentStaff?.user_id ?? null;

  const showToast = (msg: string) => {
    setToastMessage(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMessage(null), 5000);
  };
  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    []
  );

  const handleLoadError = useCallback(
    (err: unknown, set: (m: string) => void, fallback: string) => {
      if (isHidden404(err)) {
        onAccessLost();
        return;
      }
      set(formatApiErrorMessage(err, fallback));
    },
    [onAccessLost]
  );

  const loadOverview = useCallback(async () => {
    const seq = ++overviewSeq.current;
    setOverviewError(null);
    try {
      const data = await getDangerZone();
      if (seq === overviewSeq.current) setOverview(data);
    } catch (err) {
      if (seq !== overviewSeq.current) return;
      handleLoadError(err, setOverviewError, 'Failed to load the danger zone.');
    }
  }, [handleLoadError]);

  const loadList = useCallback(
    async (f: Filter) => {
      const seq = ++listSeq.current;
      setListError(null);
      try {
        const page = await listApprovals({ status: f === 'all' ? undefined : f });
        if (seq !== listSeq.current) return;
        setRequests(page.requests);
        setNextCursor(page.next_cursor);
      } catch (err) {
        if (seq !== listSeq.current) return;
        handleLoadError(err, setListError, 'Failed to load requests.');
      }
    },
    [handleLoadError]
  );

  const refetchAll = useCallback(async () => {
    await Promise.all([loadOverview(), loadList(filterRef.current)]);
  }, [loadOverview, loadList]);

  useEffect(() => {
    queueMicrotask(() => {
      void Promise.all([loadOverview(), loadList('pending')]).finally(() => setLoading(false));
    });
  }, [loadOverview, loadList]);

  const pickFilter = (f: Filter) => {
    setFilter(f);
    setRequests([]);
    setNextCursor(null);
    void loadList(f);
  };

  const loadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    const seq = listSeq.current;
    try {
      const page = await listApprovals({ status: filter === 'all' ? undefined : filter, cursor: nextCursor });
      if (seq !== listSeq.current) return;
      setRequests((prev) => [...prev, ...page.requests]);
      setNextCursor(page.next_cursor);
    } catch (err) {
      if (seq !== listSeq.current) return;
      handleLoadError(err, setListError, 'Failed to load more requests.');
    } finally {
      setLoadingMore(false);
    }
  };

  // Runs a step-up action. A hidden 404 means access was lost: leave quietly. Every 409 means "already
  // settled", so the list and overview are refetched after the dialog shows the API's message.
  const run = async (fn: () => Promise<void>): Promise<boolean> => {
    try {
      await fn();
      return true;
    } catch (err) {
      if (isHidden404(err)) {
        onAccessLost();
        return false;
      }
      if (err instanceof ApiError && err.status === 409) void refetchAll();
      throw err;
    }
  };

  const eligible = overview?.eligible_approvers ?? [];
  const noApprover = !!overview && eligible.length === 0;
  const maintenanceOn = overview?.maintenance.enabled === true;

  const openRequest = (action: ApprovalAction) => {
    setApproverId('');
    setMessage('');
    setDialog({ kind: 'request', action });
  };

  const confirmRequest = async (action: ApprovalAction, step: StepUp) => {
    const ok = await run(async () => {
      await requestApproval({
        action,
        ...step,
        message: action === 'maintenance_enable' ? message : undefined,
        approver_user_id: approverId || undefined,
      });
    });
    if (!ok) return;
    showToast('Request sent. It runs when another Super Admin approves it, and expires in 60 minutes.');
    await refetchAll();
  };

  const confirmDecision = async (verb: 'approve' | 'reject' | 'cancel', req: ApprovalRequest, step: StepUp) => {
    const fn = verb === 'approve' ? approveRequest : verb === 'reject' ? rejectRequest : cancelRequest;
    const ok = await run(async () => {
      await fn(req.id, step);
    });
    if (!ok) return;
    if (verb === 'approve' && req.action === 'global_signout') {
      // Our own session was just revoked server-side: do not call the API again, go to sign-in.
      clearSession({ broadcast: true });
      try {
        localStorage.removeItem('cf_workspace_id');
      } catch {
        /* ignore storage errors */
      }
      showToast(SIGNOUT_NOTICE);
      window.location.assign('/login?session=signedout');
      return;
    }
    showToast(
      verb === 'approve'
        ? req.action === 'maintenance_enable'
          ? 'Approved. Maintenance mode is on.'
          : 'Approved.'
        : verb === 'reject'
        ? 'Request rejected.'
        : 'Request cancelled.'
    );
    await refetchAll();
  };

  const confirmDisable = async (step: StepUp) => {
    const ok = await run(async () => {
      await disableMaintenance(step);
    });
    if (!ok) return;
    showToast('Maintenance is off.');
    await refetchAll();
  };

  const statusBadge = (s: ApprovalStatus) => {
    const cls =
      s === 'pending'
        ? 'bg-accent-100 text-accent-800 border-accent-200'
        : s === 'approved'
        ? 'bg-brand-50 text-brand-700 border-brand-200'
        : s === 'rejected'
        ? 'bg-danger-50 text-danger-700 border-danger-200'
        : 'bg-neutral-100 text-neutral-700 border-neutral-300';
    return (
      <span className={`px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider border rounded-pill ${cls}`}>
        {s}
      </span>
    );
  };

  // Dialog configuration
  let dialogNode: React.ReactNode = null;
  if (dialog?.kind === 'request') {
    const action = dialog.action;
    const isMaint = action === 'maintenance_enable';
    dialogNode = (
      <StaffActionDialog
        isOpen
        title={ACTION_LABEL[action]}
        confirmCopy={isMaint ? MAINTENANCE_CONFIRM : SIGNOUT_CONFIRM}
        actionButtonLabel="Send request"
        isSubmitDisabled={noApprover || (isMaint && message.length > 280)}
        onClose={() => setDialog(null)}
        onConfirm={(step) => confirmRequest(action, step)}
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="danger-approver" className="text-xs font-medium text-ink">
              Approver
            </label>
            <select
              id="danger-approver"
              value={approverId}
              onChange={(e) => setApproverId(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-surface-subtle border border-line rounded-input text-ink focus:outline-none focus:ring-1 focus:ring-brand-strong"
            >
              <option value="">Any other Super Admin</option>
              {eligible.map((p) => (
                <option key={p.user_id} value={p.user_id}>
                  {personLabel(p)}
                </option>
              ))}
            </select>
            <p className="text-xs text-ink-muted">The request expires in {overview?.approval_ttl_minutes ?? 60} minutes if nobody answers.</p>
          </div>
          {isMaint && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-medium">
                <label htmlFor="danger-message" className="text-ink">
                  Message founders will see (optional)
                </label>
                <span className={`tabular-nums ${message.length > 280 ? 'text-danger-700 font-bold' : 'text-ink-subtle'}`}>
                  {message.length} / 280
                </span>
              </div>
              <textarea
                id="danger-message"
                rows={2}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={MESSAGE_PLACEHOLDER}
                className="w-full px-3.5 py-2 text-sm bg-surface-subtle border border-line rounded-input focus:outline-none focus:ring-1 focus:ring-brand-strong text-ink placeholder:text-ink-subtle resize-none"
              />
            </div>
          )}
        </div>
      </StaffActionDialog>
    );
  } else if (dialog?.kind === 'decide') {
    const { verb, req } = dialog;
    const label = verb === 'approve' ? 'Approve' : verb === 'reject' ? 'Reject' : 'Withdraw request';
    const copy =
      verb === 'approve'
        ? req.action === 'global_signout'
          ? SIGNOUT_CONFIRM
          : MAINTENANCE_CONFIRM
        : verb === 'reject'
        ? 'Nothing will change. The requester is told it was rejected.'
        : 'The request is withdrawn and nothing will change.';
    dialogNode = (
      <StaffActionDialog
        isOpen
        title={`${label}: ${ACTION_LABEL[req.action]}`}
        confirmCopy={copy}
        actionButtonLabel={label}
        actionButtonVariant={verb === 'approve' ? 'danger' : 'primary'}
        onClose={() => setDialog(null)}
        onConfirm={(step) => confirmDecision(verb, req, step)}
      />
    );
  } else if (dialog?.kind === 'disable') {
    dialogNode = (
      <StaffActionDialog
        isOpen
        title="Turn maintenance off"
        confirmCopy="Founders can save again straight away. This needs no second approver."
        actionButtonLabel="Turn maintenance off"
        actionButtonVariant="primary"
        onClose={() => setDialog(null)}
        onConfirm={confirmDisable}
      />
    );
  }

  return (
    <div className="space-y-6 font-body max-w-4xl">
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-6 right-6 left-6 md:left-auto z-[70] px-4 py-2.5 bg-neutral-900 text-surface text-sm font-medium rounded-input shadow-raised animate-in fade-in"
        >
          {toastMessage}
        </div>
      )}

      <div>
        <h1 className="text-xl font-bold font-display text-danger-700">Danger zone</h1>
        <p className="text-sm text-ink-muted mt-1">
          These actions affect every workspace on the platform. Each one needs a second Super Admin to approve.
        </p>
      </div>

      {overviewError && (
        <div role="alert" className="p-4 bg-danger-50 border border-danger-200 rounded-card flex flex-wrap items-center justify-between gap-2 text-sm text-danger-700">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            {overviewError}
          </span>
          <button type="button" onClick={() => void loadOverview()} className="flex items-center gap-1.5 px-3 py-1.5 bg-surface border border-line rounded-input text-ink hover:bg-surface-subtle font-medium">
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Status */}
      <section aria-label="Status" className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="p-4 bg-surface border border-line rounded-card">
          <div className="text-xs font-medium text-ink-muted">Maintenance</div>
          <div className="mt-1 text-base font-bold text-ink" data-testid="maintenance-state">
            {overview ? (maintenanceOn ? 'On' : 'Off') : '...'}
          </div>
          {maintenanceOn && (
            <div className="mt-1 text-xs text-ink-muted break-words">
              {overview?.maintenance.message}
              {overview?.maintenance.since && <div>Since {fmt(overview.maintenance.since)}</div>}
            </div>
          )}
        </div>
        <div className="p-4 bg-surface border border-line rounded-card">
          <div className="text-xs font-medium text-ink-muted">Last global sign-out</div>
          <div className="mt-1 text-base font-bold text-ink">
            {overview ? (overview.last_global_signout_at ? fmt(overview.last_global_signout_at) : 'Never') : '...'}
          </div>
        </div>
        <div className="p-4 bg-surface border border-line rounded-card">
          <div className="text-xs font-medium text-ink-muted">Requests waiting</div>
          <div className="mt-1 text-base font-bold text-ink tabular-nums">{overview ? overview.pending_count : '...'}</div>
        </div>
      </section>

      {/* Actions */}
      <section aria-label="Actions" className="space-y-3">
        {noApprover && (
          <div role="note" className="flex items-start gap-2 p-3 bg-accent-100 border border-accent-200 rounded-input text-sm text-ink">
            <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
            {NEED_APPROVER}
          </div>
        )}
        <div className="p-4 bg-surface border border-danger-200 rounded-card flex flex-col md:flex-row md:items-center gap-3">
          <div className="flex-1 min-w-0">
            <div className="text-sm font-bold text-ink">Maintenance mode</div>
            <div className="text-sm text-ink-muted mt-0.5">Founders can read but not save. They see your message.</div>
          </div>
          {maintenanceOn ? (
            <button
              type="button"
              onClick={() => setDialog({ kind: 'disable' })}
              className="px-4 py-2 text-sm font-medium rounded-input bg-brand-600 text-white hover:bg-brand-hover"
            >
              Turn maintenance off
            </button>
          ) : (
            <button
              type="button"
              disabled={!overview || noApprover}
              onClick={() => openRequest('maintenance_enable')}
              className="px-4 py-2 text-sm font-medium rounded-input border border-danger text-danger-700 bg-surface hover:bg-danger-50 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Turn on maintenance mode
            </button>
          )}
        </div>
        <div className="p-4 bg-surface border border-danger-200 rounded-card flex flex-col md:flex-row md:items-center gap-3">
          <div className="flex-1 min-w-0">
            <div className="text-sm font-bold text-ink">Global sign-out</div>
            <div className="text-sm text-ink-muted mt-0.5">Ends every session on the platform, staff included.</div>
          </div>
          <button
            type="button"
            disabled={!overview || noApprover}
            onClick={() => openRequest('global_signout')}
            className="px-4 py-2 text-sm font-medium rounded-input border border-danger text-danger-700 bg-surface hover:bg-danger-50 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Sign everyone out
          </button>
        </div>
      </section>

      {/* Requests */}
      <section aria-label="Requests" className="space-y-3">
        <h2 className="text-base font-bold text-ink">Requests</h2>
        <div role="group" aria-label="Filter requests" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={filter === f.key}
              onClick={() => pickFilter(f.key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-pill border ${
                filter === f.key ? 'bg-brand-strong text-white border-brand-strong' : 'bg-surface text-ink-muted border-line hover:text-ink'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {listError && (
          <div role="alert" className="p-3 bg-danger-50 border border-danger-200 rounded-input text-sm text-danger-700 flex flex-wrap items-center justify-between gap-2">
            <span>{listError}</span>
            <button type="button" onClick={() => void loadList(filter)} className="px-3 py-1 bg-surface border border-line rounded-input text-ink font-medium">
              Retry
            </button>
          </div>
        )}

        {!loading && !listError && requests.length === 0 && (
          <p className="text-sm text-ink-muted p-4 bg-surface border border-line rounded-card">No requests here.</p>
        )}

        <ul className="space-y-3">
          {requests.map((r) => {
            const mine = !!me && r.requested_by.user_id === me;
            const pending = r.status === 'pending';
            const designatedToOther = !!r.designated_approver && r.designated_approver.user_id !== me;
            const canDecide = pending && !mine && !designatedToOther;
            return (
              <li key={r.id} data-testid="approval-row" className="p-4 bg-surface border border-line rounded-card space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-bold text-ink">{ACTION_LABEL[r.action]}</span>
                  {statusBadge(r.status)}
                </div>
                <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1 text-xs text-ink-muted">
                  <div className="break-words">
                    <dt className="inline font-medium text-ink">Requested by </dt>
                    <dd className="inline">{personLabel(r.requested_by)}{mine ? ' (you)' : ''}</dd>
                  </div>
                  <div className="break-words">
                    <dt className="inline font-medium text-ink">Approver </dt>
                    <dd className="inline">{r.designated_approver ? personLabel(r.designated_approver) : 'Any'}</dd>
                  </div>
                  <div className="md:col-span-2 break-words">
                    <dt className="inline font-medium text-ink">Reason </dt>
                    <dd className="inline">{r.reason}</dd>
                  </div>
                  {r.message && (
                    <div className="md:col-span-2 break-words">
                      <dt className="inline font-medium text-ink">Message </dt>
                      <dd className="inline">{r.message}</dd>
                    </div>
                  )}
                  {pending ? (
                    <div className="md:col-span-2">Expires {fmt(r.expires_at)}</div>
                  ) : r.status === 'expired' ? (
                    <div className="md:col-span-2">Expired {fmt(r.expires_at)}</div>
                  ) : (
                    <div className="md:col-span-2 break-words">
                      {r.status === 'cancelled' ? 'Cancelled' : r.status === 'rejected' ? 'Rejected' : 'Approved'}
                      {r.decided_by ? ` by ${personLabel(r.decided_by)}` : ''}
                      {r.decided_at ? ` on ${fmt(r.decided_at)}` : ''}
                      {r.decision_reason ? `. Reason: ${r.decision_reason}` : ''}
                    </div>
                  )}
                </dl>
                {pending && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {canDecide && (
                      <>
                        <button type="button" onClick={() => setDialog({ kind: 'decide', verb: 'approve', req: r })} className="px-3 py-1.5 text-xs font-medium rounded-input bg-danger text-white hover:bg-danger-700">
                          Approve
                        </button>
                        <button type="button" onClick={() => setDialog({ kind: 'decide', verb: 'reject', req: r })} className="px-3 py-1.5 text-xs font-medium rounded-input border border-line text-ink hover:bg-surface-subtle">
                          Reject
                        </button>
                      </>
                    )}
                    {mine && (
                      <button type="button" onClick={() => setDialog({ kind: 'decide', verb: 'cancel', req: r })} className="px-3 py-1.5 text-xs font-medium rounded-input border border-line text-ink hover:bg-surface-subtle">
                        Cancel request
                      </button>
                    )}
                    {!mine && designatedToOther && (
                      <span className="text-xs text-ink-muted">Waiting for {personLabel(r.designated_approver)}.</span>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        {nextCursor && (
          <button type="button" onClick={() => void loadMore()} disabled={loadingMore} className="px-4 py-2 text-sm font-medium rounded-input border border-line bg-surface text-ink hover:bg-surface-subtle disabled:opacity-60">
            {loadingMore ? 'Loading...' : 'Load more'}
          </button>
        )}
      </section>

      {dialogNode}
    </div>
  );
}
