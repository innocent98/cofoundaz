import { apiClient, API_BASE } from './client';

// Super Admin danger zone client. Every shape is the one captured live in
// cofoundaz-api/docs/fe-integration-guide-admin-danger-zone.md (fixtures: test/fixtures/admin/admin_danger_zone/).

export type ApprovalAction = 'maintenance_enable' | 'global_signout';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'expired' | 'cancelled';

export interface DangerPerson {
  user_id: string;
  email: string;
  full_name: string | null;
}

export interface MaintenanceState {
  enabled: boolean;
  message: string | null;
  since: string | null;
}

export interface DangerZoneOverview {
  maintenance: MaintenanceState;
  last_global_signout_at: string | null;
  approval_ttl_minutes: number;
  eligible_approvers: DangerPerson[];
  pending_count: number;
}

export interface ApprovalRequest {
  id: string;
  action: ApprovalAction;
  status: ApprovalStatus;
  reason: string;
  message: string | null;
  requested_by: DangerPerson;
  designated_approver: DangerPerson | null;
  decided_by: DangerPerson | null;
  decided_at: string | null;
  decision_reason: string | null;
  outcome: Record<string, unknown> | null;
  expires_at: string;
  created_at: string;
}

export interface ApprovalList {
  requests: ApprovalRequest[];
  next_cursor: string | null;
}

export interface StepUp {
  reason: string;
  totp_code: string;
}

export interface RequestApprovalPayload extends StepUp {
  action: ApprovalAction;
  /** Only for maintenance_enable; omit when empty so the API uses its default text. */
  message?: string;
  /** Omit for "any other Super Admin". */
  approver_user_id?: string;
}

export async function getDangerZone(): Promise<DangerZoneOverview> {
  const res = await apiClient<{ data: DangerZoneOverview }>('/super-admin/danger-zone');
  return res.data;
}

export async function listApprovals(
  params: { status?: ApprovalStatus; cursor?: string | null; limit?: number } = {}
): Promise<ApprovalList> {
  const q = new URLSearchParams();
  if (params.status) q.set('status', params.status);
  if (params.cursor) q.set('cursor', params.cursor);
  q.set('limit', String(params.limit ?? 20));
  const res = await apiClient<{
    data: { requests: ApprovalRequest[] };
    meta?: { next_cursor?: string | null } | null;
  }>(`/super-admin/approvals?${q.toString()}`);
  return { requests: res.data?.requests ?? [], next_cursor: res.meta?.next_cursor ?? null };
}

export async function requestApproval(payload: RequestApprovalPayload): Promise<ApprovalRequest> {
  const body: RequestApprovalPayload = { ...payload };
  if (body.action !== 'maintenance_enable' || !body.message?.trim()) delete body.message;
  else body.message = body.message.trim();
  if (!body.approver_user_id) delete body.approver_user_id;
  const res = await apiClient<{ data: ApprovalRequest }>('/super-admin/approvals', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return res.data;
}

async function decide(id: string, verb: 'approve' | 'reject' | 'cancel', payload: StepUp): Promise<ApprovalRequest> {
  const res = await apiClient<{ data: ApprovalRequest }>(
    `/super-admin/approvals/${encodeURIComponent(id)}/${verb}`,
    { method: 'POST', body: JSON.stringify({ reason: payload.reason, totp_code: payload.totp_code }) }
  );
  return res.data;
}

export const approveRequest = (id: string, p: StepUp) => decide(id, 'approve', p);
export const rejectRequest = (id: string, p: StepUp) => decide(id, 'reject', p);
export const cancelRequest = (id: string, p: StepUp) => decide(id, 'cancel', p);

export async function disableMaintenance(payload: StepUp): Promise<MaintenanceState> {
  const res = await apiClient<{ data: { maintenance: MaintenanceState } }>('/super-admin/maintenance/disable', {
    method: 'POST',
    body: JSON.stringify({ reason: payload.reason, totp_code: payload.totp_code }),
  });
  return res.data.maintenance;
}

/** `GET /platform/status`: public, so a plain fetch (no token, no refresh, no sign-out on failure). */
export async function getPlatformStatus(signal?: AbortSignal): Promise<MaintenanceState | null> {
  try {
    const res = await fetch(`${API_BASE}/platform/status`, { signal, cache: 'no-store' });
    if (!res.ok) return null;
    const body = (await res.json()) as { data?: { maintenance?: MaintenanceState } };
    return body.data?.maintenance ?? null;
  } catch {
    return null;
  }
}

export function personLabel(p: DangerPerson | null | undefined): string {
  if (!p) return 'Any';
  return p.full_name?.trim() || p.email;
}
