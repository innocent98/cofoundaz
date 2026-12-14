import { apiClient, ApiError, API_BASE } from './client';
import { ensureSession, getAccessToken, refreshSession } from '@/lib/auth/session';
import type { StaffActionPayload } from './admin';

// Super Admin console client. Every shape below is the one captured live in
// cofoundaz-api/docs/fe-integration-guide-admin-{staff,billing,flags}.md (fixtures: test/fixtures/admin/).

// ============================================================================
// Types
// ============================================================================

/** One row of `GET /super-admin/audit` (`data.entries[]`). Several fields are null on older rows. */
export interface SuperAdminAuditItem {
  id: string;
  created_at: string;
  action: string;
  actor_user_id: string | null;
  actor_email: string | null;
  workspace_id: string | null;
  entity_type: string | null;
  entity_id: string | null;
  reason: string | null;
  details: Record<string, unknown> | null;
  ip: string | null;
}

export interface SuperAdminAuditResponse {
  items: SuperAdminAuditItem[];
  next_cursor: string | null;
}

export interface SuperAdminStaffMember {
  id: string; // staff row id, used for revoke and edit
  user_id: string; // account user id
  email: string;
  full_name: string | null;
  role: 'super_admin' | 'admin';
  scopes: string[];
  last_login_at: string | null;
  invited_by_email: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface AddStaffPayload {
  email: string;
  role: 'admin' | 'super_admin';
  scopes: string[];
  reason: string;
  totp_code: string;
}

export interface EditStaffPayload {
  role: 'admin' | 'super_admin';
  scopes: string[];
  reason: string;
  totp_code: string;
}

export interface FeatureFlagItem {
  id: string;
  key: string;
  name: string;
  description: string;
  stage: 'beta' | 'ga' | 'internal';
  enabled: boolean;
  rollout_pct: number;
  workspace_allowlist: string[];
  affected_workspaces: number;
  /** Not on the flag: copied from the list's `data.total_workspaces`. */
  total_workspaces: number;
  created_at: string;
  updated_at: string;
}

export interface FlagImpactResponse {
  key: string;
  total_workspaces: number;
  affected_now: number;
  affected_after: number;
}

export interface CreateFlagPayload {
  key: string;
  name: string;
  description: string;
  stage: string;
  reason: string;
  totp_code: string;
}

export interface UpdateFlagPayload {
  name?: string;
  description?: string;
  stage?: string;
  enabled?: boolean;
  rollout_pct?: number;
  workspace_allowlist?: string[];
  reason: string;
  totp_code: string;
}

export interface SuperAdminPlan {
  key: string;
  name: string;
}

/** The same object a founder gets from `GET /billing/subscription`. */
export interface SuperAdminSubscription {
  plan: SuperAdminPlan;
  interval: string;
  status: string;
  price_minor: number;
  currency: string;
  current_period_start: string | null;
  renews_at: string | null;
  ends_at: string | null;
  trial_ends_at: string | null;
  trial_available: boolean;
  comped: boolean;
  cancel_at_period_end: boolean;
  cancel_reason: string | null;
  pending_change: unknown;
  payment_issue: unknown;
  enforcement: boolean;
}

/** `invoices[]` on the console read: the date is `paid_at` (the founder's list uses `date`). */
export interface SuperAdminInvoice {
  id: string;
  number: string;
  kind: string;
  description: string;
  amount_minor: number;
  refunded_minor: number;
  refund_pending_minor: number;
  refundable_minor: number;
  currency: string;
  status: string;
  paid_at: string | null;
}

export interface SuperAdminOverride {
  id: string;
  request_id: string;
  /** Captured values: refund, credit, trial, comp. */
  kind: 'refund' | 'credit' | 'trial' | 'comp';
  reason: string;
  actor_email: string | null;
  invoice_id: string | null;
  amount_minor: number | null;
  credits: number | null;
  days: number | null;
  plan_key: string | null;
  provider_refund: 'pending' | 'done' | null;
  completed_at: string | null;
  details: { invoice_number?: string } & Record<string, unknown>;
  created_at: string;
}

export interface SuperAdminBillingDetail {
  workspace: { id: string; name: string };
  /** null for a workspace that never opened Billing: treat as Starter, free. */
  subscription: SuperAdminSubscription | null;
  invoices: SuperAdminInvoice[];
  credits_granted_total: number;
  overrides: SuperAdminOverride[];
}

/** Every override sends a `request_id` (one per button press) plus reason and a fresh code. */
interface OverrideEnvelope {
  request_id: string;
  reason: string;
  totp_code: string;
}

export interface RefundOverridePayload extends OverrideEnvelope {
  invoice_id: string;
  amount_minor: number;
}
export interface CreditOverridePayload extends OverrideEnvelope {
  credits: number;
}
export interface ExtendTrialOverridePayload extends OverrideEnvelope {
  days: number;
}
export interface CompOverridePayload extends OverrideEnvelope {
  plan_key: string;
  days: number;
}

/** `replayed: true` means the server already had this `request_id` and changed nothing. */
export interface OverrideResult {
  replayed: boolean;
}

// ============================================================================
// Audit
// ============================================================================

export interface SuperAdminAuditParams {
  actor_id?: string;
  action?: string;
  workspace_id?: string;
  /** ISO datetimes. */
  date_from?: string;
  date_to?: string;
  cursor?: string;
  limit?: number;
}

export interface ExportAuditParams {
  reason: string;
  actor_id?: string;
  action?: string;
  workspace_id?: string;
  date_from?: string;
  date_to?: string;
}

function auditFilterQuery(params: Omit<SuperAdminAuditParams, 'cursor' | 'limit'>): URLSearchParams {
  const query = new URLSearchParams();
  if (params.actor_id?.trim()) query.set('actor_id', params.actor_id.trim());
  if (params.action && params.action !== 'all') query.set('action', params.action);
  if (params.workspace_id?.trim()) query.set('workspace_id', params.workspace_id.trim());
  if (params.date_from) query.set('date_from', params.date_from);
  if (params.date_to) query.set('date_to', params.date_to);
  return query;
}

/** `GET /super-admin/audit`: entries in `data.entries`, the cursor in `meta.next_cursor`. */
export async function getSuperAdminAudit(
  params: SuperAdminAuditParams = {},
  options?: { signal?: AbortSignal }
): Promise<SuperAdminAuditResponse> {
  const query = auditFilterQuery(params);
  if (params.cursor) query.set('cursor', params.cursor);
  if (params.limit) query.set('limit', String(params.limit));
  const qs = query.toString();
  const res = await apiClient<{
    data: { entries: SuperAdminAuditItem[] };
    meta?: { next_cursor?: string | null } | null;
  }>(qs ? `/super-admin/audit?${qs}` : '/super-admin/audit', { signal: options?.signal });
  return { items: res.data?.entries ?? [], next_cursor: res.meta?.next_cursor ?? null };
}

export async function getSuperAdminAuditRecent(): Promise<SuperAdminAuditItem[]> {
  return (await getSuperAdminAudit({ limit: 5 })).items;
}

/** `GET /super-admin/audit/export`: an authenticated fetch, saved as a Blob (the token is a header). */
export async function exportSuperAdminAuditCsv(
  params: ExportAuditParams
): Promise<{ blob: Blob; filename: string }> {
  const { reason, ...filters } = params;
  const query = auditFilterQuery(filters);
  query.set('reason', reason);

  await ensureSession();
  const token = getAccessToken();
  const headers = new Headers();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const url = `${API_BASE}/super-admin/audit/export?${query.toString()}`;
  let res = await fetch(url, { headers });
  if (res.status === 401) {
    // Expired access token: renew once from the refresh cookie, like every other call does.
    const renewed = await refreshSession();
    if (renewed) {
      headers.set('Authorization', `Bearer ${renewed}`);
      res = await fetch(url, { headers });
    }
  }
  if (!res.ok) {
    let errData: unknown = null;
    try {
      errData = await res.json();
    } catch {
      /* not json */
    }
    throw new ApiError(res.status, res.statusText, errData);
  }
  return { blob: await res.blob(), filename: 'audit-log.csv' };
}

// ============================================================================
// Staff access
// ============================================================================

export async function getSuperAdminStaff(): Promise<SuperAdminStaffMember[]> {
  const res = await apiClient<{ data: SuperAdminStaffMember[] }>('/super-admin/staff');
  return res.data ?? [];
}

export async function addSuperAdminStaff(payload: AddStaffPayload): Promise<void> {
  await apiClient('/super-admin/staff', { method: 'POST', body: JSON.stringify(payload) });
}

export async function editSuperAdminStaff(id: string, payload: EditStaffPayload): Promise<void> {
  await apiClient(`/super-admin/staff/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function revokeSuperAdminStaff(id: string, payload: StaffActionPayload): Promise<void> {
  await apiClient(`/super-admin/staff/${encodeURIComponent(id)}/revoke`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// ============================================================================
// Feature flags
// ============================================================================

/** `GET /super-admin/flags`: `total_workspaces` sits next to `flags[]`, so it is copied onto each flag. */
export async function getSuperAdminFlags(): Promise<FeatureFlagItem[]> {
  const res = await apiClient<{
    data: { flags: Omit<FeatureFlagItem, 'total_workspaces'>[]; total_workspaces: number };
  }>('/super-admin/flags');
  const total = res.data?.total_workspaces ?? 0;
  return (res.data?.flags ?? []).map((f) => ({ ...f, total_workspaces: total }));
}

export async function getFlagImpact(
  key: string,
  enabled: boolean,
  rollout_pct: number
): Promise<FlagImpactResponse> {
  const query = new URLSearchParams({ enabled: String(enabled), rollout_pct: String(rollout_pct) });
  const res = await apiClient<{ data: FlagImpactResponse }>(
    `/super-admin/flags/${encodeURIComponent(key)}/impact?${query.toString()}`
  );
  return res.data;
}

export async function createSuperAdminFlag(payload: CreateFlagPayload): Promise<void> {
  await apiClient('/super-admin/flags', { method: 'POST', body: JSON.stringify(payload) });
}

/** Sends only the fields that changed (never `key`, never null). */
export async function updateSuperAdminFlag(key: string, payload: UpdateFlagPayload): Promise<void> {
  await apiClient(`/super-admin/flags/${encodeURIComponent(key)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

// ============================================================================
// Billing overrides
// ============================================================================

export async function getSuperAdminBilling(
  workspaceId: string,
  options?: { signal?: AbortSignal }
): Promise<SuperAdminBillingDetail> {
  const res = await apiClient<{ data: SuperAdminBillingDetail }>(
    `/super-admin/billing/${encodeURIComponent(workspaceId)}`,
    { signal: options?.signal }
  );
  return res.data;
}

async function postOverride(path: string, body: unknown): Promise<OverrideResult> {
  const res = await apiClient<{ data?: { replayed?: boolean } }>(`/super-admin/billing/${path}`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return { replayed: res?.data?.replayed === true };
}

const ws = (id: string) => encodeURIComponent(id);

export const overrideRefund = (workspaceId: string, payload: RefundOverridePayload) =>
  postOverride(`${ws(workspaceId)}/refund`, payload);

export const overrideCompleteRefund = (
  workspaceId: string,
  overrideId: string,
  payload: StaffActionPayload
) => postOverride(`${ws(workspaceId)}/refunds/${encodeURIComponent(overrideId)}/complete`, payload);

export const overrideCredit = (workspaceId: string, payload: CreditOverridePayload) =>
  postOverride(`${ws(workspaceId)}/credit`, payload);

export const overrideExtendTrial = (workspaceId: string, payload: ExtendTrialOverridePayload) =>
  postOverride(`${ws(workspaceId)}/extend-trial`, payload);

export const overrideComp = (workspaceId: string, payload: CompOverridePayload) =>
  postOverride(`${ws(workspaceId)}/comp`, payload);
