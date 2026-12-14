'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  getSuperAdminFlags,
  getFlagImpact,
  createSuperAdminFlag,
  updateSuperAdminFlag,
  getAdminWorkspaces,
  getAdminWorkspace,
  isHidden404,
  FeatureFlagItem,
  FlagImpactResponse,
  AdminWorkspaceRow,
} from '@/lib/api/admin';
import { formatApiErrorMessage } from '@/lib/api/client';
import { StaffActionDialog } from '@/components/admin/staff-action-dialog';
import { Plus, Edit2, AlertCircle, RefreshCw, X, Search, Check } from 'lucide-react';

export function SuperAdminFlagsView({
  onAccessLost,
}: {
  onAccessLost: () => void;
}): React.JSX.Element {
  const [flags, setFlags] = useState<FeatureFlagItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Toggle or Rollout Impact Confirm State
  const [impactTarget, setImpactTarget] = useState<{
    flag: FeatureFlagItem;
    proposedEnabled: boolean;
    proposedRollout: number;
    impact: FlagImpactResponse;
  } | null>(null);
  const [isLoadingImpact, setIsLoadingImpact] = useState(false);

  // New Flag Modal State
  const [isNewFlagOpen, setIsNewFlagOpen] = useState(false);
  const [newKey, setNewKey] = useState('');
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newStage, setNewStage] = useState<'beta' | 'ga' | 'internal'>('beta');

  // Edit Flag Modal State
  const [editingFlag, setEditingFlag] = useState<FeatureFlagItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editStage, setEditStage] = useState<'beta' | 'ga' | 'internal'>('beta');
  const [editAllowList, setEditAllowList] = useState<Array<{ id: string; name: string }>>([]);
  const [workspaceSearch, setWorkspaceSearch] = useState('');
  const [workspaceSearchResults, setWorkspaceSearchResults] = useState<AdminWorkspaceRow[]>([]);
  const [isSearchingWorkspaces, setIsSearchingWorkspaces] = useState(false);

  const editingKeyRef = useRef<string | null>(null);

  const loadFlags = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await getSuperAdminFlags();
      setFlags(data);
    } catch (err) {
      if (isHidden404(err)) {
        onAccessLost();
        return;
      }
      setError(formatApiErrorMessage(err, 'Failed to load feature flags.'));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    queueMicrotask(() => {
      void loadFlags();
    });
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Trigger Impact Check before Toggle or Rollout change
  const handleInitiateRolloutChange = async (
    flag: FeatureFlagItem,
    proposedEnabled: boolean,
    proposedRollout: number
  ) => {
    if (flag.enabled === proposedEnabled && flag.rollout_pct === proposedRollout) return;
    setIsLoadingImpact(true);
    try {
      const impact = await getFlagImpact(flag.key, proposedEnabled, proposedRollout);
      setImpactTarget({
        flag,
        proposedEnabled,
        proposedRollout,
        impact,
      });
    } catch (err) {
      if (isHidden404(err)) {
        onAccessLost();
        return;
      }
      showToast(formatApiErrorMessage(err, 'Could not calculate rollout impact.'));
    } finally {
      setIsLoadingImpact(false);
    }
  };

  // A hidden 404 from a save means access was lost: leave the console instead of showing "Not Found".
  const guarded = async (run: () => Promise<void>): Promise<boolean> => {
    try {
      await run();
      return true;
    } catch (err) {
      if (isHidden404(err)) {
        onAccessLost();
        return false;
      }
      throw err;
    }
  };

  const handleConfirmRolloutChange = async ({
    reason,
    totp_code,
  }: {
    reason: string;
    totp_code: string;
  }) => {
    if (!impactTarget) return;
    const { flag, proposedEnabled, proposedRollout } = impactTarget;

    const payload: {
      enabled?: boolean;
      rollout_pct?: number;
      reason: string;
      totp_code: string;
    } = { reason, totp_code };

    if (flag.enabled !== proposedEnabled) {
      payload.enabled = proposedEnabled;
    }
    if (flag.rollout_pct !== proposedRollout) {
      payload.rollout_pct = proposedRollout;
    }

    if (!(await guarded(() => updateSuperAdminFlag(flag.key, payload)))) return;
    showToast(`Flag ${flag.key} updated.`);
    setImpactTarget(null);
    // The save is done: a failed reload only shows the list's own error and never re-asks for a code.
    await loadFlags();
  };

  // Open Edit Dialog
  const handleOpenEdit = (flag: FeatureFlagItem) => {
    setEditingFlag(flag);
    editingKeyRef.current = flag.key;
    setEditName(flag.name);
    setEditDescription(flag.description || '');
    setEditStage((flag.stage as 'beta' | 'ga' | 'internal') || 'beta');
    // The API stores ids only: show names, looking each one up (an id that no longer resolves says so).
    const ids = flag.workspace_allowlist ?? [];
    setEditAllowList(ids.map((id) => ({ id, name: 'Loading...' })));
    const openedKey = flag.key;
    void Promise.allSettled(ids.map((id) => getAdminWorkspace(id))).then((results) => {
      if (editingKeyRef.current !== openedKey) return;
      setEditAllowList((prev) =>
        prev.map((item) => {
          const idx = ids.indexOf(item.id);
          const r = results[idx];
          return r && r.status === 'fulfilled'
            ? { id: item.id, name: r.value.name }
            : { id: item.id, name: 'Unknown workspace' };
        })
      );
    });
    setWorkspaceSearch('');
    setWorkspaceSearchResults([]);
  };

  // Search Workspaces for Allow-list
  useEffect(() => {
    if (!editingFlag) return;
    if (!workspaceSearch.trim()) {
      queueMicrotask(() => {
        setWorkspaceSearchResults([]);
      });
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setIsSearchingWorkspaces(true);
      try {
        const res = await getAdminWorkspaces({ query: workspaceSearch.trim(), limit: 5 });
        if (!cancelled) setWorkspaceSearchResults(res.workspaces);
      } catch {
        if (!cancelled) setWorkspaceSearchResults([]);
      } finally {
        if (!cancelled) setIsSearchingWorkspaces(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [workspaceSearch, editingFlag]);

  const handleToggleAllowWorkspace = (ws: AdminWorkspaceRow) => {
    setEditAllowList((prev) => {
      const exists = prev.some((item) => item.id === ws.id);
      if (exists) {
        return prev.filter((item) => item.id !== ws.id);
      } else if (prev.length >= 200) {
        return prev;
      } else {
        return [...prev, { id: ws.id, name: ws.name }];
      }
    });
  };

  const handleConfirmEditFlag = async ({
    reason,
    totp_code,
  }: {
    reason: string;
    totp_code: string;
  }) => {
    if (!editingFlag) return;

    const changedPayload: {
      name?: string;
      description?: string;
      stage?: string;
      workspace_allowlist?: string[];
      reason: string;
      totp_code: string;
    } = { reason, totp_code };

    if (editName.trim() !== editingFlag.name) changedPayload.name = editName.trim();
    if (editDescription !== editingFlag.description) changedPayload.description = editDescription;
    if (editStage !== editingFlag.stage) changedPayload.stage = editStage;

    const newIds = editAllowList.map((w) => w.id);
    const oldIds = editingFlag.workspace_allowlist ?? [];
    const isIdsDifferent =
      newIds.length !== oldIds.length || newIds.some((id) => !oldIds.includes(id));
    if (isIdsDifferent) {
      changedPayload.workspace_allowlist = newIds;
    }

    if (!(await guarded(() => updateSuperAdminFlag(editingFlag.key, changedPayload)))) return;
    showToast(`Flag ${editingFlag.key} updated.`);
    setEditingFlag(null);
    await loadFlags();
  };

  const editNewIds = editAllowList.map((w) => w.id);
  const editOldIds = editingFlag?.workspace_allowlist ?? [];
  const isEditChanged =
    !!editingFlag &&
    (editName !== editingFlag.name ||
      editDescription !== editingFlag.description ||
      editStage !== editingFlag.stage ||
      editNewIds.length !== editOldIds.length ||
      editNewIds.some((id) => !editOldIds.includes(id)));
  const isEditValid = editName.trim().length >= 2;

  // Key validation: lowercase letters, digits, _, 3-60 chars, starts with letter
  const isKeyValid = /^[a-z][a-z0-9_]{2,59}$/.test(newKey.trim());
  const canSubmitNewFlag = isKeyValid && newName.trim().length >= 2;

  const handleConfirmNewFlag = async ({
    reason,
    totp_code,
  }: {
    reason: string;
    totp_code: string;
  }) => {
    if (
      !(await guarded(() =>
        createSuperAdminFlag({
          key: newKey.trim(),
          name: newName.trim(),
          description: newDescription.trim(),
          stage: newStage,
          reason,
          totp_code,
        })
      ))
    ) {
      return;
    }
    showToast(`Flag ${newKey.trim()} created.`);
    setIsNewFlagOpen(false);
    setNewKey('');
    setNewName('');
    setNewDescription('');
    setNewStage('beta');
    await loadFlags();
  };

  const getStageBadgeClass = (stage?: string) => {
    switch (stage?.toLowerCase()) {
      case 'ga':
        return 'bg-brand-50 text-brand-700 border-brand-200';
      case 'beta':
        return 'bg-accent-100 text-accent-800 border-accent-200';
      case 'internal':
      default:
        return 'bg-neutral-100 text-neutral-700 border-neutral-300';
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

      {/* Header with New Flag button */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-ink">Platform Feature Flags</h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Real-time toggles and graduated percentage rollouts across workspaces.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIsNewFlagOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-brand-strong text-surface rounded-input text-xs font-medium hover:bg-brand-600 transition-colors"
        >
          <Plus className="w-4 h-4" />
          New feature flag
        </button>
      </div>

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
            onClick={loadFlags}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-surface border border-line rounded-input text-ink hover:bg-surface-subtle font-medium transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Loading state */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="p-5 bg-surface border border-line rounded-card h-44 animate-pulse"
            />
          ))}
        </div>
      ) : flags.length === 0 ? (
        <div className="p-12 text-center bg-surface border border-line rounded-card text-ink-muted text-sm">
          No feature flags configured yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {flags.map((flag) => {
            const rolloutOptions = [0, 10, 25, 50, 100];
            return (
              <div
                key={flag.key}
                className="p-5 bg-surface border border-line rounded-card shadow-card space-y-4"
              >
                {/* Header: Name, Key, Badge & Edit */}
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm text-ink">{flag.name}</span>
                      <span
                        className={`px-2 py-0.5 text-xs font-semibold rounded-pill border uppercase tracking-wider ${getStageBadgeClass(
                          flag.stage
                        )}`}
                      >
                        {flag.stage}
                      </span>
                    </div>
                    <div className="text-xs font-body text-ink-muted break-all">
                      {flag.key}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenEdit(flag)}
                    className="p-1.5 text-ink-muted hover:text-ink rounded-input hover:bg-surface-subtle transition-colors"
                    aria-label={`Edit ${flag.name}`}
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                </div>

                {/* Description */}
                <p className="text-xs text-ink-muted leading-relaxed">{flag.description}</p>

                {/* Kill Switch Toggle */}
                <div className="pt-2 border-t border-line flex items-center justify-between">
                  <span className="text-xs font-medium text-ink">On / Off (kill switch)</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={flag.enabled}
                    aria-label={`${flag.name} on or off`}
                    disabled={isLoadingImpact}
                    onClick={() =>
                      handleInitiateRolloutChange(flag, !flag.enabled, flag.rollout_pct)
                    }
                    className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-1 focus:ring-brand-500 ${
                      flag.enabled ? 'bg-brand-600' : 'bg-neutral-300'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-surface shadow ring-0 transition duration-200 ease-in-out ${
                        flag.enabled ? 'translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* Rollout % Buttons */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-ink-muted">
                    <span>Rollout percentage</span>
                    <span className="font-semibold text-ink">{flag.rollout_pct}%</span>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {rolloutOptions.map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        aria-pressed={flag.rollout_pct === pct}
                        disabled={isLoadingImpact}
                        onClick={() => handleInitiateRolloutChange(flag, flag.enabled, pct)}
                        className={`py-1 text-xs font-medium rounded-input border transition-colors ${
                          flag.rollout_pct === pct
                            ? 'bg-brand-strong text-surface border-brand-600'
                            : 'bg-surface-subtle border-line text-ink-muted hover:text-ink hover:border-neutral-500'
                        }`}
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                </div>

                {/* Affects line */}
                <div className="text-xs text-ink-muted pt-1">
                  Affects{' '}
                  <span className="font-semibold text-ink tabular-nums">
                    {flag.affected_workspaces ?? 0}
                  </span>{' '}
                  of{' '}
                  <span className="font-semibold text-ink tabular-nums">
                    {flag.total_workspaces ?? 0}
                  </span>{' '}
                  workspaces
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Impact Confirmation Dialog for Toggle / Rollout % */}
      {impactTarget && (
        <StaffActionDialog
          isOpen={true}
          title={`Update Flag ${impactTarget.flag.key}`}
          confirmCopy={`This affects ~${impactTarget.impact.affected_after} workspaces (now ${impactTarget.impact.affected_now}). Changes are live for real users at once.`}
          actionButtonLabel="Save Changes"
          actionButtonVariant="primary"
          onClose={() => setImpactTarget(null)}
          onConfirm={handleConfirmRolloutChange}
        />
      )}

      {/* New Flag Dialog */}
      {isNewFlagOpen && (
        <StaffActionDialog
          isOpen={true}
          title="Create New Feature Flag"
          actionButtonLabel="Create Flag"
          actionButtonVariant="primary"
          isSubmitDisabled={!canSubmitNewFlag}
          onClose={() => setIsNewFlagOpen(false)}
          onConfirm={handleConfirmNewFlag}
        >
          <div className="space-y-4">
            <div className="space-y-1">
              <label htmlFor="new-flag-key" className="text-xs font-medium text-ink">
                Flag key <span className="text-danger-700">*</span>
              </label>
              <input
                id="new-flag-key"
                type="text"
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                maxLength={60}
                aria-invalid={newKey.length > 0 && !isKeyValid}
                placeholder="e.g. ai_voice_notes"
                className="w-full px-3 py-2 text-xs font-body bg-surface-subtle border border-line rounded-input text-ink placeholder:text-ink-subtle focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
              <p
                className={`text-[11px] ${newKey.length > 0 && !isKeyValid ? 'text-danger-700' : 'text-ink-muted'}`}
              >
                Starts with a lowercase letter, then lowercase letters, digits and underscores (3-60 characters). Can&apos;t be changed later.
              </p>
            </div>

            <div className="space-y-1">
              <label htmlFor="new-flag-name" className="text-xs font-medium text-ink">
                Display name <span className="text-danger-700">*</span>
              </label>
              <input
                id="new-flag-name"
                type="text"
                value={newName}
                maxLength={120}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. AI Voice Notes"
                className="w-full px-3 py-2 text-xs bg-surface-subtle border border-line rounded-input text-ink placeholder:text-ink-subtle focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="new-flag-desc" className="text-xs font-medium text-ink">
                Description
              </label>
              <textarea
                id="new-flag-desc"
                rows={2}
                value={newDescription}
                maxLength={500}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Explain what this flag enables..."
                className="w-full px-3 py-2 text-xs bg-surface-subtle border border-line rounded-input text-ink placeholder:text-ink-subtle focus:outline-none focus:ring-1 focus:ring-brand-500 resize-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="new-flag-stage" className="text-xs font-medium text-ink">
                Stage
              </label>
              <select
                id="new-flag-stage"
                value={newStage}
                onChange={(e) => setNewStage(e.target.value as 'beta' | 'ga' | 'internal')}
                className="w-full px-3 py-2 text-xs bg-surface-subtle border border-line rounded-input text-ink focus:outline-none focus:ring-1 focus:ring-brand-500"
              >
                <option value="beta">Beta</option>
                <option value="ga">GA</option>
                <option value="internal">Internal</option>
              </select>
              <p className="text-[11px] text-ink-muted">New flags start off at 0% rollout.</p>
            </div>
          </div>
        </StaffActionDialog>
      )}

      {/* Edit Flag Dialog */}
      {editingFlag && (
        <StaffActionDialog
          isOpen={true}
          title={`Edit Flag ${editingFlag.key}`}
          actionButtonLabel="Save Changes"
          actionButtonVariant="primary"
          isSubmitDisabled={!isEditChanged || !isEditValid}
          onClose={() => setEditingFlag(null)}
          onConfirm={handleConfirmEditFlag}
        >
          <div className="space-y-4">
            <div className="space-y-1">
              <label htmlFor="edit-flag-name" className="text-xs font-medium text-ink">
                Display name
              </label>
              <input
                id="edit-flag-name"
                type="text"
                maxLength={120}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-surface-subtle border border-line rounded-input text-ink focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="edit-flag-desc" className="text-xs font-medium text-ink">
                Description
              </label>
              <textarea
                id="edit-flag-desc"
                rows={2}
                maxLength={500}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-surface-subtle border border-line rounded-input text-ink focus:outline-none focus:ring-1 focus:ring-brand-500 resize-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="edit-flag-stage" className="text-xs font-medium text-ink">
                Stage
              </label>
              <select
                id="edit-flag-stage"
                value={editStage}
                onChange={(e) => setEditStage(e.target.value as 'beta' | 'ga' | 'internal')}
                className="w-full px-3 py-2 text-xs bg-surface-subtle border border-line rounded-input text-ink focus:outline-none focus:ring-1 focus:ring-brand-500"
              >
                <option value="beta">Beta</option>
                <option value="ga">GA</option>
                <option value="internal">Internal</option>
              </select>
              <p className="text-[11px] text-ink-muted">
                Stage is only a label. Use the allow-list to limit who gets it.
              </p>
            </div>

            {/* Workspace Allow-list */}
            <div className="space-y-2">
              <label className="text-xs font-medium text-ink">Workspace Allow-list</label>
              {/* Selected Chips */}
              <div className="flex flex-wrap gap-1.5 min-h-[30px] p-2 bg-surface-subtle border border-line rounded-input">
                {editAllowList.length === 0 ? (
                  <span className="text-xs text-ink-subtle">No workspaces restricted (open to rollout)</span>
                ) : (
                  editAllowList.map((ws) => (
                    <span
                      key={ws.id}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-xs bg-brand-50 border border-brand-200 text-brand-700 rounded-pill font-medium"
                    >
                      {ws.name}
                      <button
                        type="button"
                        onClick={() =>
                          setEditAllowList((prev) => prev.filter((item) => item.id !== ws.id))
                        }
                        className="p-0.5 hover:text-danger-700"
                        aria-label={`Remove ${ws.name}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))
                )}
              </div>

              {/* Workspace Search Box */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  maxLength={120}
                  aria-label="Search workspaces to add"
                  value={workspaceSearch}
                  onChange={(e) => setWorkspaceSearch(e.target.value)}
                  placeholder="Search workspace name to add..."
                  className="w-full pl-8 pr-3 py-2 text-xs bg-surface border border-line rounded-input text-ink placeholder:text-ink-subtle focus:outline-none focus:ring-1 focus:ring-brand-500"
                />
                {isSearchingWorkspaces && (
                  <div className="absolute right-2.5 top-2.5 text-xs text-ink-muted animate-spin">
                    <RefreshCw className="w-3.5 h-3.5" />
                  </div>
                )}
              </div>

              {/* Search dropdown results */}
              {workspaceSearchResults.length > 0 && (
                <div className="max-h-36 overflow-y-auto bg-surface border border-line rounded-input divide-y divide-line shadow-card">
                  {workspaceSearchResults.map((ws) => {
                    const isSelected = editAllowList.some((item) => item.id === ws.id);
                    return (
                      <button
                        key={ws.id}
                        type="button"
                        onClick={() => handleToggleAllowWorkspace(ws)}
                        className="w-full px-3 py-2 text-xs flex items-center justify-between text-left hover:bg-surface-subtle transition-colors"
                      >
                        <span className="font-medium text-ink">{ws.name}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-brand-600" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </StaffActionDialog>
      )}
    </div>
  );
}
