import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { ApiError } from '@/lib/api/client';
import type { Contract, ContractDetail, ReviewFull } from '@/lib/api/legal-contracts';

const ws = vi.hoisted(() => ({ role: 'founder' as string }));
const api = vi.hoisted(() => ({
  listContracts: vi.fn(),
  getContract: vi.fn(),
  createContract: vi.fn(),
  patchContract: vi.fn(),
  deleteContract: vi.fn(),
  rerunReview: vi.fn(),
  listReviews: vi.fn(),
}));
const docs = vi.hoisted(() => ({ uploadFile: vi.fn(), listDocuments: vi.fn(), listFiles: vi.fn() }));
const toast = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({ useParams: () => ({ id: 'c1' }), useRouter: () => ({ push }) }));
vi.mock('@/components/workspace-context', () => ({ useWorkspace: () => ({ role: ws.role, loading: false }) }));
vi.mock('../ToastContext', () => ({ useToast: () => ({ triggerToast: toast }) }));
vi.mock('@/lib/api/legal-contracts', async (orig) => ({ ...(await orig<object>()), ...api }));
vi.mock('@/lib/api/documents', async (orig) => ({ ...(await orig<object>()), ...docs }));

import ListPage from './page';
import DetailPage from './[id]/page';

const DISCLAIMER =
  'This is AI-assisted guidance, not legal advice. Cofoundaz is not a law firm, and this review can miss things. For anything non-standard, involve a licensed lawyer before you sign.';
const TEXT = '1. Purpose. Pilot.\n3. Remedies. The Company shall indemnify the Partner\nwithout limit.';

const summary = { id: 'rv1', error: null, document_version: null, char_count: 80, job_id: 'j1', created_at: '2026-12-16T11:24:06Z', reviewed_at: null };
const contract = (over: Partial<Contract> = {}): Contract => ({
  id: 'c1', title: 'partner-nda', counterparty: 'Example Partner Inc', contract_type: 'nda', source: 'upload', template_key: null,
  status: 'open', target: { kind: 'file', id: 'f1', name: 'partner-nda.pdf' }, advisor_request_id: null, accepted_at: null,
  created_at: '2026-12-16T11:24:06Z', updated_at: '2026-12-16T11:24:06Z', created_by: 'u1', accepted_by: null,
  latest_review: { ...summary, status: 'ready', counts: { n: 2, high: 1, caution: 0, fyi: 1 } },
  ...over,
});
const full = (over: Partial<ReviewFull> = {}): ReviewFull => ({
  ...summary, status: 'ready', counts: { n: 2, high: 1, caution: 0, fyi: 1 }, reviewed_at: '2026-12-16T11:24:07Z',
  overview: 'A mutual NDA for a pilot.', governing_law: 'England and Wales', extracted_text: TEXT, disclaimer: DISCLAIMER,
  findings: [
    { title: 'Uncapped indemnity', excerpt: 'The Company shall indemnify the Partner without limit.', category: 'indemnity', severity: 'high',
      clause_ref: 'Clause 3', explanation: 'You pay every loss.', suggested_action: 'Cap it.', excerpt_unverified: false },
    { title: 'Invented quote', excerpt: null, category: 'other', severity: 'fyi', clause_ref: null, explanation: 'Not there.',
      suggested_action: 'Check.', excerpt_unverified: true },
  ],
  ...over,
});
const detail = (review: ReviewFull | null = full(), over: Partial<ContractDetail> = {}): ContractDetail =>
  ({ ...contract(), latest_review: review, ...over }) as ContractDetail;

const apiError = (status: number, code: string, message: string) => new ApiError(status, 'x', { error: { code, message, field_errors: [] } });

beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  ws.role = 'founder';
  api.listReviews.mockResolvedValue([]);
  docs.listDocuments.mockResolvedValue([]);
  docs.listFiles.mockResolvedValue([]);
});

describe('Contract review list', () => {
  it('shows the PRD empty state with a Review a contract CTA for writers', async () => {
    api.listContracts.mockResolvedValue([]);
    render(<ListPage />);
    expect(await screen.findByText('Never sign blind again.')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Review a contract' }).length).toBe(2);
  });

  it('lists contracts with the footer counts and links to the review', async () => {
    api.listContracts.mockResolvedValue([contract()]);
    render(<ListPage />);
    const cards = await screen.findByRole('list', { name: 'Contracts' });
    expect(cards).toHaveTextContent('2 findings · 1 high risk');
    expect(cards).toHaveTextContent('Example Partner Inc');
    expect(within(cards).getByRole('link', { name: 'partner-nda' })).toHaveAttribute('href', '/legal/review/c1');
  });

  it('re-lists with archived ones when asked', async () => {
    api.listContracts.mockResolvedValue([]);
    render(<ListPage />);
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Show archived' }));
    await waitFor(() => expect(api.listContracts).toHaveBeenLastCalledWith(true));
  });

  it('gives the advisor no write controls and their own empty state', async () => {
    ws.role = 'legal_advisor';
    api.listContracts.mockResolvedValue([]);
    render(<ListPage />);
    expect(await screen.findByText('Nothing to review yet')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Review a contract' })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('shows the role block on a 403', async () => {
    ws.role = 'mentor';
    api.listContracts.mockRejectedValue(apiError(403, 'FORBIDDEN', "You don't have permission to do that."));
    render(<ListPage />);
    expect(await screen.findByText('Not available for your role')).toBeInTheDocument();
  });

  it('uploads, creates the contract and opens its review', async () => {
    api.listContracts.mockResolvedValue([]);
    docs.uploadFile.mockResolvedValue({ id: 'f9', scan_status: 'clean' });
    api.createContract.mockResolvedValue({ contract: contract({ id: 'c9' }), review: summary, deduplicated: false });
    render(<ListPage />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Review a contract' }))[0]);
    const input = screen.getByLabelText('Contract file');
    fireEvent.change(input, { target: { files: [new File(['%PDF'], 'nda.pdf', { type: 'application/pdf' })] } });
    fireEvent.change(screen.getByLabelText('Other party (optional)'), { target: { value: 'Acme' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start review' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/legal/review/c9'));
    expect(api.createContract).toHaveBeenCalledWith({ file_id: 'f9', source: 'upload', counterparty: 'Acme' });
  });

  it('refuses a non-contract file before uploading and shows the API refusal after', async () => {
    api.listContracts.mockResolvedValue([]);
    render(<ListPage />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Review a contract' }))[0]);
    fireEvent.change(screen.getByLabelText('Contract file'), { target: { files: [new File(['x'], 'sheet.xlsx')] } });
    expect(screen.getByText('A contract review needs a PDF or a DOCX.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Contract file'), { target: { files: [new File(['x'], 'scan.pdf')] } });
    docs.uploadFile.mockResolvedValue({ id: 'f2' });
    const msg = 'We could not read any text in this PDF. It may be a scan. Upload the original PDF or a DOCX.';
    api.createContract.mockRejectedValue(apiError(422, 'CONTRACT_NO_TEXT', msg));
    fireEvent.click(screen.getByRole('button', { name: 'Start review' }));
    expect(await screen.findByText(msg)).toBeInTheDocument();
    expect(docs.uploadFile).toHaveBeenCalledTimes(1);
  });

  it('shows the budget copy on 429 AI_BUDGET_EXHAUSTED', async () => {
    api.listContracts.mockResolvedValue([]);
    docs.listFiles.mockResolvedValue([{ id: 'f3', filename: 'msa.pdf', scan_status: 'clean' }, { id: 'f4', filename: 'x.png', scan_status: 'clean' }]);
    api.createContract.mockRejectedValue(apiError(429, 'AI_BUDGET_EXHAUSTED', "Today's AI allowance for this workspace is used up. Try again tomorrow."));
    render(<ListPage />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Review a contract' }))[0]);
    fireEvent.click(screen.getByRole('tab', { name: 'Pick from Documents' }));
    const select = await screen.findByLabelText('Document');
    expect(within(select).queryByText('x.png')).toBeNull();
    fireEvent.change(select, { target: { value: 'file:f3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start review' }));
    expect(await screen.findByText(/isn't enough AI allowance left today/)).toBeInTheDocument();
    expect(api.createContract).toHaveBeenCalledWith({ file_id: 'f3', source: 'library' });
  });
});

describe('Contract review detail', () => {
  it('renders findings, the footer, the disclaimer and highlights only verified quotes', async () => {
    api.getContract.mockResolvedValue(detail());
    const { container } = render(<DetailPage />);
    expect(await screen.findByText('Uncapped indemnity')).toBeInTheDocument();
    expect(screen.getByText('2 findings · 1 high risk.')).toBeInTheDocument();
    expect(screen.getByText(DISCLAIMER)).toBeInTheDocument();
    const marks = container.querySelectorAll('mark');
    expect(marks).toHaveLength(1);
    expect(marks[0].textContent).toBe('The Company shall indemnify the Partner\nwithout limit.');
    expect(screen.getByText('We could not find this text in the contract.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open original' })).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/[–—]|all clear/i);
  });

  it('shows the zero findings copy, never all clear', async () => {
    api.getContract.mockResolvedValue(detail(full({ findings: [], counts: { n: 0, high: 0, caution: 0, fyi: 0 } })));
    render(<DetailPage />);
    expect(await screen.findByText(/No issues flagged. That does not mean this contract is safe to sign/)).toBeInTheDocument();
    expect(screen.getByText('0 findings · 0 high risk.')).toBeInTheDocument();
  });

  it('polls while queued and shows the result when ready', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.getContract
      .mockResolvedValueOnce(detail(full({ status: 'queued', counts: null, findings: [], overview: null })))
      .mockResolvedValue(detail());
    render(<DetailPage />);
    expect(await screen.findByText('Reading the contract. This usually takes under a minute.')).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    expect(await screen.findByText('Uncapped indemnity')).toBeInTheDocument();
    expect(api.getContract).toHaveBeenCalledTimes(2);
  });

  it('offers Run review after a failure and reports a dedupe', async () => {
    api.getContract.mockResolvedValue(detail(full({ status: 'failed', error: 'output_truncated', counts: null, findings: [] })));
    api.rerunReview.mockResolvedValue({ review: summary, deduplicated: true });
    render(<DetailPage />);
    expect(await screen.findByText(/more findings than we can return in one review/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Run review' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Nothing changed since the last review, so it was not run again.'));
  });

  it('deletes after a confirm that says the file stays', async () => {
    api.getContract.mockResolvedValue(detail());
    api.deleteContract.mockResolvedValue(undefined);
    render(<DetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete review' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete this review?' });
    expect(dialog).toHaveTextContent('This removes the review. The file stays in Documents.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete review' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/legal/review'));
  });

  it('archives through PATCH', async () => {
    api.getContract.mockResolvedValue(detail());
    api.patchContract.mockResolvedValue(contract({ status: 'archived' }));
    render(<DetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Archive' }));
    await waitFor(() => expect(api.patchContract).toHaveBeenCalledWith('c1', { status: 'archived' }));
  });

  it('gives the advisor a read-only view with no Documents link', async () => {
    ws.role = 'legal_advisor';
    api.getContract.mockResolvedValue(detail());
    render(<DetailPage />);
    expect(await screen.findByText('Uncapped indemnity')).toBeInTheDocument();
    for (const name of ['Edit details', 'Archive', 'Delete review', 'Run review again', 'Open original']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
  });

  it('says the contract is not available on a 404', async () => {
    api.getContract.mockRejectedValue(apiError(404, 'NOT_FOUND', 'Not found.'));
    render(<DetailPage />);
    expect(await screen.findByText("This contract isn't available")).toBeInTheDocument();
  });
});
