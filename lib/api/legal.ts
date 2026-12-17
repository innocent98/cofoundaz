import { accessTokenForRequest } from '@/lib/auth/session';
import { API_BASE, apiClient, ApiError } from './client';

// Legal & Compliance (BE module 13, slice 1). Shapes are copied from the live-captured
// guide cofoundaz-api/docs/fe-integration-guide-legal.md. Reads are open to founder,
// team_member and legal_advisor; writes to founder and team_member only. Money is integer
// minor units plus a currency code. Dates are ISO strings.

interface Envelope<T> {
  data: T;
  meta?: unknown;
}

const unwrap = <T>(res: Envelope<T>): T => res.data;
const json = (body: unknown): RequestInit['body'] => JSON.stringify(body);

// ---------------------------------------------------------------- errors

export interface LegalError {
  status: number;
  code: string | null;
  /** Message to show the user: the API's own text, falling back to `fallback`. */
  message: string;
  fieldErrors: Record<string, string>;
  forbidden: boolean;
  notFound: boolean;
}

export function toLegalError(err: unknown, fallback = 'Something went wrong. Try again.'): LegalError {
  if (err instanceof ApiError) {
    const body = (err.data ?? null) as {
      error?: { code?: string; message?: string; field_errors?: { field?: string; message?: string }[] };
    } | null;
    const apiErr = body && typeof body === 'object' ? body.error : undefined;
    const fieldErrors: Record<string, string> = {};
    for (const fe of apiErr?.field_errors ?? []) {
      if (fe?.message) fieldErrors[fe.field ?? ''] = fe.message;
    }
    let message = apiErr?.message || fallback;
    const emailUnverified = apiErr?.code === 'EMAIL_NOT_VERIFIED';
    if (err.status === 403 && !emailUnverified) message = "Your role can't do that in Legal.";
    if (err.status === 422 && !apiErr?.message) message = Object.values(fieldErrors)[0] ?? fallback;
    return {
      status: err.status,
      code: apiErr?.code ?? null,
      message,
      fieldErrors,
      forbidden: err.status === 403 && !emailUnverified,
      notFound: err.status === 404,
    };
  }
  return { status: 0, code: null, message: fallback, fieldErrors: {}, forbidden: false, notFound: false };
}

// ---------------------------------------------------------------- formation

export interface Jurisdiction {
  code: string;
  name: string;
}

export interface FormationStep {
  key: string;
  title: string;
  authority: string | null;
  est_days: number | null;
  est_cost_minor: number | null;
  est_cost_currency: string | null;
  completed: boolean;
  completed_at: string | null;
}

export interface FormationChecklist {
  jurisdiction: Jurisdiction;
  estimates: boolean;
  disclaimer: string;
  steps: FormationStep[];
}

export async function listJurisdictions(): Promise<Jurisdiction[]> {
  return unwrap(await apiClient<Envelope<{ jurisdictions: Jurisdiction[] }>>('/legal/formation/jurisdictions')).jurisdictions;
}

export async function getFormationChecklist(jurisdiction: string): Promise<FormationChecklist> {
  return unwrap(
    await apiClient<Envelope<FormationChecklist>>(`/legal/formation/checklist?jurisdiction=${encodeURIComponent(jurisdiction)}`),
  );
}

/** Desired state, not a delta: repeating a call is a no-op. Returns the whole checklist. */
export async function setFormationStep(stepKey: string, jurisdiction: string, completed: boolean): Promise<FormationChecklist> {
  return unwrap(
    await apiClient<Envelope<FormationChecklist>>(`/legal/formation/steps/${encodeURIComponent(stepKey)}`, {
      method: 'PATCH',
      body: json({ jurisdiction, completed }),
    }),
  );
}

// ---------------------------------------------------------------- IP assets

export type IpType = 'trademark' | 'patent' | 'copyright' | 'domain';
export type IpStoredStatus = 'drafting' | 'filed' | 'registered';
export type IpDerivedStatus = IpStoredStatus | 'expired';

export interface IpAsset {
  id: string;
  type: IpType;
  name: string;
  jurisdiction: string;
  status: IpStoredStatus;
  derived_status: IpDerivedStatus;
  renewal_on: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface IpAssetInput {
  type: IpType;
  name: string;
  jurisdiction: string;
  status: IpStoredStatus;
  renewal_on: string | null;
}

export async function listIpAssets(filters: { type?: IpType | ''; status?: IpStoredStatus | '' } = {}): Promise<IpAsset[]> {
  const q = new URLSearchParams();
  if (filters.type) q.set('type', filters.type);
  if (filters.status) q.set('status', filters.status);
  const qs = q.toString();
  return unwrap(await apiClient<Envelope<{ ip_assets: IpAsset[] }>>(`/legal/ip-assets${qs ? `?${qs}` : ''}`)).ip_assets;
}

export async function createIpAsset(input: IpAssetInput): Promise<IpAsset> {
  return unwrap(await apiClient<Envelope<IpAsset>>('/legal/ip-assets', { method: 'POST', body: json(input) }));
}

export async function updateIpAsset(id: string, patch: Partial<IpAssetInput>): Promise<IpAsset> {
  return unwrap(await apiClient<Envelope<IpAsset>>(`/legal/ip-assets/${id}`, { method: 'PATCH', body: json(patch) }));
}

export async function deleteIpAsset(id: string): Promise<void> {
  await apiClient<Envelope<{ deleted: boolean }>>(`/legal/ip-assets/${id}`, { method: 'DELETE' });
}

// ---------------------------------------------------------------- compliance

export type Recurrence = 'none' | 'monthly' | 'quarterly' | 'annually';
export type ComplianceStoredStatus = 'open' | 'done';
export type ComplianceDerivedStatus = 'upcoming' | 'due_soon' | 'overdue' | 'done';

export interface ComplianceItem {
  id: string;
  title: string;
  authority: string | null;
  due_on: string;
  status: ComplianceStoredStatus;
  derived_status: ComplianceDerivedStatus;
  done_at: string | null;
  proof_url: string | null;
  recurrence: Recurrence;
  previous_item_id: string | null;
  created_by: string | null;
  /** Send this one (L3-D). `owner` carries the same id plus what to display. */
  owner_id: string | null;
  owner: ComplianceOwner | null;
  /** Never absent: `[]` when none. */
  links: ComplianceLink[];
  created_at: string;
  updated_at: string;
}

/** `name` is the profile name or "A team member", never an email. `active: false` = left or changed role. */
export interface ComplianceOwner {
  id: string;
  name: string;
  active: boolean;
}

/**
 * A document or uploaded file attached to a filing. For a legal advisor every field but
 * `id`, `kind` and `created_at` is null: they see that a link exists, not what it is.
 */
export interface ComplianceLink {
  id: string;
  kind: 'document' | 'file';
  document_id: string | null;
  file_id: string | null;
  name: string | null;
  /** True while the document sits in the Documents bin; null for an advisor. */
  trashed: boolean | null;
  created_at: string;
}

export interface ComplianceInput {
  title: string;
  authority: string | null;
  due_on: string;
  recurrence: Recurrence;
  /** Optional: omit to leave the owner as is, null to clear. */
  owner_id?: string | null;
}

export interface ComplianceFilters {
  status?: ComplianceStoredStatus | '';
  date_from?: string;
  date_to?: string;
  /** One member's filings. There is no "me" shortcut: send the signed-in user's id. */
  owner_id?: string;
}

export async function listComplianceItems(filters: ComplianceFilters = {}): Promise<ComplianceItem[]> {
  const q = new URLSearchParams();
  if (filters.status) q.set('status', filters.status);
  if (filters.date_from) q.set('date_from', filters.date_from);
  if (filters.date_to) q.set('date_to', filters.date_to);
  if (filters.owner_id) q.set('owner_id', filters.owner_id);
  const qs = q.toString();
  return unwrap(await apiClient<Envelope<{ compliance_items: ComplianceItem[] }>>(`/legal/compliance-items${qs ? `?${qs}` : ''}`))
    .compliance_items;
}

export async function createComplianceItem(input: ComplianceInput): Promise<ComplianceItem> {
  return unwrap(await apiClient<Envelope<ComplianceItem>>('/legal/compliance-items', { method: 'POST', body: json(input) }));
}

export async function updateComplianceItem(
  id: string,
  patch: Partial<ComplianceInput> & { status?: ComplianceStoredStatus },
): Promise<ComplianceItem> {
  return unwrap(await apiClient<Envelope<ComplianceItem>>(`/legal/compliance-items/${id}`, { method: 'PATCH', body: json(patch) }));
}

/** Attach exactly one of a document or an uploaded file. Repeating a link is a no-op. Returns the whole item. */
export async function addComplianceLink(
  id: string,
  target: { document_id: string } | { file_id: string },
): Promise<ComplianceItem> {
  return unwrap(await apiClient<Envelope<ComplianceItem>>(`/legal/compliance-items/${id}/links`, { method: 'POST', body: json(target) }));
}

/** Remove one link (the document itself is untouched). Returns the whole item; an already gone link is a 404. */
export async function removeComplianceLink(id: string, linkId: string): Promise<ComplianceItem> {
  return unwrap(
    await apiClient<Envelope<ComplianceItem>>(`/legal/compliance-items/${id}/links/${linkId}`, { method: 'DELETE' }),
  );
}

export async function deleteComplianceItem(id: string): Promise<void> {
  await apiClient<Envelope<{ deleted: boolean }>>(`/legal/compliance-items/${id}`, { method: 'DELETE' });
}

export const PROOF_MAX_BYTES = 10 * 1024 * 1024;
export const PROOF_TYPES = ['image/png', 'image/jpeg', 'application/pdf'];

/** PNG, JPEG or PDF up to 10 MB. The server decides by the file's own bytes; this only saves a round trip. */
export function proofFileProblem(file: File): string | null {
  if (file.size > PROOF_MAX_BYTES) return 'Proof exceeds the 10 MB limit.';
  if (file.type && !PROOF_TYPES.includes(file.type)) return 'Proof must be a PNG, JPEG, or PDF.';
  return null;
}

export async function uploadComplianceProof(id: string, file: File): Promise<ComplianceItem> {
  const form = new FormData();
  form.append('file', file);
  return unwrap(await apiClient<Envelope<ComplianceItem>>(`/legal/compliance-items/${id}/proof`, { method: 'POST', body: form }));
}

/**
 * Fetches `path` (under the API base) with the bearer token, which a plain link cannot send,
 * and hands the browser a blob download named by Content-Disposition. Throws ApiError on a
 * non-2xx answer. Returns the file name used.
 */
async function downloadAuthed(path: string, fallbackName: string): Promise<string> {
  const token = await accessTokenForRequest();
  const workspaceId = typeof window !== 'undefined' ? localStorage.getItem('cf_workspace_id') : null;
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (workspaceId) headers['X-Workspace-Id'] = workspaceId;
  const res = await fetch(`${API_BASE}${path}`, { headers });
  if (!res.ok) {
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, res.statusText, data);
  }
  const cd = res.headers.get('Content-Disposition') ?? '';
  const name = /filename="?([^";]+)"?/i.exec(cd)?.[1] ?? fallbackName;
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
  return name;
}

/** 404 when there is no proof (or the file is gone). */
export function downloadComplianceProof(id: string): Promise<string> {
  return downloadAuthed(`/legal/compliance-items/${id}/proof`, 'proof-of-filing');
}

// ---------------------------------------------------------------- advisor requests (slice 2)
// Shapes copied from cofoundaz-api/docs/fe-integration-guide-legal-advisor-requests.md. One
// route, two shapes: founder and team member get the full one (user ids, comment_count), the
// named legal advisor gets a narrow one with no user id anywhere. Statuses are lowercase.

export type AdvisorRequestStatus = 'requested' | 'in_review' | 'returned' | 'cancelled';

export interface RequestAttachment {
  kind: 'document' | 'file';
  id: string;
  title: string;
}

export interface ReturnedFile {
  id: string;
  filename: string;
}

/** Founder and team member shape. `note` and `returned_*` are absent from the list rows. */
export interface WriterAdvisorRequest {
  id: string;
  subject: string;
  note?: string | null;
  status: AdvisorRequestStatus;
  comment_count: number;
  attachment: RequestAttachment;
  /** Set when the request came from Contract review (API L3-C); null after the contract is deleted. */
  contract_id?: string | null;
  advisor: { id: string; name: string };
  returned_file?: ReturnedFile | null;
  returned_at?: string | null;
  cancelled_at?: string | null;
  created_by: { id: string; name: string };
  created_at?: string;
  updated_at?: string;
}

/** Legal advisor shape: only their own requests, `requested_by` is a name only. */
export interface AdvisorSideRequest {
  id: string;
  subject: string;
  note: string | null;
  status: AdvisorRequestStatus;
  attachment: RequestAttachment;
  contract_id?: string | null;
  returned_file: ReturnedFile | null;
  returned_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
  requested_by: { name: string };
}

export type AdvisorRequest = WriterAdvisorRequest | AdvisorSideRequest;

export function isWriterRequest(r: AdvisorRequest): r is WriterAdvisorRequest {
  return 'advisor' in r;
}

export interface AdvisorRequestInput {
  subject: string;
  advisor_user_id: string;
  note?: string;
  document_id?: string;
  file_id?: string;
}

export async function listAdvisorRequests(status?: AdvisorRequestStatus | ''): Promise<AdvisorRequest[]> {
  const qs = status ? `?status=${encodeURIComponent(status)}` : '';
  return unwrap(await apiClient<Envelope<{ advisor_requests: AdvisorRequest[] }>>(`/legal/advisor-requests${qs}`)).advisor_requests;
}

export async function getAdvisorRequest(id: string): Promise<AdvisorRequest> {
  return unwrap(await apiClient<Envelope<AdvisorRequest>>(`/legal/advisor-requests/${encodeURIComponent(id)}`));
}

export async function createAdvisorRequest(input: AdvisorRequestInput): Promise<WriterAdvisorRequest> {
  return unwrap(await apiClient<Envelope<WriterAdvisorRequest>>('/legal/advisor-requests', { method: 'POST', body: json(input) }));
}

export async function cancelAdvisorRequest(id: string): Promise<WriterAdvisorRequest> {
  return unwrap(
    await apiClient<Envelope<WriterAdvisorRequest>>(`/legal/advisor-requests/${encodeURIComponent(id)}/cancel`, { method: 'POST' }),
  );
}

export interface RequestComment {
  id: string;
  body: string;
  /** The advisor's shape carries a name only; the founder's also carries the user id. */
  author: { id?: string; name: string };
  removed_by_moderation: boolean;
  created_at: string;
  edited_at: string | null;
  resolved_at: string | null;
  is_mine: boolean;
}

export const REQUEST_COMMENT_MAX = 5000;

export async function listRequestComments(id: string): Promise<RequestComment[]> {
  return unwrap(
    await apiClient<Envelope<{ comments: RequestComment[] }>>(`/legal/advisor-requests/${encodeURIComponent(id)}/comments`),
  ).comments;
}

/** The advisor's first comment moves the request to in_review server-side: refetch the request after. */
export async function addRequestComment(id: string, body: string): Promise<RequestComment> {
  return unwrap(
    await apiClient<Envelope<RequestComment>>(`/legal/advisor-requests/${encodeURIComponent(id)}/comments`, {
      method: 'POST',
      body: json({ body }),
    }),
  );
}

export const REVIEWED_DRAFT_MAX_BYTES = 15 * 1024 * 1024;
export const REVIEWED_DRAFT_ACCEPT = '.pdf,.docx,.xlsx,.pptx,.png,.jpg,.jpeg,.txt,.csv,.md';
const REVIEWED_DRAFT_EXT = REVIEWED_DRAFT_ACCEPT.split(',');

/** Same allowlist and 15 MB cap as Documents. The server decides by the file's own bytes; this only saves a round trip. */
export function reviewedDraftProblem(file: File): string | null {
  if (file.size === 0) return 'That file is empty.';
  if (file.size > REVIEWED_DRAFT_MAX_BYTES) return 'The reviewed draft exceeds the 15 MB limit.';
  const name = file.name.toLowerCase();
  if (!REVIEWED_DRAFT_EXT.some((ext) => name.endsWith(ext))) {
    return 'Use a PDF, Word, Excel, PowerPoint, PNG, JPEG, text, CSV or Markdown file.';
  }
  return null;
}

/** The named advisor only (a founder gets 403). Returns the request, now `returned`. */
export async function uploadReviewedDraft(id: string, file: File): Promise<AdvisorSideRequest> {
  const form = new FormData();
  form.append('file', file);
  return unwrap(
    await apiClient<Envelope<AdvisorSideRequest>>(`/legal/advisor-requests/${encodeURIComponent(id)}/reviewed-draft`, {
      method: 'POST',
      body: form,
    }),
  );
}

/** Downloads the attached document (a rich document comes back as a PDF). 404 means "not available". */
export function downloadRequestDocument(id: string): Promise<string> {
  return downloadAuthed(`/legal/advisor-requests/${encodeURIComponent(id)}/document`, 'document');
}

// ---------------------------------------------------------------- entity card (L3-D)

export interface LegalEntity {
  jurisdiction: string;
  jurisdiction_name: string;
  entity_type: string;
  entity_type_label: string;
  name: string;
  reg_no: string | null;
  formed_on: string | null;
  updated_at: string;
}

export interface LegalEntityOptions {
  jurisdictions: { code: string; name: string }[];
  entity_types: { code: string; label: string }[];
}

/** `entity` is null (present) until the first save; `options` is always there, so neither list is hard-coded. */
export interface LegalEntityState {
  entity: LegalEntity | null;
  options: LegalEntityOptions;
}

/** PUT replaces the whole card: an optional field left out is cleared, so always send all five. */
export interface LegalEntityInput {
  jurisdiction: string;
  entity_type: string;
  name: string;
  reg_no: string | null;
  formed_on: string | null;
}

export async function getLegalEntity(): Promise<LegalEntityState> {
  return unwrap(await apiClient<Envelope<LegalEntityState>>('/legal/entity'));
}

export async function saveLegalEntity(input: LegalEntityInput): Promise<LegalEntityState> {
  return unwrap(await apiClient<Envelope<LegalEntityState>>('/legal/entity', { method: 'PUT', body: json(input) }));
}
