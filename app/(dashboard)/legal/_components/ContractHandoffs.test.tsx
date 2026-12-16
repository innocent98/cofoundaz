import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { ApiError } from '@/lib/api/client';
import type { ContractDetail } from '@/lib/api/legal-contracts';

const api = vi.hoisted(() => ({ acceptContract: vi.fn(), getFileScanStatus: vi.fn(), sendToAdvisor: vi.fn(), getContract: vi.fn() }));
const members = vi.hoisted(() => ({ listMembers: vi.fn() }));
const toast = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('../ToastContext', () => ({ useToast: () => ({ triggerToast: toast }) }));
vi.mock('@/lib/api/legal-contracts', async (orig) => ({ ...(await orig<object>()), ...api }));
vi.mock('@/lib/api/members', async (orig) => ({ ...(await orig<object>()), ...members }));

import { HandoffActions, RequestAiReview } from './ContractHandoffs';

const DISCLAIMER = 'This is AI-assisted guidance, not legal advice.';
const contract = (over: Partial<ContractDetail> = {}): ContractDetail =>
  ({
    id: 'c1', title: 'partner-nda', counterparty: null, contract_type: 'nda', source: 'upload', template_key: null, status: 'open',
    target: { kind: 'file', id: 'f1', name: 'partner-nda.pdf' }, advisor_request_id: null, accepted_at: null, signature: null,
    created_at: '', updated_at: '',
    latest_review: {
      id: 'rv', status: 'ready', error: null, counts: { n: 1, high: 1, caution: 0, fyi: 0 }, document_version: null, char_count: 1, job_id: 'j',
      created_at: '', reviewed_at: '', overview: 'An NDA.', governing_law: null, extracted_text: 'x', disclaimer: DISCLAIMER,
      findings: [{ title: 'Uncapped indemnity', excerpt: null, category: 'indemnity', severity: 'high', clause_ref: 'Clause 3', explanation: 'e', suggested_action: 's', excerpt_unverified: false }],
    },
    ...over,
  }) as ContractDetail;
// Captured bodies (guide §4.1, §4.1b, §4.2).
const highRisk = new ApiError(422, 'x', { error: { code: 'HIGH_RISK_NOT_ACKNOWLEDGED', message: 'This contract has 1 high risk finding. Confirm you have read it before you continue to signature.', field_errors: [], high: 1 } });
const unreviewed = new ApiError(422, 'x', { error: { code: 'CONTRACT_NOT_REVIEWED', message: 'The current text of this contract has not been reviewed.', field_errors: [], review_status: 'skipped_budget' } });
const ok = (scan = 'clean') => ({ contract: contract({ status: 'accepted' }), file_id: 'f1', file_scan_status: scan, sign_path: '/documents/signatures?file=f1' });

const renderActions = (c = contract(), onRunReview = vi.fn()) =>
  render(<HandoffActions contract={c} onChanged={vi.fn(async () => {})} onRunReview={onRunReview} />);

beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  members.listMembers.mockResolvedValue([
    { user_id: 'u-la', name: null, email: 'la@example.test', role: 'legal_advisor' },
    { user_id: 'u-m', name: 'Mentor', email: 'm@example.test', role: 'mentor' },
  ]);
});

describe('Accept & continue to signature', () => {
  it('routes straight to the signing page when nothing needs confirming', async () => {
    api.acceptContract.mockResolvedValue(ok());
    renderActions();
    fireEvent.click(screen.getByRole('button', { name: /Accept & continue to signature/ }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/documents/signatures?file=f1'));
    expect(api.acceptContract).toHaveBeenCalledWith('c1', {});
  });

  it('shows the high risk dialog from the 422, needs the checkbox, then resends with the flag', async () => {
    api.acceptContract.mockRejectedValueOnce(highRisk).mockResolvedValue(ok());
    renderActions();
    fireEvent.click(screen.getByRole('button', { name: /Accept & continue to signature/ }));
    const dlg = await screen.findByRole('dialog', { name: 'High risk findings' });
    expect(dlg).toHaveTextContent('This contract has 1 high risk finding. Continue to signature anyway?');
    const go = within(dlg).getByRole('button', { name: 'Continue to signature' });
    expect(go).toBeDisabled();
    fireEvent.click(within(dlg).getByRole('checkbox', { name: 'I have read the high risk findings' }));
    fireEvent.click(go);
    await waitFor(() => expect(api.acceptContract).toHaveBeenLastCalledWith('c1', { acknowledge_high_risk: true }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/documents/signatures?file=f1'));
  });

  it('shows the separate not-reviewed dialog, offers Run review, and keeps the earlier confirm on continue', async () => {
    const run = vi.fn();
    api.acceptContract.mockRejectedValueOnce(highRisk).mockRejectedValueOnce(unreviewed).mockResolvedValue(ok());
    renderActions(contract(), run);
    fireEvent.click(screen.getByRole('button', { name: /Accept & continue to signature/ }));
    const hr = await screen.findByRole('dialog', { name: 'High risk findings' });
    fireEvent.click(within(hr).getByRole('checkbox'));
    fireEvent.click(within(hr).getByRole('button', { name: 'Continue to signature' }));
    const dlg = await screen.findByRole('dialog', { name: 'This version has not been reviewed. Continue to signature anyway?' });
    expect(dlg).toHaveTextContent(/allowance ran low/);
    expect(within(dlg).getByRole('button', { name: 'Run review' })).toBeInTheDocument();
    fireEvent.click(within(dlg).getByRole('button', { name: 'Continue without a review' }));
    await waitFor(() => expect(api.acceptContract).toHaveBeenLastCalledWith('c1', { acknowledge_high_risk: true, acknowledge_unreviewed: true }));
  });

  it('Run review in the not-reviewed dialog hands back to the page', async () => {
    const run = vi.fn();
    api.acceptContract.mockRejectedValueOnce(unreviewed);
    renderActions(contract(), run);
    fireEvent.click(screen.getByRole('button', { name: /Accept & continue to signature/ }));
    const dlg = await screen.findByRole('dialog', { name: /has not been reviewed/ });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Run review' }));
    expect(run).toHaveBeenCalled();
  });

  it('waits for the exported PDF scan before routing', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.acceptContract.mockResolvedValue(ok('pending'));
    api.getFileScanStatus.mockResolvedValueOnce('pending').mockResolvedValue('clean');
    renderActions();
    fireEvent.click(screen.getByRole('button', { name: /Accept & continue to signature/ }));
    expect((await screen.findAllByText('Preparing the PDF for signing')).length).toBeGreaterThan(0);
    await vi.advanceTimersByTimeAsync(4500);
    await waitFor(() => expect(push).toHaveBeenCalledWith('/documents/signatures?file=f1'));
    expect(api.getFileScanStatus).toHaveBeenCalledWith('f1');
  });

  it('shows the API message for a DOCX and never routes', async () => {
    api.acceptContract.mockRejectedValue(new ApiError(422, 'x', { error: { code: 'CONTRACT_NOT_SIGNABLE', message: 'E-signature needs a PDF. Export it as PDF and upload that copy.', field_errors: [] } }));
    renderActions();
    fireEvent.click(screen.getByRole('button', { name: /Accept & continue to signature/ }));
    expect(await screen.findByText('E-signature needs a PDF. Export it as PDF and upload that copy.')).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it('never routes to a sign_path outside the signatures page', async () => {
    api.acceptContract.mockResolvedValue({ ...ok(), sign_path: 'https://evil.example/x' });
    renderActions();
    fireEvent.click(screen.getByRole('button', { name: /Accept & continue to signature/ }));
    expect(await screen.findByText(/Couldn't open the signing page/)).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it('offers nothing on an archived contract', () => {
    renderActions(contract({ status: 'archived' }));
    expect(screen.queryByRole('button', { name: /Accept/ })).toBeNull();
    expect(screen.getByText(/Unarchive it/)).toBeInTheDocument();
  });
});

describe('Send to my legal advisor', () => {
  it('lists only legal advisors, says the advisor sees the review, and opens the new request', async () => {
    api.sendToAdvisor.mockResolvedValue({ advisor_request: { id: 'r9' }, contract: contract() });
    renderActions();
    fireEvent.click(screen.getByRole('button', { name: 'Send to my legal advisor' }));
    const dlg = await screen.findByRole('dialog', { name: 'Send to my legal advisor' });
    const select = await within(dlg).findByLabelText('Legal advisor');
    expect(within(select).queryByText('Mentor')).toBeNull();
    expect(dlg).toHaveTextContent('Your advisor will also see the AI review of this contract.');
    expect(dlg).toHaveTextContent('Subject: Review: partner-nda');
    fireEvent.click(within(dlg).getByRole('button', { name: 'Send request' }));
    expect(within(dlg).getByText('Choose a legal advisor.')).toBeInTheDocument();
    fireEvent.change(select, { target: { value: 'u-la' } });
    fireEvent.change(within(dlg).getByLabelText('Note (optional)'), { target: { value: 'Clause 3?' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Send request' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/legal/requests/r9'));
    expect(api.sendToAdvisor).toHaveBeenCalledWith('c1', { advisor_user_id: 'u-la', note: 'Clause 3?' });
  });

  it('shows the unscanned-file refusal (422 on file_id) on the form', async () => {
    api.sendToAdvisor.mockRejectedValue(new ApiError(422, 'x', { error: { code: 'VALIDATION_ERROR', message: "That file hasn't passed the virus scan, so it can't be sent for review.", field_errors: [{ field: 'file_id', message: "That file hasn't passed the virus scan, so it can't be sent for review." }] } }));
    renderActions();
    fireEvent.click(screen.getByRole('button', { name: 'Send to my legal advisor' }));
    const dlg = await screen.findByRole('dialog', { name: 'Send to my legal advisor' });
    fireEvent.change(await within(dlg).findByLabelText('Legal advisor'), { target: { value: 'u-la' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Send request' }));
    expect(await within(dlg).findByText("That file hasn't passed the virus scan, so it can't be sent for review.")).toBeInTheDocument();
  });
});

describe('AI review on an advisor request', () => {
  it('shows the findings, counts, disclaimer and a link to the full review', async () => {
    api.getContract.mockResolvedValue(contract());
    render(<RequestAiReview contractId="c1" />);
    expect(await screen.findByRole('heading', { name: 'AI review' })).toBeInTheDocument();
    expect(screen.getByText('Uncapped indemnity')).toBeInTheDocument();
    expect(screen.getByText('1 finding · 1 high risk.')).toBeInTheDocument();
    expect(screen.getByText(DISCLAIMER)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open the full review/ })).toHaveAttribute('href', '/legal/review/c1');
  });

  it('shows nothing on a 404 (link gone or request cancelled)', async () => {
    api.getContract.mockRejectedValue(new ApiError(404, 'x', { error: { code: 'NOT_FOUND', message: 'Not found.', field_errors: [] } }));
    const { container } = render(<RequestAiReview contractId="c1" />);
    await waitFor(() => expect(api.getContract).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(container).toBeEmptyDOMElement();
  });
});
