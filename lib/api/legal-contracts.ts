import { apiClient } from './client';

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

export interface Contract<R extends ReviewSummary = ReviewSummary> {
  id: string;
  title: string;
  counterparty: string | null;
  contract_type: string | null;
  source: ContractSource;
  template_key: string | null;
  status: ContractStatus;
  target: ContractTarget;
  advisor_request_id: string | null;
  accepted_at: string | null;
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
