import { apiClient } from './client';
import type { WriterAdvisorRequest } from './legal';

// Legal slice 3, AI Contract Review (API L3-B). Shapes are copied from the live captures in
// cofoundaz-api docs/fe-integration-guide-legal-contracts.md. Reads are open to founder, team
// member and legal advisor (the advisor sees only contracts linked to a request naming them);
// writes to founder and team member only.

interface Envelope<T> {
  data: T;
  meta?: unknown;
}

const enc = encodeURIComponent;
const unwrap = <T>(res: Envelope<T>): T => res.data;
const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

export type ContractSource = 'template' | 'upload' | 'library';
export type ContractStatus = 'open' | 'accepted' | 'archived';
export type ReviewStatus = 'queued' | 'running' | 'ready' | 'failed' | 'skipped_budget';
export type ReviewError = 'job_failed' | 'generation_failed' | 'over_budget' | 'output_truncated';
export type Severity = 'high' | 'caution' | 'fyi';
export type FindingCategory =
  | 'term'
  | 'termination'
  | 'payment'
  | 'liability'
  | 'indemnity'
  | 'ip'
  | 'confidentiality'
  | 'non_compete'
  | 'equity'
  | 'governing_law'
  | 'dispute'
  | 'missing_clause'
  | 'other';

export interface ReviewCounts {
  n: number;
  high: number;
  caution: number;
  fyi: number;
}

/** The summary shape: on the list, on create (`review`) and on re-run. */
export interface ReviewSummary {
  id: string;
  status: ReviewStatus;
  /** One of `ReviewError` when failed; kept as string so a new code never breaks the page. */
  error: string | null;
  /** Null until `ready`, then all four keys. */
  counts: ReviewCounts | null;
  /** Null for files, an integer for rich documents. */
  document_version: number | null;
  char_count: number;
  job_id: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface Finding {
  title: string;
  /** Exact quote after whitespace collapse; null for a missing clause or an unverified quote. */
  excerpt: string | null;
  category: FindingCategory | string;
  severity: Severity;
  clause_ref: string | null;
  explanation: string;
  suggested_action: string;
  excerpt_unverified: boolean;
}

/** The full shape: only on `GET /legal/contracts/{id}`. `findings` is `[]`, never null. */
export interface ReviewFull extends ReviewSummary {
  overview: string | null;
  governing_law: string | null;
  findings: Finding[];
  extracted_text: string;
  disclaimer: string;
}

export interface ContractTarget {
  kind: 'file' | 'document';
  id: string;
  name: string;
}

/** The newest e-signature request on the contract's PDF, read live from Documents (API L3-C). */
export interface ContractSignature {
  id: string;
  /** Documents' values: note `complete`, not `completed`. */
  status: 'awaiting' | 'complete' | 'cancelled' | string;
  file_id: string;
  requested_at: string;
  signed_at: string | null;
}

export interface Contract<R extends ReviewSummary = ReviewSummary> {
  id: string;
  title: string;
  counterparty: string | null;
  contract_type: string | null;
  source: ContractSource;
  template_key: string | null;
  status: ContractStatus;
  target: ContractTarget;
  /** The newest advisor request for this contract. */
  advisor_request_id: string | null;
  accepted_at: string | null;
  /** Null until a signature request exists on the contract's PDF. */
  signature?: ContractSignature | null;
  created_at: string;
  updated_at: string;
  /** Absent (not null) on the legal advisor's shape. */
  created_by?: string;
  accepted_by?: string | null;
  latest_review: R | null;
}

export type ContractDetail = Contract<ReviewFull>;

export interface CreateContractInput {
  file_id?: string;
  document_id?: string;
  title?: string;
  counterparty?: string;
  source?: 'upload' | 'library';
}

export interface CreateContractResult {
  contract: Contract;
  review: ReviewSummary;
  /** True when the same file or document version was already reviewed: nothing was spent. */
  deduplicated: boolean;
}

export interface RerunResult {
  review: ReviewSummary;
  deduplicated: boolean;
}

export interface ContractPatch {
  title?: string;
  /** `""` clears it. */
  counterparty?: string;
  status?: 'open' | 'archived';
}

export async function createContract(input: CreateContractInput): Promise<CreateContractResult> {
  return unwrap(await apiClient<Envelope<CreateContractResult>>('/legal/contracts', json('POST', input)));
}

export async function listContracts(includeArchived = false): Promise<Contract[]> {
  const qs = includeArchived ? '?include_archived=true' : '';
  return unwrap(await apiClient<Envelope<{ contracts: Contract[] }>>(`/legal/contracts${qs}`)).contracts;
}

export async function getContract(id: string): Promise<ContractDetail> {
  return unwrap(await apiClient<Envelope<ContractDetail>>(`/legal/contracts/${enc(id)}`));
}

export async function patchContract(id: string, patch: ContractPatch): Promise<Contract> {
  return unwrap(await apiClient<Envelope<Contract>>(`/legal/contracts/${enc(id)}`, json('PATCH', patch)));
}

export async function deleteContract(id: string): Promise<void> {
  await apiClient<Envelope<{ id: string; deleted: boolean }>>(`/legal/contracts/${enc(id)}`, { method: 'DELETE' });
}

export async function rerunReview(id: string): Promise<RerunResult> {
  return unwrap(await apiClient<Envelope<RerunResult>>(`/legal/contracts/${enc(id)}/reviews`, { method: 'POST' }));
}

export async function listReviews(id: string): Promise<ReviewSummary[]> {
  return unwrap(await apiClient<Envelope<{ reviews: ReviewSummary[] }>>(`/legal/contracts/${enc(id)}/reviews`)).reviews;
}

// ---------------------------------------------------------------- hand-offs (API L3-C)

export interface SendToAdvisorInput {
  advisor_user_id: string;
  /** 1 to 2,000 characters. The subject is set by the API: "Review: {title}". */
  note?: string;
}

export async function sendToAdvisor(id: string, input: SendToAdvisorInput): Promise<{ advisor_request: WriterAdvisorRequest; contract: Contract }> {
  return unwrap(
    await apiClient<Envelope<{ advisor_request: WriterAdvisorRequest; contract: Contract }>>(
      `/legal/contracts/${enc(id)}/send-to-advisor`,
      json('POST', input),
    ),
  );
}

export interface AcceptInput {
  /** Send only after the founder confirmed the high risk dialog. */
  acknowledge_high_risk?: boolean;
  /** Send only after the founder confirmed the not-reviewed dialog. */
  acknowledge_unreviewed?: boolean;
}

export interface AcceptResult {
  contract: Contract;
  /** Beside `contract`, not inside it. */
  file_id: string;
  file_scan_status: string;
  sign_path: string;
}

export async function acceptContract(id: string, input: AcceptInput = {}): Promise<AcceptResult> {
  return unwrap(await apiClient<Envelope<AcceptResult>>(`/legal/contracts/${enc(id)}/accept`, json('POST', input)));
}

/** Scan state of the PDF to sign (`scan_status` here, `file_scan_status` on accept). */
export async function getFileScanStatus(fileId: string): Promise<string> {
  return unwrap(await apiClient<Envelope<{ scan_status: string }>>(`/documents/files/${enc(fileId)}`)).scan_status;
}
