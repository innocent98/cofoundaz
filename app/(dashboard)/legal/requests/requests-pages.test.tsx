import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { ApiError } from '@/lib/api/client';
import type { AdvisorRequest } from '@/lib/api/legal';

const ws = vi.hoisted(() => ({ role: 'founder' as string }));
const api = vi.hoisted(() => ({
  listAdvisorRequests: vi.fn(),
  getAdvisorRequest: vi.fn(),
  cancelAdvisorRequest: vi.fn(),
  listRequestComments: vi.fn(),
  addRequestComment: vi.fn(),
  downloadRequestDocument: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({ useParams: () => ({ id: 'r1' }), useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/components/workspace-context', () => ({ useWorkspace: () => ({ role: ws.role, loading: false }) }));
vi.mock('../ToastContext', () => ({ useToast: () => ({ triggerToast: toast }) }));
vi.mock('@/lib/api/legal', async (orig) => ({ ...(await orig<object>()), ...api }));

import ListPage from './page';
import DetailPage from './[id]/page';

const attachment = { kind: 'file', id: 'f1', title: 'supplier.pdf' } as const;
const writerReq = (over: Partial<AdvisorRequest> = {}): AdvisorRequest =>
  ({
    id: 'r1', subject: 'Check clause 7', note: 'Too wide.', status: 'requested', comment_count: 0, attachment,
    advisor: { id: 'u-adv', name: 'A team member' }, returned_file: null, returned_at: null, cancelled_at: null,
    created_by: { id: 'u-f', name: 'Ada Founder' }, created_at: '2026-12-14T12:00:00Z', updated_at: '2026-12-14T12:00:00Z',
    ...over,
  }) as AdvisorRequest;
const advisorReq = (over: Partial<AdvisorRequest> = {}): AdvisorRequest =>
  ({
    id: 'r1', subject: 'Check clause 7', note: 'Too wide.', status: 'requested', attachment, returned_file: null,
    returned_at: null, cancelled_at: null, created_at: '2026-12-14T12:00:00Z', updated_at: '2026-12-14T12:00:00Z',
    requested_by: { name: 'Ada Founder' }, ...over,
  }) as AdvisorRequest;

const apiError = (status: number, code: string, message: string) => new ApiError(status, 'x', { error: { code, message, field_errors: [] } });

beforeEach(() => {
  vi.clearAllMocks();
  ws.role = 'founder';
  api.listRequestComments.mockResolvedValue([]);
});

describe('Advisor requests list', () => {
  it('founder sees every request with the advisor, comment count and a New request button', async () => {
    api.listAdvisorRequests.mockResolvedValue([writerReq({ comment_count: 2, status: 'in_review' })]);
    render(<ListPage />);
    const cards = await screen.findByRole('list', { name: 'Advisor requests' });
    expect(cards).toHaveTextContent('Check clause 7');
    expect(cards).toHaveTextContent('Advisor: Legal advisor');
    expect(cards).toHaveTextContent('2 comments');
    expect(cards).toHaveTextContent('In review');
    expect(screen.getAllByRole('button', { name: /New request/ }).length).toBeGreaterThan(0);
    expect(within(cards).getByRole('link', { name: 'Check clause 7' })).toHaveAttribute('href', '/legal/requests/r1');
    // Phones: the card's title link is the tap target, so it is 44px tall (re-walk 2026-12).
    expect(within(cards).getByRole('link', { name: 'Check clause 7' })).toHaveClass('min-h-11');
  });

  it('advisor sees the requester by name, no New request, no comment count', async () => {
    ws.role = 'legal_advisor';
    api.listAdvisorRequests.mockResolvedValue([advisorReq()]);
    render(<ListPage />);
    const cards = await screen.findByRole('list', { name: 'Advisor requests' });
    expect(cards).toHaveTextContent('Requested by Ada Founder');
    expect(cards).not.toHaveTextContent('comment');
    expect(screen.queryByRole('button', { name: /New request/ })).toBeNull();
  });

  it('shows role-specific empty states', async () => {
    api.listAdvisorRequests.mockResolvedValue([]);
    const { unmount } = render(<ListPage />);
    expect(await screen.findByText('No advisor requests yet')).toBeInTheDocument();
    unmount();
    ws.role = 'legal_advisor';
    render(<ListPage />);
    expect(await screen.findByText('Nothing to review yet')).toBeInTheDocument();
  });

  it('renders the not-available block (not an error dump) on a 403 for a mentor', async () => {
    ws.role = 'mentor';
    api.listAdvisorRequests.mockRejectedValue(apiError(403, 'FORBIDDEN', "You don't have permission to do that."));
    render(<ListPage />);
    expect(await screen.findByText('Not available for your role')).toBeInTheDocument();
    expect(screen.queryByText(/API Error/)).toBeNull();
  });

  it('shows the API message and Retry on a server error', async () => {
    api.listAdvisorRequests.mockRejectedValue(apiError(500, 'INTERNAL', 'Boom.'));
    render(<ListPage />);
    expect(await screen.findByText('Boom.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});

describe('Advisor request detail', () => {
  it('shows a clean not-available state on a 404, with no thread call result leaking', async () => {
    ws.role = 'mentor';
    api.getAdvisorRequest.mockRejectedValue(apiError(404, 'NOT_FOUND', 'Not found.'));
    render(<DetailPage />);
    expect(await screen.findByText("This request isn't available")).toBeInTheDocument();
    expect(screen.queryByText('Comments')).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to requests' })).toHaveAttribute('href', '/legal/requests');
  });

  it('founder can cancel an open request after confirming, and the page then shows it cancelled with no composer', async () => {
    api.getAdvisorRequest.mockResolvedValue(writerReq());
    api.cancelAdvisorRequest.mockResolvedValue(writerReq({ status: 'cancelled', cancelled_at: '2026-12-15T09:00:00Z' }));
    render(<DetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel request' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel request' }));
    expect(await screen.findByText(/This request was cancelled on/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Download' })).toBeNull();
    expect(screen.queryByLabelText('Add a comment')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Upload reviewed draft' })).toBeNull();
  });

  it('hides Cancel once a draft is returned, and words the return with the comment count', async () => {
    api.getAdvisorRequest.mockResolvedValue(
      writerReq({ status: 'returned', comment_count: 1, returned_file: { id: 'rf', filename: 'supplier-reviewed.docx' }, returned_at: '2026-12-15T09:00:00Z' }),
    );
    render(<DetailPage />);
    expect(await screen.findByText('Your legal advisor returned supplier.pdf with 1 comment.')).toBeInTheDocument();
    expect(screen.getByText(/supplier-reviewed\.docx/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel request' })).toBeNull();
  });

  it('turns a cancel race (409 REQUEST_COMPLETE) into the API message and reloads the request', async () => {
    api.getAdvisorRequest.mockResolvedValueOnce(writerReq()).mockResolvedValue(writerReq({ status: 'returned', comment_count: 0, returned_file: { id: 'rf', filename: 'a.docx' } }));
    api.cancelAdvisorRequest.mockRejectedValue(apiError(409, 'REQUEST_COMPLETE', "This review is already complete, so it can't be cancelled."));
    render(<DetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel request' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel request' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("This review is already complete, so it can't be cancelled.", 'error'));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Cancel request' })).toBeNull());
  });

  it('advisor sees Upload reviewed draft and no Cancel', async () => {
    ws.role = 'legal_advisor';
    api.getAdvisorRequest.mockResolvedValue(advisorReq());
    render(<DetailPage />);
    expect(await screen.findByRole('button', { name: 'Upload reviewed draft' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel request' })).toBeNull();
    expect(screen.getByText('Requested by Ada Founder')).toBeInTheDocument();
  });

  it('the advisor first comment refetches the request so the status badge is not stale', async () => {
    ws.role = 'legal_advisor';
    api.getAdvisorRequest.mockResolvedValueOnce(advisorReq()).mockResolvedValue(advisorReq({ status: 'in_review' }));
    api.addRequestComment.mockResolvedValue({});
    render(<DetailPage />);
    fireEvent.change(await screen.findByLabelText('Add a comment'), { target: { value: 'Looks off' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post comment' }));
    await waitFor(() => expect(api.addRequestComment).toHaveBeenCalledWith('r1', 'Looks off'));
    expect(await screen.findByText('In review')).toBeInTheDocument();
  });

  it('a download 404 is "not available", not a crash', async () => {
    api.getAdvisorRequest.mockResolvedValue(writerReq());
    api.downloadRequestDocument.mockRejectedValue(apiError(404, 'NOT_FOUND', 'Not found.'));
    render(<DetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Download' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("That document isn't available. The request may have been cancelled.", 'error'));
  });

  it('shows a removed comment as removed and a cancelled thread as read-only', async () => {
    api.getAdvisorRequest.mockResolvedValue(writerReq({ status: 'cancelled', cancelled_at: '2026-12-15T09:00:00Z' }));
    api.listRequestComments.mockResolvedValue([
      { id: 'c1', body: 'secret', author: { name: 'A team member' }, removed_by_moderation: true, created_at: '2026-12-14T12:00:00Z', edited_at: null, resolved_at: null, is_mine: false },
    ]);
    render(<DetailPage />);
    expect(await screen.findByText('This comment was removed.')).toBeInTheDocument();
    expect(screen.queryByText('secret')).toBeNull();
    expect(screen.getByText(/can't take new comments/)).toBeInTheDocument();
  });
});
