import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { ApiError } from '@/lib/api/client';
import type { AdvisorRequest } from '@/lib/api/legal';
import { NewRequestDrawer, ReviewedDraftDialog } from './RequestForms';

const api = vi.hoisted(() => ({
  createAdvisorRequest: vi.fn(),
  uploadReviewedDraft: vi.fn(),
  listMembers: vi.fn(),
  listDocuments: vi.fn(),
  listFiles: vi.fn(),
}));
vi.mock('@/lib/api/legal', async (orig) => ({
  ...(await orig<object>()),
  createAdvisorRequest: api.createAdvisorRequest,
  uploadReviewedDraft: api.uploadReviewedDraft,
}));
vi.mock('@/lib/api/members', async (orig) => ({ ...(await orig<object>()), listMembers: api.listMembers }));
vi.mock('@/lib/api/documents', async (orig) => ({ ...(await orig<object>()), listDocuments: api.listDocuments, listFiles: api.listFiles }));

const members = [
  { user_id: 'u-founder', name: 'Ada Founder', email: 'ada@example.test', role: 'founder' },
  { user_id: 'u-adv', name: null, email: 'lawyer@example.test', role: 'legal_advisor' },
  { user_id: 'u-mentor', name: 'Mo Mentor', email: 'mo@example.test', role: 'mentor' },
];

beforeEach(() => {
  vi.clearAllMocks();
  api.listMembers.mockResolvedValue(members);
  api.listDocuments.mockResolvedValue([{ id: 'd1', title: 'Founders agreement' }]);
  api.listFiles.mockResolvedValue([
    { id: 'f1', filename: 'supplier.pdf', scan_status: 'clean' },
    { id: 'f2', filename: 'pending.pdf', scan_status: 'pending' },
    { id: 'f3', filename: 'blocked.pdf', scan_status: 'blocked' },
  ]);
});

const pick = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('NewRequestDrawer', () => {
  it('offers only legal advisors and only clean files', async () => {
    render(<NewRequestDrawer onClose={vi.fn()} onCreated={vi.fn()} />);
    await screen.findByLabelText('Legal advisor');
    const advisors = screen.getAllByRole('option').map((o) => o.textContent);
    expect(advisors).toContain('lawyer@example.test');
    expect(advisors).not.toContain('Mo Mentor');
    expect(advisors).not.toContain('Ada Founder');
    expect(advisors).toContain('supplier.pdf');
    expect(advisors).not.toContain('pending.pdf');
    expect(advisors).not.toContain('blocked.pdf');
  });

  it('sends document_id for a document, prefills the subject and hands the created request on', async () => {
    const created = { id: 'r1' };
    api.createAdvisorRequest.mockResolvedValue(created);
    const onCreated = vi.fn().mockResolvedValue(undefined);
    render(<NewRequestDrawer onClose={vi.fn()} onCreated={onCreated} />);
    await screen.findByLabelText('Legal advisor');
    pick('Document to review', 'document:d1');
    expect(screen.getByLabelText('Subject')).toHaveValue('Review of Founders agreement');
    pick('Legal advisor', 'u-adv');
    pick('Note to the advisor (optional)', '  Look at clause 7  ');
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(created));
    expect(api.createAdvisorRequest).toHaveBeenCalledWith({
      subject: 'Review of Founders agreement',
      advisor_user_id: 'u-adv',
      note: 'Look at clause 7',
      document_id: 'd1',
    });
  });

  it('sends file_id for an uploaded file and leaves out an empty note', async () => {
    api.createAdvisorRequest.mockResolvedValue({ id: 'r1' });
    render(<NewRequestDrawer onClose={vi.fn()} onCreated={vi.fn().mockResolvedValue(undefined)} />);
    await screen.findByLabelText('Legal advisor');
    pick('Document to review', 'file:f1');
    pick('Legal advisor', 'u-adv');
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    await waitFor(() => expect(api.createAdvisorRequest).toHaveBeenCalled());
    expect(api.createAdvisorRequest.mock.calls[0][0]).toEqual({ subject: 'Review of supplier.pdf', advisor_user_id: 'u-adv', file_id: 'f1' });
  });

  it('blocks an incomplete form without calling the API', async () => {
    render(<NewRequestDrawer onClose={vi.fn()} onCreated={vi.fn()} />);
    await screen.findByLabelText('Legal advisor');
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(await screen.findByText('Choose the document to review.')).toBeInTheDocument();
    expect(screen.getByText('Choose a legal advisor.')).toBeInTheDocument();
    expect(api.createAdvisorRequest).not.toHaveBeenCalled();
  });

  it('shows a 422 on the advisor and a 422 on file_id against the document picker', async () => {
    const fieldErr = (field: string, message: string) =>
      new ApiError(422, 'Unprocessable', { error: { code: 'VALIDATION_ERROR', message, field_errors: [{ field, message }] } });
    api.createAdvisorRequest.mockRejectedValueOnce(fieldErr('advisor_user_id', 'That person is not a legal advisor here.'));
    render(<NewRequestDrawer onClose={vi.fn()} onCreated={vi.fn()} />);
    await screen.findByLabelText('Legal advisor');
    pick('Document to review', 'file:f1');
    pick('Legal advisor', 'u-adv');
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(await screen.findByText('That person is not a legal advisor here.')).toBeInTheDocument();
    api.createAdvisorRequest.mockRejectedValueOnce(fieldErr('file_id', 'This file has not passed its virus scan.'));
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(await screen.findByText('This file has not passed its virus scan.')).toBeInTheDocument();
  });

  it('tells the founder when the document was removed meanwhile (404)', async () => {
    api.createAdvisorRequest.mockRejectedValue(new ApiError(404, 'Not Found', { error: { code: 'NOT_FOUND', message: 'Not found.' } }));
    render(<NewRequestDrawer onClose={vi.fn()} onCreated={vi.fn()} />);
    await screen.findByLabelText('Legal advisor');
    pick('Document to review', 'document:d1');
    pick('Legal advisor', 'u-adv');
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(await screen.findByText('That document is no longer available. Choose another.')).toBeInTheDocument();
  });

  it('says so when the workspace has no legal advisor, and disables Send', async () => {
    api.listMembers.mockResolvedValue([members[0]]);
    render(<NewRequestDrawer onClose={vi.fn()} onCreated={vi.fn()} />);
    expect(await screen.findByText(/No legal advisor is in this workspace yet/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send request' })).toBeDisabled();
  });

  it('shows a retry when the lists cannot load', async () => {
    api.listDocuments.mockRejectedValueOnce(new ApiError(500, 'Server Error', { error: { message: 'Boom.' } }));
    render(<NewRequestDrawer onClose={vi.fn()} onCreated={vi.fn()} />);
    expect(await screen.findByText('Boom.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByLabelText('Legal advisor')).toBeInTheDocument();
  });
});

const request = { id: 'r1', status: 'in_review', attachment: { kind: 'file', id: 'f', title: 'supplier.pdf' } } as unknown as AdvisorRequest;
const upload = () => {
  const input = screen.getByLabelText('Reviewed draft') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File(['x'], 'supplier-reviewed.docx')] } });
  fireEvent.click(screen.getByRole('button', { name: 'Return draft' }));
};

describe('ReviewedDraftDialog', () => {
  it('uploads and hands the returned request on', async () => {
    const returned = { ...request, status: 'returned' };
    api.uploadReviewedDraft.mockResolvedValue(returned);
    const onReturned = vi.fn().mockResolvedValue(undefined);
    render(<ReviewedDraftDialog request={request} onClose={vi.fn()} onReturned={onReturned} onGone={vi.fn()} onRefresh={vi.fn()} />);
    upload();
    await waitFor(() => expect(onReturned).toHaveBeenCalledWith(returned));
  });

  it('refuses a disallowed file before any request', () => {
    render(<ReviewedDraftDialog request={request} onClose={vi.fn()} onReturned={vi.fn()} onGone={vi.fn()} onRefresh={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Reviewed draft'), { target: { files: [new File(['x'], 'run.exe')] } });
    expect(screen.getByText(/Use a PDF, Word/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Return draft' })).toBeDisabled();
    expect(api.uploadReviewedDraft).not.toHaveBeenCalled();
  });

  it('asks for a file before uploading anything', () => {
    render(<ReviewedDraftDialog request={request} onClose={vi.fn()} onReturned={vi.fn()} onGone={vi.fn()} onRefresh={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Return draft' }));
    expect(screen.getByText('Choose a file first.')).toBeInTheDocument();
    expect(api.uploadReviewedDraft).not.toHaveBeenCalled();
  });

  it('hands a 404 to onGone', async () => {
    api.uploadReviewedDraft.mockRejectedValue(new ApiError(404, 'Not Found', { error: { code: 'NOT_FOUND', message: 'Not found.' } }));
    const onGone = vi.fn().mockResolvedValue(undefined);
    render(<ReviewedDraftDialog request={request} onClose={vi.fn()} onReturned={vi.fn()} onGone={onGone} onRefresh={vi.fn()} />);
    upload();
    await waitFor(() => expect(onGone).toHaveBeenCalledTimes(1));
  });

  it('shows REQUEST_CANCELLED and FILE_NOT_CLEAN messages as the API words them, and refreshes on a cancel', async () => {
    const onRefresh = vi.fn().mockResolvedValue(undefined);
    api.uploadReviewedDraft.mockRejectedValueOnce(
      new ApiError(409, 'Conflict', { error: { code: 'REQUEST_CANCELLED', message: 'This request was cancelled, so it can not take a draft.', field_errors: [] } }),
    );
    render(<ReviewedDraftDialog request={request} onClose={vi.fn()} onReturned={vi.fn()} onGone={vi.fn()} onRefresh={onRefresh} />);
    upload();
    expect(await screen.findByText('This request was cancelled, so it can not take a draft.')).toBeInTheDocument();
    await waitFor(() => expect(onRefresh).toHaveBeenCalled());
    api.uploadReviewedDraft.mockRejectedValueOnce(
      new ApiError(409, 'Conflict', { error: { code: 'FILE_NOT_CLEAN', message: 'That file failed the virus scan.', field_errors: [] } }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Return draft' }));
    expect(await screen.findByText('That file failed the virus scan.')).toBeInTheDocument();
  });
});
