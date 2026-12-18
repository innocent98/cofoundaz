import type { ContractSource, Finding, ReviewCounts, ReviewStatus, ReviewSummary, Severity } from '@/lib/api/legal-contracts';

// Display helpers for AI Contract Review (Legal slice 3). Copy follows the design §7 and the
// API guide; no em or en dashes anywhere, and never "safe", "all clear" or "no risk".

export const ZERO_FINDINGS_COPY =
  'No issues flagged. That does not mean this contract is safe to sign: the review only covers what it can read, and it is not a lawyer.';
export const RUNNING_COPY = 'Reading the contract. This usually takes under a minute.';
export const STILL_WORKING_COPY = 'Still working. We will notify you when it is done.';
export const NOT_CLEAN_COPY = 'Still checking this file for viruses. Try again in a moment.';
export const BUDGET_COPY = "There isn't enough AI allowance left today to review this contract. Try again tomorrow.";
export const UNVERIFIED_COPY = 'We could not find this text in the contract.';
export const DELETE_COPY = 'This removes the review. The file stays in Documents.';

/** Poll every 2 s for up to 90 s (design §10, guide §5). */
export const POLL_MS = 2000;
export const POLL_LIMIT_MS = 90_000;

export const SEVERITY_LABEL: Record<Severity, string> = { high: 'High risk', caution: 'Caution', fyi: 'FYI' };
export const SEVERITY_CHIP: Record<Severity, string> = {
  high: 'bg-danger-50 text-danger-700 border-danger-200',
  caution: 'bg-warning-50 text-warning-800 border-warning-100',
  fyi: 'bg-neutral-100 text-neutral-700 border-neutral-200',
};
/** Highlight colour in the text pane, by severity. */
export const SEVERITY_MARK: Record<Severity, string> = {
  high: 'bg-danger-100 ring-1 ring-danger-200',
  caution: 'bg-warning-100 ring-1 ring-warning-500/40',
  fyi: 'bg-neutral-200 ring-1 ring-neutral-300',
};

const CATEGORY_LABEL: Record<string, string> = {
  term: 'Term',
  termination: 'Termination',
  payment: 'Payment',
  liability: 'Liability',
  indemnity: 'Indemnity',
  ip: 'Intellectual property',
  confidentiality: 'Confidentiality',
  non_compete: 'Non-compete',
  equity: 'Equity',
  governing_law: 'Governing law',
  dispute: 'Disputes',
  missing_clause: 'Missing clause',
  other: 'Other',
};

export function categoryLabel(category: string): string {
  return CATEGORY_LABEL[category] ?? 'Other';
}

export const SOURCE_LABEL: Record<ContractSource, string> = {
  upload: 'Uploaded',
  library: 'From Documents',
  template: 'From a template',
};

const CONTRACT_TYPE_LABEL: Record<string, string> = {
  nda: 'NDA',
  employment: 'Employment',
  contractor: 'Contractor',
  safe: 'SAFE',
  convertible_note: 'Convertible note',
  commercial: 'Commercial',
  ip_assignment: 'IP assignment',
  founder: 'Founder agreement',
  other: 'Other',
};

export function contractTypeLabel(type: string | null): string | null {
  if (!type) return null;
  return CONTRACT_TYPE_LABEL[type] ?? null;
}

/** "4 findings · 1 high risk." from the server's counts (never recounted here). */
export function footerLine(counts: ReviewCounts): string {
  return `${counts.n} ${counts.n === 1 ? 'finding' : 'findings'} · ${counts.high} high risk.`;
}

export function isPending(status: ReviewStatus | undefined | null): boolean {
  return status === 'queued' || status === 'running';
}

/** What a failed or skipped review says, and whether "Run review" is offered. */
export function reviewProblem(review: Pick<ReviewSummary, 'status' | 'error'>): string | null {
  if (review.status === 'skipped_budget') {
    return "This draft was created without a review because today's AI allowance ran low. Run the review when you are ready.";
  }
  if (review.status !== 'failed') return null;
  switch (review.error) {
    case 'over_budget':
      return "Today's AI allowance ran out before this review could finish. Try again tomorrow.";
    case 'output_truncated':
      return 'This contract produced more findings than we can return in one review. Try again, or split the contract.';
    default:
      return "The review didn't finish. Run it again.";
  }
}

/** Short status for a list row. */
export function reviewStatusLabel(review: ReviewSummary | null): string {
  if (!review) return 'Not reviewed';
  switch (review.status) {
    case 'queued':
    case 'running':
      return 'Reviewing';
    case 'ready':
      return review.counts ? footerLine(review.counts).replace(/\.$/, '') : 'Reviewed';
    case 'skipped_budget':
      return 'Not reviewed yet';
    default:
      return 'Review failed';
  }
}

/** Create and re-run errors: the API's message, except the two the design rewrites. */
export function createErrorMessage(code: string | null, apiMessage: string): string {
  if (code === 'AI_BUDGET_EXHAUSTED') return BUDGET_COPY;
  if (code === 'FILE_NOT_CLEAN') return NOT_CLEAN_COPY;
  return apiMessage;
}

// ---------------------------------------------------------------- highlighting

export interface TextSegment {
  text: string;
  /** Index into `findings` when this segment is a highlighted quote. */
  finding: number | null;
}

const isWs = (ch: string) => /\s/.test(ch);

/**
 * Collapse whitespace runs to single spaces and remember, for every kept character, where it
 * sat in the original. Leading and trailing whitespace is dropped.
 */
function collapse(text: string): { flat: string; map: number[] } {
  let flat = '';
  const map: number[] = [];
  let pendingSpace = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (isWs(ch)) {
      if (flat.length > 0) pendingSpace = true;
      continue;
    }
    if (pendingSpace) {
      flat += ' ';
      map.push(i - 1);
      pendingSpace = false;
    }
    flat += ch;
    map.push(i);
  }
  return { flat, map };
}

const collapseQuote = (s: string) => s.replace(/\s+/g, ' ').trim();

/**
 * Split the contract text into plain and highlighted segments. The API's excerpt is an exact
 * quote after whitespace collapse (guide §6), so search the collapsed text and map back. Only
 * findings with a non-null excerpt are highlighted; an overlap with an earlier (more serious)
 * finding is skipped, never merged.
 */
export function highlightSegments(text: string, findings: Pick<Finding, 'excerpt'>[]): TextSegment[] {
  const { flat, map } = collapse(text);
  const ranges: { start: number; end: number; finding: number }[] = [];
  findings.forEach((f, idx) => {
    if (!f.excerpt) return;
    const quote = collapseQuote(f.excerpt);
    if (!quote) return;
    const at = flat.indexOf(quote);
    if (at < 0) return;
    const start = map[at];
    const end = map[at + quote.length - 1] + 1;
    if (ranges.some((r) => start < r.end && end > r.start)) return;
    ranges.push({ start, end, finding: idx });
  });
  ranges.sort((a, b) => a.start - b.start);
  const out: TextSegment[] = [];
  let cursor = 0;
  for (const r of ranges) {
    if (r.start > cursor) out.push({ text: text.slice(cursor, r.start), finding: null });
    out.push({ text: text.slice(r.start, r.end), finding: r.finding });
    cursor = r.end;
  }
  if (cursor < text.length) out.push({ text: text.slice(cursor), finding: null });
  return out;
}

/** Client-side gate before upload: PDF or DOCX, 15 MB, not empty. The server decides by bytes. */
export const CONTRACT_ACCEPT = '.pdf,.docx';
export const CONTRACT_MAX_BYTES = 15 * 1024 * 1024;
export function contractFileProblem(file: { name: string; size: number }): string | null {
  const name = file.name.toLowerCase();
  if (!name.endsWith('.pdf') && !name.endsWith('.docx')) return 'A contract review needs a PDF or a DOCX.';
  if (file.size === 0) return 'That file is empty.';
  if (file.size > CONTRACT_MAX_BYTES) return 'That file is over the 15 MB limit.';
  return null;
}

/** Files from Documents that a review can read: PDF or DOCX that passed the virus scan. */
export function isReviewableFile(f: { filename: string; scan_status: string }): boolean {
  const name = f.filename.toLowerCase();
  return f.scan_status === 'clean' && (name.endsWith('.pdf') || name.endsWith('.docx'));
}

// ---------------------------------------------------------------- hand-offs (FE L3-3)

export const SEND_TO_ADVISOR_NOTE = 'Your advisor will also see the AI review of this contract.';
export const PREPARING_PDF_COPY = 'Preparing the PDF for signing';
export const SCAN_POLL_MS = 2000;
export const SCAN_POLL_LIMIT_MS = 30_000;

/** "This contract has 1 high risk finding. Continue to signature anyway?" (design §7, D-LEG-27). */
export function highRiskQuestion(high: number): string {
  return `This contract has ${high} high risk ${high === 1 ? 'finding' : 'findings'}. Continue to signature anyway?`;
}
export const HIGH_RISK_CHECKBOX = 'I have read the high risk findings';

/** The second, separate confirm: the text to be signed has no finished review (D-LEG-27). */
export function unreviewedBody(reviewStatus: string | null): string {
  if (reviewStatus === 'queued' || reviewStatus === 'running') {
    return 'The review of this version is still running. You can wait for it, or continue to signature without it.';
  }
  if (reviewStatus === 'failed') return 'The review of this version did not finish. Run it again, or continue to signature without it.';
  if (reviewStatus === 'skipped_budget') {
    return "This version was not reviewed because today's AI allowance ran low. Run the review, or continue to signature without it.";
  }
  return 'This version has not been reviewed. Run the review, or continue to signature without it.';
}
export const UNREVIEWED_QUESTION = 'This version has not been reviewed. Continue to signature anyway?';

/** `sign_path` comes from the API; only ever route to the Documents signatures page. */
export function safeSignPath(path: string | null | undefined): string | null {
  return path && /^\/documents\/signatures\?file=[0-9a-zA-Z-]+$/.test(path) ? path : null;
}

/** Chip for the signed state read from Documents: awaiting, complete; cancelled hides it. */
export function signatureChip(
  sig: { status: string; signed_at: string | null } | null | undefined,
  format: (iso: string) => string,
): { label: string; className: string } | null {
  if (!sig) return null;
  if (sig.status === 'awaiting') return { label: 'Awaiting signature', className: 'bg-warning-50 text-warning-800 border-warning-100' };
  if (sig.status === 'complete') {
    return { label: sig.signed_at ? `Signed ${format(sig.signed_at)}` : 'Signed', className: 'bg-success-50 text-success-700 border-success-100' };
  }
  return null;
}
