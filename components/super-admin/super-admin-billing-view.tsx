'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  getAdminWorkspaces,
  getSuperAdminBilling,
  overrideRefund,
  overrideCompleteRefund,
  overrideCredit,
  overrideExtendTrial,
  overrideComp,
  AdminWorkspaceRow,
  isHidden404,
  ApiError,
  SuperAdminBillingDetail,
  SuperAdminInvoice,
  SuperAdminOverride,
} from '@/lib/api/admin';
import { getPlans, type PlanKey } from '@/lib/api/billing';
import { formatApiErrorMessage } from '@/lib/api/client';
import { StaffActionDialog } from '@/components/admin/staff-action-dialog';
import {
  Coins,
  Calendar,
  Gift,
  AlertCircle,
  RefreshCw,
  Building2,
  Search,
} from 'lucide-react';

const MINOR_PER_NAIRA = 100;

const PAID_PLANS: Array<{ key: PlanKey; name: string }> = [
  { key: 'growth', name: 'Growth' },
  { key: 'scale', name: 'Scale' },
];

export function SuperAdminBillingView({
  onAccessLost,
}: {
  onAccessLost: () => void;
}): React.JSX.Element {
  const [workspaceQuery, setWorkspaceQuery] = useState('');
  const [workspaceOptions, setWorkspaceOptions] = useState<AdminWorkspaceRow[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  const [billing, setBilling] = useState<SuperAdminBillingDetail | null>(null);
  const [isLoadingBilling, setIsLoadingBilling] = useState(false);
  const [billingError, setBillingError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Overrides Dialog States
  // 1. Refund
  const [refundInvoice, setRefundInvoice] = useState<SuperAdminInvoice | null>(null);
  const [refundAmountNaira, setRefundAmountNaira] = useState<string>('');
  const refundRequestIdRef = useRef<string>('');

  // 2. Mark Refund Done
  const [completeRefundTarget, setCompleteRefundTarget] = useState<SuperAdminOverride | null>(null);

  // 3. Grant Credit
  const [isCreditModalOpen, setIsCreditModalOpen] = useState(false);
  const [creditAmount, setCreditAmount] = useState<string>('500');
  const creditRequestIdRef = useRef<string>('');

  // 4. Extend Trial
  const [isTrialModalOpen, setIsTrialModalOpen] = useState(false);
  const [trialDays, setTrialDays] = useState<string>('14');
  const trialRequestIdRef = useRef<string>('');

  // 5. Comp Plan
  const [isCompModalOpen, setIsCompModalOpen] = useState(false);
  // GET /billing/plans needs a workspace membership, which staff do not have (it answers 422), so the paid plan keys
  // come from the FE's own closed PlanKey type. If the API ever serves staff the list, it replaces these.
  const [availablePlans, setAvailablePlans] = useState<Array<{ key: string; name: string }>>(PAID_PLANS);
  const [compPlanKey, setCompPlanKey] = useState<string>(PAID_PLANS[0].key);
  const loadSeq = useRef(0);
  // After a send whose outcome is unknown (timeout, 5xx), the fields lock so a retry cannot differ from the first try.
  const [inputsLocked, setInputsLocked] = useState(false);
  const [compDays, setCompDays] = useState<string>('30');
  const compRequestIdRef = useRef<string>('');

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Fetch plans dynamically for Comp Plan options
  useEffect(() => {
    let isMounted = true;
    void (async () => {
      try {
        const payload = await getPlans();
        if (!isMounted) return;
        if (payload?.plans && Array.isArray(payload.plans)) {
          const paid = payload.plans
            .filter((p) => p.key !== 'starter' && (p.price_monthly_minor ?? 0) > 0)
            .map((p) => ({ key: p.key.toLowerCase(), name: p.name }));
          if (paid.length > 0) {
            setAvailablePlans(paid);
            setCompPlanKey(paid[0].key);
          }
        }
      } catch {
        // Staff cannot read /billing/plans (422): keep the typed paid plans above.
      }
    })();
    return () => {
      isMounted = false;
    };
  }, []);

  // Search Workspaces Debounce
  useEffect(() => {
    if (!workspaceQuery.trim()) {
      queueMicrotask(() => {
        setWorkspaceOptions([]);
      });
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await getAdminWorkspaces({ query: workspaceQuery.trim(), limit: 5 });
        if (!cancelled) setWorkspaceOptions(res.workspaces);
      } catch (err) {
        if (cancelled) return;
        if (isHidden404(err)) onAccessLost();
        setWorkspaceOptions([]);
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [workspaceQuery, onAccessLost]);

  // Load Billing for a workspace. The newest request wins, so a slow answer for a workspace you have
  // already left can never replace the page (overrides always act on `billing.workspace.id`).
  // `keepOnError`: after a successful override a failed reload shows its error but keeps the page.
  const loadBilling = async (workspaceId: string, keepOnError = false) => {
    const seq = ++loadSeq.current;
    setIsLoadingBilling(!keepOnError);
    setBillingError(null);
    try {
      const data = await getSuperAdminBilling(workspaceId);
      if (seq !== loadSeq.current) return;
      setBilling(data);
    } catch (err: unknown) {
      if (seq !== loadSeq.current) return;
      if (isHidden404(err)) {
        onAccessLost();
        return;
      }
      setBillingError(formatApiErrorMessage(err, 'Failed to load workspace billing details.'));
      if (!keepOnError) setBilling(null);
    } finally {
      if (seq === loadSeq.current) setIsLoadingBilling(false);
    }
  };

  const handleSelectWorkspace = (ws: AdminWorkspaceRow) => {
    setBilling(null);
    setWorkspaceQuery(ws.name);
    setWorkspaceOptions([]);
    void loadBilling(ws.id);
  };

  // Format minor units (kobo) to Naira string
  const formatNaira = (minor?: number | null) => {
    if (minor == null) return '₦0';
    return `₦${(minor / 100).toLocaleString('en-NG', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    })}`;
  };

  const formatDate = (dateStr?: string | null) => {
    if (!dateStr) return '-';
    try {
      const d = new Date(dateStr);
      return isNaN(d.getTime()) ? dateStr : d.toLocaleDateString();
    } catch {
      return dateStr;
    }
  };

  // --- Handlers for Overrides ---

  // One path for every override: a hidden 404 leaves the console; a replay says nothing was doubled;
  // the page is reloaded from the API afterwards (never patched by hand).
  const runOverride = async (
    send: (workspaceId: string) => Promise<{ replayed: boolean }>,
    doneMessage: string,
    close: () => void
  ) => {
    if (!billing) return;
    const workspaceId = billing.workspace.id;
    let result: { replayed: boolean };
    try {
      result = await send(workspaceId);
    } catch (err) {
      if (isHidden404(err)) {
        onAccessLost();
        return;
      }
      // Outcome unknown (network, 5xx, reused request id): it may have gone through, so show the
      // real history, lock the fields, and keep the same request_id for the retry.
      const code = err instanceof ApiError
        ? (err.data as { error?: { code?: string } } | null)?.error?.code
        : undefined;
      if (!(err instanceof ApiError) || err.status >= 500 || code === 'REQUEST_ID_REUSED') {
        setInputsLocked(true);
        await loadBilling(workspaceId, true);
        throw new Error(
          'This may already have gone through. Check Overrides History below before trying again; a retry here is safe (same request).'
        );
      }
      throw err;
    }
    showToast(result.replayed ? 'Already recorded: nothing was changed or doubled.' : doneMessage);
    close();
    await loadBilling(workspaceId, true);
  };

  const refundMax = refundInvoice ? refundInvoice.refundable_minor / MINOR_PER_NAIRA : 0;
  const refundNaira = Number(refundAmountNaira);
  const refundMinor = Math.round(refundNaira * MINOR_PER_NAIRA);
  const isRefundValid =
    refundAmountNaira.trim() !== '' &&
    Number.isFinite(refundNaira) &&
    refundMinor >= 1 &&
    refundMinor <= (refundInvoice?.refundable_minor ?? 0) &&
    Math.abs(refundNaira * MINOR_PER_NAIRA - refundMinor) < 1e-6;
  const creditsNum = Number(creditAmount);
  const isCreditValid = Number.isInteger(creditsNum) && creditsNum >= 1 && creditsNum <= 100000;
  const trialNum = Number(trialDays);
  const isTrialValid = Number.isInteger(trialNum) && trialNum >= 1 && trialNum <= 60;
  const compNum = Number(compDays);
  const isCompValid =
    Number.isInteger(compNum) && compNum >= 1 && compNum <= 365 && compPlanKey !== '';

  // 1. Refund
  const handleOpenRefund = (invoice: SuperAdminInvoice) => {
    setInputsLocked(false);
    setRefundInvoice(invoice);
    setRefundAmountNaira(String(invoice.refundable_minor / MINOR_PER_NAIRA));
    refundRequestIdRef.current = crypto.randomUUID();
  };

  const handleConfirmRefund = ({ reason, totp_code }: { reason: string; totp_code: string }) => {
    const invoice = refundInvoice;
    if (!invoice) return Promise.resolve();
    return runOverride(
      (workspaceId) =>
        overrideRefund(workspaceId, {
          invoice_id: invoice.id,
          amount_minor: refundMinor,
          request_id: refundRequestIdRef.current,
          reason,
          totp_code,
        }),
      'Recorded as pending. No money has been sent. Make the refund in the Paystack dashboard, then mark it done here.',
      () => setRefundInvoice(null)
    );
  };

  const handleOpenCompleteRefund = (override: SuperAdminOverride) => setCompleteRefundTarget(override);

  // 2. Mark Refund Done (no request_id: completing twice is harmless)
  const handleConfirmCompleteRefund = ({ reason, totp_code }: { reason: string; totp_code: string }) => {
    const target = completeRefundTarget;
    if (!target) return Promise.resolve();
    return runOverride(
      (workspaceId) => overrideCompleteRefund(workspaceId, target.id, { reason, totp_code }),
      'Refund marked as done.',
      () => setCompleteRefundTarget(null)
    );
  };

  // 3. Credit
  const handleOpenCredit = () => {
    setInputsLocked(false);
    setIsCreditModalOpen(true);
    setCreditAmount('500');
    creditRequestIdRef.current = crypto.randomUUID();
  };

  const handleConfirmCredit = ({ reason, totp_code }: { reason: string; totp_code: string }) =>
    runOverride(
      (workspaceId) =>
        overrideCredit(workspaceId, {
          credits: creditsNum,
          request_id: creditRequestIdRef.current,
          reason,
          totp_code,
        }),
      `${creditsNum.toLocaleString()} credits granted.`,
      () => setIsCreditModalOpen(false)
    );

  // 4. Extend Trial
  const handleOpenTrial = () => {
    setInputsLocked(false);
    setIsTrialModalOpen(true);
    setTrialDays('14');
    trialRequestIdRef.current = crypto.randomUUID();
  };

  const handleConfirmTrial = ({ reason, totp_code }: { reason: string; totp_code: string }) =>
    runOverride(
      (workspaceId) =>
        overrideExtendTrial(workspaceId, {
          days: trialNum,
          request_id: trialRequestIdRef.current,
          reason,
          totp_code,
        }),
      `Trial extended by ${trialNum} days.`,
      () => setIsTrialModalOpen(false)
    );

  // 5. Comp Plan
  const handleOpenComp = () => {
    setInputsLocked(false);
    setIsCompModalOpen(true);
    setCompPlanKey(availablePlans[0]?.key ?? '');
    setCompDays('30');
    compRequestIdRef.current = crypto.randomUUID();
  };

  const compPlanName = availablePlans.find((p) => p.key === compPlanKey)?.name ?? compPlanKey;

  const handleConfirmComp = ({ reason, totp_code }: { reason: string; totp_code: string }) =>
    runOverride(
      (workspaceId) =>
        overrideComp(workspaceId, {
          plan_key: compPlanKey,
          days: compNum,
          request_id: compRequestIdRef.current,
          reason,
          totp_code,
        }),
      `${compPlanName} plan comped for ${compNum} days.`,
      () => setIsCompModalOpen(false)
    );

  // Compute trial new end date preview
  const computeNewTrialDate = (daysStr: string) => {
    const days = parseInt(daysStr, 10) || 0;
    const base = billing?.subscription?.trial_ends_at
      ? new Date(billing.subscription.trial_ends_at)
      : new Date();
    base.setDate(base.getDate() + days);
    return base.toLocaleDateString();
  };

  // Compute comp end date preview
  const computeCompEndDate = (daysStr: string) => {
    const days = parseInt(daysStr, 10) || 0;
    const now = new Date();
    now.setDate(now.getDate() + days);
    return now.toLocaleDateString();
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

      {/* Top Search Workspace Bar */}
      <div className="bg-surface border border-line rounded-card p-5 shadow-card space-y-3">
        <label htmlFor="workspace-billing-search" className="text-sm font-semibold text-ink block">
          Find Workspace
        </label>
        <div className="relative">
          <Search className="w-4 h-4 text-ink-muted absolute left-3 top-3" />
          <input
            id="workspace-billing-search"
            type="text"
            maxLength={120}
            value={workspaceQuery}
            onChange={(e) => setWorkspaceQuery(e.target.value)}
            placeholder="Search workspace by name or identifier..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-surface-subtle border border-line rounded-input text-ink placeholder:text-ink-subtle focus:outline-none focus:ring-1 focus:ring-brand-500"
          />
          {isSearching && (
            <div className="absolute right-3 top-2.5 text-xs text-ink-muted animate-spin">
              <RefreshCw className="w-4 h-4" />
            </div>
          )}
        </div>

        {/* Autocomplete Dropdown */}
        {workspaceOptions.length > 0 && (
          <div className="max-h-48 overflow-y-auto bg-surface border border-line rounded-input divide-y divide-line shadow-card">
            {workspaceOptions.map((ws) => (
              <button
                key={ws.id}
                type="button"
                onClick={() => handleSelectWorkspace(ws)}
                className="w-full px-4 py-2.5 text-left text-sm hover:bg-surface-subtle transition-colors flex items-center justify-between"
              >
                <div>
                  <div className="font-medium text-ink">{ws.name}</div>
                  <div className="text-xs text-ink-muted">
                    Owner: {ws.owner_name || ws.owner_email || '-'}
                  </div>
                </div>
                <span className="text-xs text-brand-600 font-medium">Select</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Error State */}
      {billingError && (
        <div
          role="alert"
          className="p-4 bg-danger-50 border border-danger-200 rounded-card flex items-center gap-2 text-sm text-danger-700"
        >
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <span>{billingError}</span>
        </div>
      )}

      {/* Loading State */}
      {isLoadingBilling && (
        <div className="p-8 bg-surface border border-line rounded-card space-y-4 animate-pulse">
          <div className="h-6 w-48 bg-neutral-100 rounded-input" />
          <div className="h-24 bg-neutral-100 rounded-card" />
        </div>
      )}

      {/* Selected Workspace Billing Content */}
      {!isLoadingBilling && billing && (
        <div className="space-y-6">
          {/* Workspace Title & Action Buttons */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-line">
            <div className="flex items-center gap-2.5">
              <Building2 className="w-5 h-5 text-brand-600" />
              <div>
                <h2 className="text-base font-bold text-ink">
                  {billing.workspace.name}
                </h2>
                <span className="text-xs text-ink-muted">ID: {billing.workspace.id}</span>
              </div>
            </div>

            {/* Quick Action Overrides Bar */}
            <div className="flex items-center gap-2 flex-wrap">
              {/* Grant Credit */}
              <button
                type="button"
                onClick={handleOpenCredit}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-surface border border-line hover:bg-surface-subtle rounded-input text-xs font-medium text-ink transition-colors"
              >
                <Coins className="w-3.5 h-3.5 text-brand-600" />
                Grant credit
              </button>

              {/* Extend Trial (Enabled only if trialing) */}
              <button
                type="button"
                disabled={billing.subscription?.status !== 'trialing'}
                onClick={handleOpenTrial}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-surface border border-line hover:bg-surface-subtle rounded-input text-xs font-medium text-ink transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                title={
                  billing.subscription?.status !== 'trialing'
                    ? 'Only available when workspace is in trialing status'
                    : undefined
                }
              >
                <Calendar className="w-3.5 h-3.5 text-brand-600" />
                Extend trial
              </button>

              {/* Comp Plan */}
              <button
                type="button"
                onClick={handleOpenComp}
                disabled={availablePlans.length === 0 || (['active', 'past_due'].includes(billing.subscription?.status ?? '') && !billing.subscription?.comped)}
                title={'A paying workspace cannot be comped'}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-surface border border-line hover:bg-surface-subtle rounded-input text-xs font-medium text-ink transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Gift className="w-3.5 h-3.5 text-brand-600" />
                Comp plan
              </button>
            </div>
          </div>

          {/* Subscription Card */}
          <div className="p-5 bg-surface border border-line rounded-card shadow-card space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink-muted uppercase tracking-wider">
                Current Subscription
              </span>
              {billing.subscription?.comped && (
                <span className="px-2 py-0.5 text-xs font-bold bg-accent-100 text-accent-800 border border-accent-200 rounded-pill">
                  Comped
                </span>
              )}
            </div>

            {!billing.subscription ? (
              <div className="text-sm font-medium text-ink">Starter, free</div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-1">
                <div>
                  <div className="text-xs text-ink-muted">Plan</div>
                  <div className="text-sm font-semibold text-ink">
                    {billing.subscription.plan.name}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-ink-muted">Status</div>
                  <div className="text-sm font-semibold text-ink capitalize">
                    {billing.subscription.status}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-ink-muted">Price</div>
                  <div className="text-sm font-semibold text-ink tabular-nums">
                    {formatNaira(billing.subscription.price_minor)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-ink-muted">
                    {billing.subscription.ends_at ? 'Ends on' : 'Renews on'}
                  </div>
                  <div className="text-sm font-semibold text-ink tabular-nums">
                    {formatDate(billing.subscription.ends_at || billing.subscription.renews_at)}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Invoices Table */}
          <div className="bg-surface border border-line rounded-card shadow-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-line">
              <h3 className="text-sm font-semibold text-ink">Invoices</h3>
            </div>

            {billing.invoices.length === 0 ? (
              <div className="p-6 text-center text-xs text-ink-muted">
                No invoices recorded for this workspace.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-subtle border-b border-line text-ink-muted uppercase font-medium tracking-wider">
                    <tr>
                      <th scope="col" className="px-4 py-2.5">Number</th>
                      <th scope="col" className="px-4 py-2.5">Description</th>
                      <th scope="col" className="px-4 py-2.5">Amount</th>
                      <th scope="col" className="px-4 py-2.5">Paid At</th>
                      <th scope="col" className="px-4 py-2.5">Status</th>
                      <th scope="col" className="px-4 py-2.5">Refunded</th>
                      <th scope="col" className="px-4 py-2.5">Pending</th>
                      <th scope="col" className="px-4 py-2.5">Refundable</th>
                      <th scope="col" className="px-4 py-2.5">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {billing.invoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-surface-subtle transition-colors">
                        <td className="px-4 py-3 font-semibold text-ink">{inv.number}</td>
                        <td className="px-4 py-3 text-ink-muted">{inv.description}</td>
                        <td className="px-4 py-3 text-ink font-medium tabular-nums">
                          {formatNaira(inv.amount_minor)}
                        </td>
                        <td className="px-4 py-3 text-ink-muted tabular-nums">{formatDate(inv.paid_at)}</td>
                        <td className="px-4 py-3 capitalize text-ink-muted">{inv.status}</td>
                        <td className="px-4 py-3 text-ink-muted tabular-nums">
                          {formatNaira(inv.refunded_minor)}
                        </td>
                        <td className="px-4 py-3 text-ink-muted tabular-nums">
                          {formatNaira(inv.refund_pending_minor)}
                        </td>
                        <td className="px-4 py-3 text-ink font-semibold tabular-nums">
                          {formatNaira(inv.refundable_minor)}
                        </td>
                        <td className="px-4 py-3">
                          {inv.refundable_minor > 0 && (
                            <div className="space-y-1">
                              <button
                                type="button"
                                onClick={() => handleOpenRefund(inv)}
                                className="px-2.5 py-1 bg-danger-50 text-danger-700 border border-danger-200 rounded-input hover:bg-danger-100 font-medium text-xs transition-colors"
                              >
                                Refund
                              </button>
                              <div className="text-[10px] text-ink-subtle max-w-[150px] leading-tight">
                                Record a refund only when you&apos;re about to make it in Paystack.
                              </div>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Overrides History Table */}
          <div className="bg-surface border border-line rounded-card shadow-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-line flex items-center justify-between">
              <h3 className="text-sm font-semibold text-ink">Overrides History</h3>
              <span className="text-xs text-ink-muted">
                Credits granted in total:{' '}
                <span className="font-semibold text-ink tabular-nums">
                  {billing.credits_granted_total?.toLocaleString() ?? 0}
                </span>
              </span>
            </div>

            {billing.overrides.length === 0 ? (
              <div className="p-6 text-center text-xs text-ink-muted">
                No billing overrides executed yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-subtle border-b border-line text-ink-muted uppercase font-medium tracking-wider">
                    <tr>
                      <th scope="col" className="px-4 py-2.5">Kind</th>
                      <th scope="col" className="px-4 py-2.5">Details</th>
                      <th scope="col" className="px-4 py-2.5">Reason</th>
                      <th scope="col" className="px-4 py-2.5">Actor</th>
                      <th scope="col" className="px-4 py-2.5">Time</th>
                      <th scope="col" className="px-4 py-2.5">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {billing.overrides.map((ovr) => (
                      <tr key={ovr.id} className="hover:bg-surface-subtle transition-colors">
                        <td className="px-4 py-3 font-semibold text-ink capitalize">
                          {ovr.kind === 'trial' ? 'Extend trial' : ovr.kind}
                        </td>
                        <td className="px-4 py-3 text-ink-muted">
                          {ovr.kind === 'refund' && (
                            <span>
                              {formatNaira(ovr.amount_minor)} on {ovr.details?.invoice_number || 'invoice'} (
                              {ovr.provider_refund === 'pending' ? 'Pending' : 'Done'})
                            </span>
                          )}
                          {ovr.kind === 'credit' && (
                            <span>{ovr.credits?.toLocaleString()} AI credits</span>
                          )}
                          {ovr.kind === 'trial' && <span>{ovr.days} days</span>}
                          {ovr.kind === 'comp' && (
                            <span>
                              {ovr.plan_key} ({ovr.days} days)
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-ink-muted max-w-xs truncate">{ovr.reason}</td>
                        <td className="px-4 py-3 text-ink-muted">{ovr.actor_email}</td>
                        <td className="px-4 py-3 text-ink-muted tabular-nums">{formatDate(ovr.created_at)}</td>
                        <td className="px-4 py-3">
                          {ovr.provider_refund === 'pending' && (
                            <button
                              type="button"
                              onClick={() => handleOpenCompleteRefund(ovr)}
                              className="px-2.5 py-1 bg-brand-strong text-white rounded-input hover:bg-brand-600 font-medium text-xs transition-colors"
                            >
                              Mark refund done
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 1. Refund Dialog */}
      {refundInvoice && billing && (
        <StaffActionDialog
          isOpen={true}
          title={`Record Refund for Invoice ${refundInvoice.number}`}
          confirmCopy={`Records a refund of ₦${refundAmountNaira || '0'} on ${refundInvoice.number}. No money is sent. Make the refund in the Paystack dashboard, then mark it done here.`}
          actionButtonLabel="Record Refund"
          actionButtonVariant="danger"
          isSubmitDisabled={!isRefundValid}
          onClose={() => setRefundInvoice(null)}
          onConfirm={handleConfirmRefund}
        >
          <div className="space-y-3">
            <div className="space-y-1">
              <label htmlFor="refund-amount-input" className="text-xs font-medium text-ink">
                Refund amount in ₦ (max {formatNaira(refundInvoice.refundable_minor)})
              </label>
              <input
                id="refund-amount-input"
                disabled={inputsLocked}
                type="number"
                step="0.01"
                min="0.01"
                max={refundMax}
                value={refundAmountNaira}
                onChange={(e) => setRefundAmountNaira(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-surface-subtle border border-line rounded-input text-ink focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
            </div>
          </div>
        </StaffActionDialog>
      )}

      {/* 2. Mark Refund Done Dialog */}
      {completeRefundTarget && billing && (
        <StaffActionDialog
          isOpen={true}
          title="Confirm Paystack Refund Complete"
          confirmCopy={`Confirm the refund of ${formatNaira(completeRefundTarget.amount_minor)} for ${completeRefundTarget.details?.invoice_number || 'the invoice'} was made in Paystack. The founder will see the invoice as refunded.`}
          actionButtonLabel="Confirm Done"
          actionButtonVariant="primary"
          onClose={() => setCompleteRefundTarget(null)}
          onConfirm={handleConfirmCompleteRefund}
        />
      )}

      {/* 3. Grant Credit Dialog */}
      {isCreditModalOpen && billing && (
        <StaffActionDialog
          isOpen={true}
          title={`Grant AI Credits to ${billing.workspace.name}`}
          confirmCopy={`Gives ${billing.workspace.name} ${isCreditValid ? creditsNum.toLocaleString() : 0} AI credits. They never expire.`}
          actionButtonLabel="Grant Credits"
          actionButtonVariant="primary"
          isSubmitDisabled={!isCreditValid}
          onClose={() => setIsCreditModalOpen(false)}
          onConfirm={handleConfirmCredit}
        >
          <div className="space-y-3">
            <div className="space-y-1">
              <label htmlFor="credit-amount-input" className="text-xs font-medium text-ink">
                Credits to grant (1 to 100,000)
              </label>
              <input
                id="credit-amount-input"
                disabled={inputsLocked}
                type="number"
                min="1"
                max="100000"
                value={creditAmount}
                onChange={(e) => setCreditAmount(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-surface-subtle border border-line rounded-input text-ink focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
            </div>
          </div>
        </StaffActionDialog>
      )}

      {/* 4. Extend Trial Dialog */}
      {isTrialModalOpen && billing && (
        <StaffActionDialog
          isOpen={true}
          title={`Extend Trial for ${billing.workspace.name}`}
          confirmCopy={`Moves the trial end from ${formatDate(billing?.subscription?.trial_ends_at)} to ${computeNewTrialDate(trialDays)}.`}
          actionButtonLabel="Extend Trial"
          actionButtonVariant="primary"
          isSubmitDisabled={!isTrialValid}
          onClose={() => setIsTrialModalOpen(false)}
          onConfirm={handleConfirmTrial}
        >
          <div className="space-y-3">
            <div className="space-y-1">
              <label htmlFor="trial-days-input" className="text-xs font-medium text-ink">
                Days to extend (1 to 60)
              </label>
              <input
                id="trial-days-input"
                disabled={inputsLocked}
                type="number"
                min="1"
                max="60"
                value={trialDays}
                onChange={(e) => setTrialDays(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-surface-subtle border border-line rounded-input text-ink focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
            </div>
          </div>
        </StaffActionDialog>
      )}

      {/* 5. Comp Plan Dialog */}
      {isCompModalOpen && billing && (
        <StaffActionDialog
          isOpen={true}
          title={`Comp Complimentary Plan for ${billing.workspace.name}`}
          confirmCopy={`Gives ${billing.workspace.name} the ${compPlanName} plan free until ${computeCompEndDate(compDays)}. No card, no charge. It ends by itself.`}
          actionButtonLabel="Comp Plan"
          actionButtonVariant="primary"
          isSubmitDisabled={!isCompValid}
          onClose={() => setIsCompModalOpen(false)}
          onConfirm={handleConfirmComp}
        >
          <div className="space-y-3">
            <div className="space-y-1">
              <label htmlFor="comp-plan-select" className="text-xs font-medium text-ink">
                Plan
              </label>
              <select
                id="comp-plan-select"
                disabled={inputsLocked}
                value={compPlanKey}
                onChange={(e) => setCompPlanKey(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-surface-subtle border border-line rounded-input text-ink focus:outline-none focus:ring-1 focus:ring-brand-500"
              >
                {availablePlans.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="comp-days-input" className="text-xs font-medium text-ink">
                Days free (1 to 365)
              </label>
              <input
                id="comp-days-input"
                disabled={inputsLocked}
                type="number"
                min="1"
                max="365"
                value={compDays}
                onChange={(e) => setCompDays(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-surface-subtle border border-line rounded-input text-ink focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
            </div>
          </div>
        </StaffActionDialog>
      )}
    </div>
  );
}
