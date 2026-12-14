'use client';

import React, { useState, useEffect } from 'react';
import {
  getAdminKpis,
  getSuperAdminAuditRecent,
  isHidden404,
  DashboardKpisResponse,
  SuperAdminAuditItem,
} from '@/lib/api/admin';
import { formatApiErrorMessage } from '@/lib/api/client';
import { Building2, History, AlertCircle, RefreshCw } from 'lucide-react';

export function SuperAdminOverviewView({
  onAccessLost,
}: {
  onAccessLost: () => void;
}): React.JSX.Element {
  const [kpis, setKpis] = useState<DashboardKpisResponse | null>(null);
  const [recentActions, setRecentActions] = useState<SuperAdminAuditItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [kpisData, auditData] = await Promise.all([
        getAdminKpis(),
        getSuperAdminAuditRecent(),
      ]);
      setKpis(kpisData);
      setRecentActions(auditData);
    } catch (err) {
      if (isHidden404(err)) {
        onAccessLost();
        return;
      }
      setError(formatApiErrorMessage(err, 'Failed to load overview data.'));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, []);

  const formatTimestamp = (dateStr?: string | null) => {
    if (!dateStr) return '-';
    try {
      const d = new Date(dateStr);
      return isNaN(d.getTime()) ? dateStr : d.toLocaleString();
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="space-y-6 font-body">
      {/* Error state with retry */}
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
            onClick={loadData}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-surface border border-line rounded-input text-ink hover:bg-surface-subtle font-medium transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* KPI Tiles */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* Total Workspaces Tile */}
        <div className="p-5 bg-surface border border-line rounded-card shadow-card">
          <div className="flex items-center justify-between text-ink-muted mb-3">
            <span className="text-sm font-medium text-ink">Total Workspaces</span>
            <Building2 className="w-5 h-5 text-brand-600" />
          </div>
          {isLoading ? (
            <div className="h-8 w-24 bg-neutral-100 rounded-input animate-pulse" />
          ) : (
            <div>
              <div className="text-2xl font-bold font-display text-ink tabular-nums">
                {kpis?.total_workspaces?.value != null
                  ? kpis.total_workspaces.value.toLocaleString()
                  : '-'}
              </div>
              <div className="text-xs text-ink-muted mt-1 font-medium">
                {kpis?.total_workspaces?.new_in_window != null
                  ? `+${kpis.total_workspaces.new_in_window} in 30 days`
                  : 'Active workspaces across platform'}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Recent Privileged Actions */}
      <div className="bg-surface border border-line rounded-card shadow-card overflow-hidden">
        <div className="px-5 py-4 border-b border-line flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-brand-600" />
            <h3 className="text-sm font-semibold text-ink">Recent Privileged Actions</h3>
          </div>
          <span className="text-xs text-ink-muted font-medium">Last 5 actions</span>
        </div>

        {isLoading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-10 bg-neutral-100 rounded-input animate-pulse" />
            ))}
          </div>
        ) : recentActions.length === 0 ? (
          <div className="p-8 text-center text-sm text-ink-muted">
            No recent privileged actions logged yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-subtle border-b border-line text-xs font-medium text-ink-muted uppercase tracking-wider">
                <tr>
                  <th scope="col" className="px-5 py-3">Action</th>
                  <th scope="col" className="px-5 py-3">Actor</th>
                  <th scope="col" className="px-5 py-3">Reason</th>
                  <th scope="col" className="px-5 py-3">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {recentActions.map((item) => (
                  <tr key={item.id} className="hover:bg-surface-subtle transition-colors">
                    <td className="px-5 py-3.5 font-medium text-ink">
                      <span className="inline-block px-2 py-0.5 text-xs font-semibold bg-brand-50 text-brand-700 border border-brand-200 rounded-pill">
                        {item.action}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-ink-muted">
                      {item.actor_email || (item.actor_user_id ? 'Unknown account' : 'System')}
                    </td>
                    <td className="px-5 py-3.5 text-ink-muted max-w-xs truncate">
                      {item.reason || '-'}
                    </td>
                    <td className="px-5 py-3.5 text-ink-muted whitespace-nowrap text-xs tabular-nums">
                      {formatTimestamp(item.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
