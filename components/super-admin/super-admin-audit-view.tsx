'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import {
  getSuperAdminAudit,
  exportSuperAdminAuditCsv,
  isHidden404,
  ApiError,
  SuperAdminAuditItem,
} from '@/lib/api/admin';
import { formatApiErrorMessage } from '@/lib/api/client';
import {
  Download,
  ChevronDown,
  ChevronRight,
  AlertCircle,
  RefreshCw,
  X,
} from 'lucide-react';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Action names as the API writes them. A name ending in a dot filters by prefix (`staff.` matches
// staff.invited, staff.revoked, ...).
const ACTION_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'staff.', label: 'All staff changes (staff.)' },
  { value: 'staff.invited', label: 'staff.invited' },
  { value: 'staff.updated', label: 'staff.updated' },
  { value: 'staff.revoked', label: 'staff.revoked' },
  { value: 'staff.reinstated', label: 'staff.reinstated' },
  { value: 'flag.', label: 'All feature flag changes (flag.)' },
  { value: 'flag.created', label: 'flag.created' },
  { value: 'flag.updated', label: 'flag.updated' },
  { value: 'billing.', label: 'All billing changes (billing.)' },
  { value: 'billing.refund.issued', label: 'billing.refund.issued' },
  { value: 'billing.refund.completed', label: 'billing.refund.completed' },
  { value: 'billing.credit.applied', label: 'billing.credit.applied' },
  { value: 'billing.trial.extended', label: 'billing.trial.extended' },
  { value: 'billing.comp.granted', label: 'billing.comp.granted' },
  { value: 'user.', label: 'All user actions (user.)' },
  { value: 'user.suspended', label: 'user.suspended' },
  { value: 'user.unsuspended', label: 'user.unsuspended' },
  { value: 'approval.', label: 'Approvals (approval.)' },
  { value: 'maintenance.', label: 'Maintenance (maintenance.)' },
  { value: 'platform.global_signout', label: 'platform.global_signout' },
  { value: 'audit.exported', label: 'audit.exported' },
];

interface AppliedFilters {
  actor: string;
  action: string;
  workspace: string;
  from: string; // yyyy-mm-dd
  to: string; // yyyy-mm-dd
}

const EMPTY_FILTERS: AppliedFilters = { actor: '', action: 'all', workspace: '', from: '', to: '' };

/** The API wants ISO datetimes: a day picked in the browser covers that whole local day. */
function toDateFrom(day: string): string | undefined {
  return day ? new Date(`${day}T00:00:00`).toISOString() : undefined;
}
function toDateTo(day: string): string | undefined {
  return day ? new Date(`${day}T23:59:59.999`).toISOString() : undefined;
}

export function SuperAdminAuditView({
  onAccessLost,
}: {
  onAccessLost: () => void;
}): React.JSX.Element {
  const [items, setItems] = useState<SuperAdminAuditItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Filters State
  // Draft values live in the form; only Apply (or Clear) copies them into `applied`, which drives
  // the list and the export.
  const [filterActor, setFilterActor] = useState('');
  const [filterAction, setFilterAction] = useState('all');
  const [filterWorkspace, setFilterWorkspace] = useState('');
  const [filterStartDate, setFilterStartDate] = useState('');
  const [filterEndDate, setFilterEndDate] = useState('');
  const [applied, setApplied] = useState<AppliedFilters>(EMPTY_FILTERS);
  const loadSeq = useRef(0);

  // Row Expand State
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});

  // Export Dialog State
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [exportReason, setExportReason] = useState('');
  const [isExporting, setIsExporting] = useState(false);
  const exportDialogRef = useDialogFocus(isExportModalOpen, isExporting ? undefined : () => setIsExportModalOpen(false));
  const [exportError, setExportError] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const loadAudit = useCallback(
    async (cursor?: string) => {
      const seq = ++loadSeq.current;
      if (cursor) {
        setIsLoadingMore(true);
      } else {
        setIsLoading(true);
      }
      setError(null);

      const run = (c?: string) =>
        getSuperAdminAudit({
          actor_id: applied.actor,
          action: applied.action,
          workspace_id: applied.workspace,
          date_from: toDateFrom(applied.from),
          date_to: toDateTo(applied.to),
          cursor: c,
          limit: 25,
        });

      try {
        let append = Boolean(cursor);
        let res;
        try {
          res = await run(cursor);
        } catch (err) {
          // A stale page link (422) starts the list again from the top.
          if (cursor && err instanceof ApiError && err.status === 422) {
            append = false;
            res = await run();
          } else {
            throw err;
          }
        }
        if (seq !== loadSeq.current) return; // a newer request replaced this one
        setItems((prev) => (append ? [...prev, ...res.items] : res.items));
        setNextCursor(res.next_cursor);
      } catch (err) {
        if (seq !== loadSeq.current) return;
        if (isHidden404(err)) {
          onAccessLost();
          return;
        }
        setError(formatApiErrorMessage(err, 'Failed to load audit logs.'));
      } finally {
        if (seq === loadSeq.current) {
          setIsLoading(false);
          setIsLoadingMore(false);
        }
      }
    },
    [applied, onAccessLost]
  );

  useEffect(() => {
    queueMicrotask(() => {
      void loadAudit();
    });
  }, [loadAudit]);

  const actorInvalid = filterActor.trim() !== '' && !UUID_RE.test(filterActor.trim());
  const workspaceInvalid = filterWorkspace.trim() !== '' && !UUID_RE.test(filterWorkspace.trim());
  const rangeInvalid = Boolean(filterStartDate && filterEndDate && filterStartDate > filterEndDate);
  const filtersInvalid = actorInvalid || workspaceInvalid || rangeInvalid;

  const handleApplyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    if (filtersInvalid) return;
    setApplied({
      actor: filterActor.trim(),
      action: filterAction,
      workspace: filterWorkspace.trim(),
      from: filterStartDate,
      to: filterEndDate,
    });
  };

  const handleResetFilters = () => {
    setFilterActor('');
    setFilterAction('all');
    setFilterWorkspace('');
    setFilterStartDate('');
    setFilterEndDate('');
    setApplied(EMPTY_FILTERS);
  };

  const handleToggleRow = (id: string) => {
    setExpandedRows((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const formatTimestamp = (dateStr?: string | null) => {
    if (!dateStr) return '-';
    try {
      const d = new Date(dateStr);
      return isNaN(d.getTime()) ? dateStr : d.toLocaleString();
    } catch {
      return dateStr;
    }
  };

  // Export CSV Handler
  const trimmedReason = exportReason.trim();
  const isExportReasonValid = trimmedReason.length >= 10 && trimmedReason.length <= 500;

  const handleConfirmExport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isExportReasonValid || isExporting) return;

    setIsExporting(true);
    setExportError(null);

    try {
      const { blob, filename } = await exportSuperAdminAuditCsv({
        reason: trimmedReason,
        actor_id: applied.actor,
        action: applied.action,
        workspace_id: applied.workspace,
        date_from: toDateFrom(applied.from),
        date_to: toDateTo(applied.to),
      });

      // Trigger download
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);

      showToast('audit-log.csv downloaded.');
      setIsExportModalOpen(false);
      setExportReason('');
      // Refetch audit log to show the new audit.exported row (a failed reload only shows the list's error)
      await loadAudit();
    } catch (err) {
      if (isHidden404(err)) {
        onAccessLost();
        return;
      }
      setExportError(formatApiErrorMessage(err, 'Failed to export audit log.'));
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-6 font-body">
      {/* Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-[70] px-4 py-2.5 bg-neutral-900 text-surface text-sm font-medium rounded-input shadow-raised animate-in fade-in"
        >
          {toastMessage}
        </div>
      )}

      {/* Header with Export Button */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-ink">Audit Explorer</h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Immutable log of all staff mutations, permission elevations, and overrides.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setIsExportModalOpen(true);
            setExportReason('');
            setExportError(null);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-surface border border-line rounded-input text-xs font-medium text-ink hover:bg-surface-subtle transition-colors"
        >
          <Download className="w-4 h-4 text-brand-600" />
          Export CSV
        </button>
      </div>

      {/* Filter Controls Card */}
      <form
        onSubmit={handleApplyFilters}
        className="p-4 bg-surface border border-line rounded-card shadow-card space-y-3"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
          {/* Actor Filter */}
          <div>
            <label htmlFor="filter-actor" className="text-xs font-medium text-ink-muted block mb-1">
              Actor account ID
            </label>
            <input
              id="filter-actor"
              type="text"
              value={filterActor}
              onChange={(e) => setFilterActor(e.target.value)}
              placeholder="Account id (uuid)"
              aria-invalid={actorInvalid}
              className="w-full px-3 py-1.5 text-xs bg-surface-subtle border border-line rounded-input text-ink placeholder:text-ink-subtle focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>

          {/* Action Filter */}
          <div>
            <label htmlFor="filter-action" className="text-xs font-medium text-ink-muted block mb-1">
              Action
            </label>
            <select
              id="filter-action"
              value={filterAction}
              onChange={(e) => setFilterAction(e.target.value)}
              className="w-full px-3 py-1.5 text-xs bg-surface-subtle border border-line rounded-input text-ink focus:outline-none focus:ring-1 focus:ring-brand-500"
            >
              <option value="all">All actions</option>
              {ACTION_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          {/* Workspace Filter */}
          <div>
            <label htmlFor="filter-workspace" className="text-xs font-medium text-ink-muted block mb-1">
              Workspace ID
            </label>
            <input
              id="filter-workspace"
              type="text"
              value={filterWorkspace}
              onChange={(e) => setFilterWorkspace(e.target.value)}
              placeholder="Workspace id (uuid)"
              aria-invalid={workspaceInvalid}
              className="w-full px-3 py-1.5 text-xs bg-surface-subtle border border-line rounded-input text-ink placeholder:text-ink-subtle focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>

          {/* Date Range: Start Date */}
          <div>
            <label htmlFor="filter-start-date" className="text-xs font-medium text-ink-muted block mb-1">
              Start Date
            </label>
            <input
              id="filter-start-date"
              type="date"
              value={filterStartDate}
              onChange={(e) => setFilterStartDate(e.target.value)}
              className="w-full px-3 py-1.5 text-xs bg-surface-subtle border border-line rounded-input text-ink focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>

          {/* Date Range: End Date */}
          <div>
            <label htmlFor="filter-end-date" className="text-xs font-medium text-ink-muted block mb-1">
              End Date
            </label>
            <input
              id="filter-end-date"
              type="date"
              value={filterEndDate}
              onChange={(e) => setFilterEndDate(e.target.value)}
              className="w-full px-3 py-1.5 text-xs bg-surface-subtle border border-line rounded-input text-ink focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>
        </div>

        {(actorInvalid || workspaceInvalid || rangeInvalid) && (
          <p role="alert" className="text-xs text-danger-700">
            {rangeInvalid
              ? 'The start date is after the end date.'
              : 'Actor and workspace filters need the full id (a uuid), not a name or email.'}
          </p>
        )}

        {/* Filter Action Buttons */}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
          <button
            type="button"
            onClick={handleResetFilters}
            className="px-3 py-1.5 text-xs font-medium text-ink-muted hover:text-ink rounded-input transition-colors"
          >
            Clear filters
          </button>
          <button
            type="submit"
            disabled={filtersInvalid}
            className="px-3.5 py-1.5 bg-brand-strong text-white text-xs font-medium rounded-input hover:bg-brand-hover transition-colors disabled:opacity-50"
          >
            Apply filters
          </button>
        </div>
      </form>

      {/* Error state */}
      {error && (
        <div
          role="alert"
          className="p-4 bg-danger-50 border border-danger-200 rounded-card flex items-center justify-between text-sm text-danger-700"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => loadAudit()}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-surface border border-line rounded-input text-ink hover:bg-surface-subtle font-medium transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Table Card */}
      <div className="bg-surface border border-line rounded-card shadow-card overflow-hidden">
        {isLoading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-10 bg-neutral-100 rounded-input animate-pulse" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center text-sm text-ink-muted">
            Nothing matches that search.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-subtle border-b border-line text-ink-muted uppercase font-medium tracking-wider">
                <tr>
                  <th scope="col" className="w-8 px-3 py-3" />
                  <th scope="col" className="px-4 py-3">When</th>
                  <th scope="col" className="px-4 py-3">Actor</th>
                  <th scope="col" className="px-4 py-3">Action</th>
                  <th scope="col" className="px-4 py-3">Target</th>
                  <th scope="col" className="px-4 py-3">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map((item) => {
                  const isExpanded = Boolean(expandedRows[item.id]);
                  return (
                    <React.Fragment key={item.id}>
                      <tr
                        onClick={item.details ? () => handleToggleRow(item.id) : undefined}
                        className={`hover:bg-surface-subtle transition-colors ${item.details ? 'cursor-pointer' : ''}`}
                      >
                        <td className="px-3 py-3 text-ink-muted">
                          {item.details ? (
                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              aria-label={`${isExpanded ? 'Hide' : 'Show'} details for ${item.action}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleRow(item.id);
                              }}
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-4 h-4 text-brand-600" />
                              ) : (
                                <ChevronRight className="w-4 h-4 text-ink-muted" />
                              )}
                            </button>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-ink-muted whitespace-nowrap tabular-nums">
                          {formatTimestamp(item.created_at)}
                        </td>
                        <td className="px-4 py-3 font-medium text-ink">
                          {item.actor_email || (item.actor_user_id ? 'Unknown account' : 'System')}
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-block px-2 py-0.5 font-semibold text-[11px] bg-brand-50 text-brand-700 border border-brand-200 rounded-pill">
                            {item.action}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-ink-muted font-body text-[11px] max-w-xs truncate">
                          {item.entity_type
                            ? `${item.entity_type}:${item.entity_id || '-'}`
                            : '-'}
                        </td>
                        <td className="px-4 py-3 text-ink-muted max-w-xs truncate">
                          {item.reason || '-'}
                        </td>
                      </tr>

                      {/* Expanded Row with Readable JSON */}
                      {isExpanded && item.details && (
                        <tr className="bg-surface-subtle/60">
                          <td colSpan={6} className="px-6 py-4 max-w-0">
                            <div className="space-y-1.5">
                              <span className="text-xs font-semibold text-ink">
                                Details Payload:
                              </span>
                              <pre className="p-3 bg-surface border border-line rounded-input text-[11px] font-body text-ink overflow-x-auto whitespace-pre-wrap break-all leading-relaxed">
                                {JSON.stringify(item.details, null, 2)}
                              </pre>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Load More Button */}
        {nextCursor && !isLoading && (
          <div className="p-4 border-t border-line text-center bg-surface-subtle">
            <button
              type="button"
              disabled={isLoadingMore}
              onClick={() => loadAudit(nextCursor)}
              className="px-4 py-2 bg-surface border border-line rounded-input text-xs font-medium text-ink hover:bg-surface-subtle transition-colors disabled:opacity-50"
            >
              {isLoadingMore ? 'Loading more...' : 'Load more'}
            </button>
          </div>
        )}
      </div>

      {/* Export Dialog (Reason required, 10-500 chars, no TOTP code needed) */}
      {isExportModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150"
          role="dialog"
          aria-modal="true"
          aria-labelledby="audit-export-dialog-title"
          ref={exportDialogRef}
        >
          <div className="relative w-full max-w-md max-h-[90vh] overflow-y-auto bg-surface border border-line rounded-modal shadow-raised">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-line bg-surface-subtle">
              <h2 id="audit-export-dialog-title" className="text-base font-semibold text-ink">
                Export Audit Log
              </h2>
              <button
                type="button"
                onClick={() => setIsExportModalOpen(false)}
                disabled={isExporting}
                aria-label="Close dialog"
                className="text-ink-muted hover:text-ink p-1 rounded-[6px]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleConfirmExport} className="p-6 space-y-4">
              <div className="p-3 bg-brand-50 border border-brand-200 rounded-input text-xs text-brand-800 font-medium">
                Max 5,000 rows, newest first, using the filters you applied above. The export writes its own permanent audit row.
              </div>

              {exportError && (
                <div
                  role="alert"
                  className="p-3 bg-danger-50 border border-danger-200 text-danger-700 text-xs rounded-input"
                >
                  {exportError}
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-medium text-ink-muted">
                  <label htmlFor="audit-export-reason" className="text-ink">
                    Reason for export <span className="text-danger-700">*</span>
                  </label>
                  <span
                    className={`tabular-nums ${
                      trimmedReason.length > 500
                        ? 'text-danger-700 font-bold'
                        : trimmedReason.length < 10
                        ? 'text-ink-subtle'
                        : 'text-success-700'
                    }`}
                  >
                    {trimmedReason.length} / 500 chars (min 10)
                  </span>
                </div>
                <textarea
                  id="audit-export-reason"
                  rows={3}
                  value={exportReason}
                  onChange={(e) => setExportReason(e.target.value)}
                  placeholder="Explain why this audit log export is being performed..."
                  disabled={isExporting}
                  className="w-full px-3 py-2 text-xs bg-surface-subtle border border-line rounded-input text-ink placeholder:text-ink-subtle focus:outline-none focus:ring-1 focus:ring-brand-500 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
                <button
                  type="button"
                  onClick={() => setIsExportModalOpen(false)}
                  disabled={isExporting}
                  className="px-3.5 py-2 text-xs font-medium text-ink-muted hover:text-ink rounded-input transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!isExportReasonValid || isExporting}
                  className="px-4 py-2 bg-brand-strong text-white text-xs font-medium rounded-input hover:bg-brand-600 transition-colors disabled:opacity-50"
                >
                  {isExporting ? 'Exporting...' : 'Download audit-log.csv'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
