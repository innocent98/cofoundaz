import { describe, expect, it } from 'vitest';
import {
  BUDGET_COPY,
  NOT_CLEAN_COPY,
  ZERO_FINDINGS_COPY,
  contractFileProblem,
  createErrorMessage,
  footerLine,
  highlightSegments,
  isReviewableFile,
  reviewProblem,
  reviewStatusLabel,
} from './legal-review';

// Verbatim `extracted_text` from the API guide capture detail_ready_200.json (line breaks mid-clause).
const TEXT =
  'MUTUAL NON-DISCLOSURE AGREEMENT\nThis agreement is made between Placeholder Startup Ltd (the Company) and Example Partner\nInc (the Partner).\n1. Purpose. The parties will share information to evaluate a possible pilot.\n2. Term. The obligations in this agreement survive in perpetuity and may not be terminated\nby the Company.\n3. Remedies. The Company shall indemnify the Partner for all losses of any kind arising\nfrom any disclosure, without limit.\n4. Non-solicitation. The Company shall not hire any person who has worked with the Partner\nfor five years after this agreement ends.\n5. Governing law. This agreement is governed by the laws of England and Wales.';

describe('highlightSegments', () => {
  it('finds a quote across a line break and maps it back to the original text', () => {
    const findings = [
      { excerpt: 'The Company shall indemnify the Partner for all losses of any kind arising from any disclosure, without limit.' },
      { excerpt: 'The obligations in this agreement survive in perpetuity and may not be terminated by the Company.' },
      { excerpt: null }, // excerpt_unverified: never highlighted
      { excerpt: 'This agreement is governed by the laws of England and Wales.' },
    ];
    const segs = highlightSegments(TEXT, findings);
    expect(segs.map((s) => s.text).join('')).toBe(TEXT);
    const marked = segs.filter((s) => s.finding !== null);
    expect(marked.map((s) => s.finding)).toEqual([1, 0, 3]);
    expect(marked[1].text).toBe('The Company shall indemnify the Partner for all losses of any kind arising\nfrom any disclosure, without limit.');
    expect(marked[2].text).toBe('This agreement is governed by the laws of England and Wales.');
  });

  it('skips a quote that is not in the text and a later quote that overlaps an earlier one', () => {
    const segs = highlightSegments(TEXT, [
      { excerpt: 'Purpose. The parties will share information' },
      { excerpt: 'The parties will share information to evaluate' },
      { excerpt: 'A clause nobody wrote.' },
    ]);
    expect(segs.filter((s) => s.finding !== null).map((s) => s.finding)).toEqual([0]);
    expect(segs.map((s) => s.text).join('')).toBe(TEXT);
  });

  it('returns the whole text unmarked when nothing matches', () => {
    expect(highlightSegments('abc', [])).toEqual([{ text: 'abc', finding: null }]);
  });
});

describe('review copy', () => {
  it('builds the footer from the server counts, singular for one', () => {
    expect(footerLine({ n: 4, high: 1, caution: 2, fyi: 1 })).toBe('4 findings · 1 high risk.');
    expect(footerLine({ n: 1, high: 0, caution: 1, fyi: 0 })).toBe('1 finding · 0 high risk.');
  });

  it('never says safe, all clear or no risk, and has no em or en dashes', () => {
    expect(ZERO_FINDINGS_COPY).toMatch(/does not mean this contract is safe to sign/);
    for (const s of [ZERO_FINDINGS_COPY, BUDGET_COPY, NOT_CLEAN_COPY]) {
      expect(s).not.toMatch(/[–—]/);
      expect(s.toLowerCase()).not.toMatch(/all clear|no risk/);
    }
  });

  it('explains each failure and the skipped budget state', () => {
    expect(reviewProblem({ status: 'ready', error: null })).toBeNull();
    expect(reviewProblem({ status: 'failed', error: 'output_truncated' })).toMatch(/split the contract/);
    expect(reviewProblem({ status: 'failed', error: 'over_budget' })).toMatch(/allowance/);
    expect(reviewProblem({ status: 'failed', error: 'job_failed' })).toBe("The review didn't finish. Run it again.");
    expect(reviewProblem({ status: 'skipped_budget', error: 'over_budget' })).toMatch(/Run the review/);
  });

  it('labels a list row by its review state', () => {
    const base = { id: 'r', error: null, document_version: null, char_count: 1, job_id: 'j', created_at: '', reviewed_at: null };
    expect(reviewStatusLabel(null)).toBe('Not reviewed');
    expect(reviewStatusLabel({ ...base, status: 'queued', counts: null })).toBe('Reviewing');
    expect(reviewStatusLabel({ ...base, status: 'ready', counts: { n: 4, high: 1, caution: 2, fyi: 1 } })).toBe('4 findings · 1 high risk');
    expect(reviewStatusLabel({ ...base, status: 'failed', counts: null, error: 'job_failed' })).toBe('Review failed');
  });

  it('rewrites only the budget and not-clean errors', () => {
    expect(createErrorMessage('AI_BUDGET_EXHAUSTED', 'x')).toBe(BUDGET_COPY);
    expect(createErrorMessage('FILE_NOT_CLEAN', 'x')).toBe(NOT_CLEAN_COPY);
    expect(createErrorMessage('CONTRACT_TOO_LONG', 'API text')).toBe('API text');
  });
});

describe('file gates', () => {
  it('accepts PDF and DOCX only, under 15 MB, not empty', () => {
    expect(contractFileProblem({ name: 'NDA.PDF', size: 10 })).toBeNull();
    expect(contractFileProblem({ name: 'a.docx', size: 10 })).toBeNull();
    expect(contractFileProblem({ name: 'a.xlsx', size: 10 })).toBe('A contract review needs a PDF or a DOCX.');
    expect(contractFileProblem({ name: 'a.pdf', size: 0 })).toBe('That file is empty.');
    expect(contractFileProblem({ name: 'a.pdf', size: 15 * 1024 * 1024 + 1 })).toMatch(/15 MB/);
  });

  it('offers only clean PDF and DOCX files from Documents', () => {
    expect(isReviewableFile({ filename: 'a.pdf', scan_status: 'clean' })).toBe(true);
    expect(isReviewableFile({ filename: 'a.pdf', scan_status: 'pending' })).toBe(false);
    expect(isReviewableFile({ filename: 'a.png', scan_status: 'clean' })).toBe(false);
  });
});

describe('hand-off copy', () => {
  it('words the two accept confirms and the signature chip', async () => {
    const m = await import('./legal-review');
    expect(m.highRiskQuestion(1)).toBe('This contract has 1 high risk finding. Continue to signature anyway?');
    expect(m.highRiskQuestion(3)).toBe('This contract has 3 high risk findings. Continue to signature anyway?');
    expect(m.unreviewedBody(null)).toMatch(/has not been reviewed/);
    expect(m.unreviewedBody('running')).toMatch(/still running/);
    expect(m.safeSignPath('/documents/signatures?file=d0ad7ae9-f831-4ac3-9413-327fc6ef18a5')).toBe('/documents/signatures?file=d0ad7ae9-f831-4ac3-9413-327fc6ef18a5');
    expect(m.safeSignPath('//evil.example')).toBeNull();
    const fmt = () => '16 Dec 2026';
    expect(m.signatureChip({ status: 'awaiting', signed_at: null }, fmt)?.label).toBe('Awaiting signature');
    expect(m.signatureChip({ status: 'complete', signed_at: '2026-12-16T13:51:02Z' }, fmt)?.label).toBe('Signed 16 Dec 2026');
    expect(m.signatureChip({ status: 'cancelled', signed_at: null }, fmt)).toBeNull();
    expect(m.signatureChip(null, fmt)).toBeNull();
  });
});
