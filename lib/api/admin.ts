import { apiClient, ApiError } from './client';

// ============================================================================
// Types (matching captured API payloads in admin_staff/ and admin_users/)
// ============================================================================

export interface AdminMeResponse {
  user_id: string;
  email: string;
  role: 'super_admin' | 'admin';
  scopes: string[];
}

export interface DashboardKpisResponse {
  total_workspaces: {
    value: number;
    new_in_window: number;
  };
  activation_rate: {
    percent: number | null;
    previous_percent: number | null;
  };
  paid_conversion: {
    percent: number | null;
    previous_percent: number | null;
  };
  mrr: {
    minor: number;
    currency?: string;
  };
  signups_series: Array<{
    date: string;
    signups: number;
    activations: number;
  }>;
}

export interface AdminWorkspaceRow {
  id: string;
  name: string;
  owner_name: string | null;
  owner_email: string | null;
  stage: string | null;
  seats: number;
  members: number;
  plan_key: string | null;
  billing_status?: string | null;
  health_score: number | null;
  country: string | null;
  last_active_at: string | null;
  created_at: string;
}

export interface AdminWorkspacesResponse {
  workspaces: AdminWorkspaceRow[];
  next_cursor: string | null;
}

export interface AdminWorkspaceMember {
  user_id: string;
  full_name: string | null;
  email: string;
  role: string;
  status: string;
  joined_at: string | null;
}

export interface AdminWorkspaceIntegration {
  provider: string;
  status: string;
}

export interface AdminWorkspaceSubscription {
  plan_key: string;
  plan_name: string;
  status: string;
  interval: string;
  current_period_end: string | null;
  trial_ends_at: string | null;
  comped?: boolean;
  cancel_at_period_end: boolean;
  grace_ends_at: string | null;
}

export interface AdminWorkspaceUsage {
  ai_credits_30d: number;
  ai_credits_limit: number | null;
  seats_used: number;
  seats_limit: number | null;
  storage_mb: number;
  storage_limit_mb: number | null;
}

export interface AdminWorkspaceDetail {
  id: string;
  name: string;
  industry: string | null;
  owner_email: string | null;
  onboarding_completed_at: string | null;
  stage: string | null;
  country: string | null;
  health_score: number | null;
  health_band: string | null;
  members: AdminWorkspaceMember[];
  subscription: AdminWorkspaceSubscription | null;
  usage: AdminWorkspaceUsage;
  integrations: AdminWorkspaceIntegration[];
  created_at: string;
}

export interface AdminUserPrimaryWorkspace {
  workspace_id: string;
  workspace_name: string;
  role: string;
  plan_key: string | null;
  billing_status: string | null;
}

export interface AdminUserRow {
  id: string;
  full_name: string | null;
  email: string;
  status: 'active' | 'disabled' | 'pending_verification' | string;
  email_verified: boolean;
  activity: 'active' | 'dormant' | string;
  workspace_count: number;
  primary_workspace: AdminUserPrimaryWorkspace | null;
  created_at: string;
  last_login_at: string | null;
}

export interface AdminUsersResponse {
  users: AdminUserRow[];
  next_cursor: string | null;
}

export interface AdminUserSession {
  id: string;
  ip: string | null;
  user_agent: string | null;
  signed_in_at: string;
  expires_at: string;
  revoked_at: string | null;
}

export interface AdminUserWorkspaceMembership {
  workspace_id: string;
  name: string;
  role: string;
  membership_status: string;
  plan_key: string | null;
  billing_status: string | null;
  trial_ends_at: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
}

export interface AdminUserDetail {
  id: string;
  full_name: string | null;
  email: string;
  role_title: string | null;
  country: string | null;
  phone: string | null;
  status: 'active' | 'disabled' | 'pending_verification' | string;
  email_verified: boolean;
  two_factor: boolean;
  activity: 'active' | 'dormant' | string;
  is_staff: boolean;
  workspaces: AdminUserWorkspaceMembership[];
  sessions: AdminUserSession[];
  can: {
    suspend: boolean;
    unsuspend: boolean;
    reset_password: boolean;
    resend_verification: boolean;
  };
  created_at: string;
  last_login_at: string | null;
}

export interface StaffActionPayload {
  reason: string;
  totp_code: string;
}

// ============================================================================
// Helpers
// ============================================================================

/**
 * Super Admin has scopes: [] and passes every scope check.
 * Admins require the specific scope to be present.
 */
export function hasAdminScope(me: AdminMeResponse | null, requiredScope: string): boolean {
  if (!me) return false;
  if (me.role === 'super_admin') return true;
  return Array.isArray(me.scopes) && me.scopes.includes(requiredScope);
}

/**
 * True only when the error is the hidden staff-guard 404 (e.g. `{"detail":"Not Found"}`
 * with no error envelope `error.code`). Enveloped 404s like `USER_NOT_FOUND` or
 * `WORKSPACE_NOT_FOUND` return false so the caller stays in the console and shows
 * the API's message instead of redirecting.
 */
export function isHidden404(err: unknown): boolean {
  if (!(err instanceof ApiError) || err.status !== 404) {
    return false;
  }
  const data = err.data as { error?: { code?: unknown } } | null | undefined;
  const code = data?.error?.code;
  return typeof code !== 'string' || code.trim().length === 0;
}

// ============================================================================
// API Calls
// ============================================================================

/**
 * Staff probe: GET /admin/me
 * 200 = staff. 404 = not staff (hidden 404 without error envelope).
 */
export async function getAdminMe(): Promise<AdminMeResponse> {
  const res = await apiClient<{ data: AdminMeResponse }>('/admin/me');
  return res.data;
}

/**
 * Dashboard KPIs: GET /admin/dashboard/kpis
 */
export async function getAdminKpis(): Promise<DashboardKpisResponse> {
  const res = await apiClient<{ data: DashboardKpisResponse }>('/admin/dashboard/kpis');
  return res.data;
}

/**
 * Workspaces list: GET /admin/workspaces
 */
export async function getAdminWorkspaces(
  params: {
    query?: string;
    stage?: string;
    billing_status?: string;
    cursor?: string;
    limit?: number;
  } = {},
  options?: { signal?: AbortSignal }
): Promise<AdminWorkspacesResponse> {
  const query = new URLSearchParams();
  if (params.query?.trim()) query.set('query', params.query.trim());
  if (params.stage && params.stage !== 'all') query.set('stage', params.stage);
  if (params.billing_status && params.billing_status !== 'all') {
    query.set('billing_status', params.billing_status);
  }
  if (params.cursor) query.set('cursor', params.cursor);
  if (params.limit) query.set('limit', String(params.limit));

  const qs = query.toString();
  const endpoint = qs ? `/admin/workspaces?${qs}` : '/admin/workspaces';

  const res = options?.signal
    ? await apiClient<{
        data: { workspaces: AdminWorkspaceRow[] };
        meta: { next_cursor: string | null };
      }>(endpoint, { signal: options.signal })
    : await apiClient<{
        data: { workspaces: AdminWorkspaceRow[] };
        meta: { next_cursor: string | null };
      }>(endpoint);

  return {
    workspaces: res.data.workspaces,
    next_cursor: res.meta.next_cursor,
  };
}

/**
 * Workspace detail: GET /admin/workspaces/{id}
 */
export async function getAdminWorkspace(
  id: string,
  options?: { signal?: AbortSignal }
): Promise<AdminWorkspaceDetail> {
  const endpoint = `/admin/workspaces/${encodeURIComponent(id)}`;
  const res = options?.signal
    ? await apiClient<{ data: AdminWorkspaceDetail }>(endpoint, { signal: options.signal })
    : await apiClient<{ data: AdminWorkspaceDetail }>(endpoint);
  return res.data;
}

/**
 * Users list: GET /admin/users
 */
export async function getAdminUsers(
  params: {
    query?: string;
    billing_status?: string;
    activity?: string;
    cursor?: string;
    limit?: number;
  } = {},
  options?: { signal?: AbortSignal }
): Promise<AdminUsersResponse> {
  const query = new URLSearchParams();
  if (params.query?.trim()) query.set('query', params.query.trim());
  if (params.billing_status && params.billing_status !== 'all') {
    query.set('billing_status', params.billing_status);
  }
  if (params.activity && params.activity !== 'all') query.set('activity', params.activity);
  if (params.cursor) query.set('cursor', params.cursor);
  if (params.limit) query.set('limit', String(params.limit));

  const qs = query.toString();
  const endpoint = qs ? `/admin/users?${qs}` : '/admin/users';

  const res = options?.signal
    ? await apiClient<{
        data: { users: AdminUserRow[] };
        meta: { next_cursor: string | null };
      }>(endpoint, { signal: options.signal })
    : await apiClient<{
        data: { users: AdminUserRow[] };
        meta: { next_cursor: string | null };
      }>(endpoint);

  return {
    users: res.data.users,
    next_cursor: res.meta.next_cursor,
  };
}

/**
 * User detail: GET /admin/users/{id}
 */
export async function getAdminUser(
  id: string,
  options?: { signal?: AbortSignal }
): Promise<AdminUserDetail> {
  const endpoint = `/admin/users/${encodeURIComponent(id)}`;
  const res = options?.signal
    ? await apiClient<{ data: AdminUserDetail }>(endpoint, { signal: options.signal })
    : await apiClient<{ data: AdminUserDetail }>(endpoint);
  return res.data;
}

/**
 * Suspend user: POST /admin/users/{id}/suspend
 */
export async function suspendUser(id: string, payload: StaffActionPayload): Promise<void> {
  await apiClient(`/admin/users/${encodeURIComponent(id)}/suspend`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/**
 * Unsuspend user: POST /admin/users/{id}/unsuspend
 */
export async function unsuspendUser(id: string, payload: StaffActionPayload): Promise<void> {
  await apiClient(`/admin/users/${encodeURIComponent(id)}/unsuspend`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/**
 * Send password reset link: POST /admin/users/{id}/reset-password
 */
export async function sendUserPasswordReset(id: string, payload: StaffActionPayload): Promise<void> {
  await apiClient(`/admin/users/${encodeURIComponent(id)}/reset-password`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/**
 * Resend verification email: POST /admin/users/{id}/resend-verification
 */
export async function resendUserVerification(id: string, payload: StaffActionPayload): Promise<void> {
  await apiClient(`/admin/users/${encodeURIComponent(id)}/resend-verification`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export * from './admin-super';
export { ApiError };
