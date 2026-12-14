import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { HelpTab } from './help-tab';
import * as supportApi from '@/lib/api/support';
import { ApiError } from '@/lib/api/client';
import founderListJson from '@/test/fixtures/admin/admin_tickets/founder_list.json';
import founderThreadJson from '@/test/fixtures/admin/admin_tickets/founder_thread.json';
import openOkJson from '@/test/fixtures/admin/admin_tickets/open_ok.json';
import founderReplyReopensJson from '@/test/fixtures/admin/admin_tickets/founder_reply_reopens.json';
import notFoundJson from '@/test/fixtures/admin/admin_tickets/founder_other_workspace_404.json';
import badCategoryJson from '@/test/fixtures/admin/admin_tickets/open_bad_category.json';
import shortReasonJson from '@/test/fixtures/admin/admin_tickets/escalate_reason_too_short.json';

const LIST_ITEM = founderListJson.data.tickets[0] as supportApi.FounderTicketItem;
const THREAD = founderThreadJson.data as supportApi.FounderTicketDetail;
const CREATED = openOkJson.data as supportApi.FounderTicketDetail;
// Resolved variant of the captured thread (existing keys only).
const RESOLVED_THREAD: supportApi.FounderTicketDetail = {
  ...THREAD,
  status: 'resolved',
  resolved_at: '2026-11-02T14:00:00.000000+00:00',
};


const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

describe('Founder HelpTab (components/settings/help-tab.tsx)', { timeout: 20000 }, () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockPush.mockReset();
  });

  async function openNewTicketForm() {
    vi.spyOn(supportApi, 'getFounderTickets').mockResolvedValueOnce({ tickets: [], next_cursor: null });
    render(<HelpTab />);
    fireEvent.click(await screen.findByRole('button', { name: /new ticket/i }));
    fireEvent.change(screen.getByLabelText(/subject/i), { target: { value: 'Invoice PDF is blank' } });
    fireEvent.change(screen.getByLabelText(/message/i), {
      target: { value: 'The PDF export of invoice INV-0004 comes out blank.' },
    });
  }

  it('renders tickets list, categories, status chips, and "Waiting for you" badge', async () => {
    // Captured ticket answered by staff, plus a resolved how_to variant (existing keys only).
    const waiting = { ...LIST_ITEM, last_author: 'staff' as const };
    const resolved = {
      ...LIST_ITEM,
      id: 'other-ticket-placeholder',
      number: 'T-1002',
      subject: 'How do I invite members?',
      category: 'how_to' as const,
      status: 'resolved' as const,
    };
    vi.spyOn(supportApi, 'getFounderTickets').mockResolvedValueOnce({
      tickets: [waiting, resolved],
      next_cursor: founderListJson.meta.next_cursor,
    });

    render(<HelpTab />);

    expect(await screen.findByText('Invoice PDF is blank')).toBeInTheDocument();
    expect(screen.getByText('T-1001')).toBeInTheDocument();
    expect(screen.getByText('Billing')).toBeInTheDocument();
    expect(screen.getByText('Waiting for you')).toBeInTheDocument();

    expect(screen.getByText('How do I invite members?')).toBeInTheDocument();
    expect(screen.getByText('T-1002')).toBeInTheDocument();
    expect(screen.getByText('How do I...')).toBeInTheDocument();
    expect(screen.getByText('Resolved')).toBeInTheDocument();
  });

  it('submits a new ticket sending body in payload (D3)', async () => {
    vi.spyOn(supportApi, 'getFounderTickets').mockResolvedValueOnce({ tickets: [], next_cursor: null });
    const createSpy = vi.spyOn(supportApi, 'createFounderTicket').mockResolvedValueOnce(CREATED);
    vi.spyOn(supportApi, 'getFounderTicket').mockResolvedValueOnce(THREAD);

    render(<HelpTab />);

    fireEvent.click(await screen.findByRole('button', { name: /new ticket/i }));
    expect(screen.getByText('Create Support Ticket')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/subject/i), { target: { value: CREATED.subject } });
    fireEvent.change(screen.getByLabelText(/message/i), { target: { value: CREATED.messages[0].body } });
    fireEvent.click(screen.getByRole('button', { name: /submit ticket/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith({
        category: 'bug',
        subject: CREATED.subject,
        body: CREATED.messages[0].body,
      });
      expect(mockPush).toHaveBeenCalledWith(`/settings/help/${CREATED.id}`);
    });
  });

  it('handles 429 RATE_LIMITED on ticket creation', async () => {
    // No 429 capture exists (rate limit not exercised live); the shape follows the same {error:{code,message}} envelope.
    await openNewTicketForm();
    vi.spyOn(supportApi, 'createFounderTicket').mockRejectedValueOnce(
      new ApiError(429, 'Too Many Requests', {
        error: {
          code: 'RATE_LIMITED',
          message: 'You have reached the ticket limit of 5 per hour.',
        },
      })
    );
    fireEvent.click(screen.getByRole('button', { name: /submit ticket/i }));

    expect(await screen.findByText('You have reached the ticket limit of 5 per hour.')).toBeInTheDocument();
  });

  it('shows the category field message when a 422 carries field_errors [{field,message}]', async () => {
    await openNewTicketForm();
    vi.spyOn(supportApi, 'createFounderTicket').mockRejectedValueOnce(
      new ApiError(422, 'Unprocessable Entity', badCategoryJson)
    );
    fireEvent.click(screen.getByRole('button', { name: /submit ticket/i }));

    expect(await screen.findByText(badCategoryJson.error.field_errors[0].message)).toBeInTheDocument();
    // The field message replaces the top-level banner.
    expect(screen.queryByText(badCategoryJson.error.message)).not.toBeInTheDocument();
  });

  it('shows the top-level message when a 422 names no known form field', async () => {
    await openNewTicketForm();
    // escalate_reason_too_short is a real 422 whose only field is "reason", which this form does not have.
    vi.spyOn(supportApi, 'createFounderTicket').mockRejectedValueOnce(
      new ApiError(422, 'Unprocessable Entity', shortReasonJson)
    );
    fireEvent.click(screen.getByRole('button', { name: /submit ticket/i }));

    expect(await screen.findByText(shortReasonJson.error.message)).toBeInTheDocument();
    expect(screen.queryByText(shortReasonJson.error.field_errors[0].message)).not.toBeInTheDocument();
  });

  it('renders flat ticket thread (founder_thread shape) and updates cleanly on reply (T2, T3)', async () => {
    // Resolved variant of the captured thread; the reply response is the captured reopened thread.
    vi.spyOn(supportApi, 'getFounderTicket').mockResolvedValueOnce(RESOLVED_THREAD);
    const sendSpy = vi
      .spyOn(supportApi, 'sendFounderMessage')
      .mockResolvedValueOnce(founderReplyReopensJson.data as supportApi.FounderTicketDetail);
    const reply = 'It is back, sorry.';

    render(<HelpTab initialTicketId={THREAD.id} />);

    expect(await screen.findByText('Invoice PDF is blank')).toBeInTheDocument();
    expect(screen.getByText('T-1001')).toBeInTheDocument();
    expect(screen.getByText('Ada Obi')).toBeInTheDocument();
    expect(screen.getByText(/The PDF export of invoice INV-0004 comes out blank/)).toBeInTheDocument();
    expect(screen.getByText('Resolved')).toBeInTheDocument();
    expect(screen.getByText('Replying reopens this ticket.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/your reply/i), { target: { value: reply } });
    fireEvent.click(screen.getByRole('button', { name: /send reply/i }));

    await waitFor(() => {
      expect(sendSpy).toHaveBeenCalledWith(THREAD.id, { body: reply });
    });

    expect(await screen.findByText(reply)).toBeInTheDocument();
    expect(screen.getByText('Open')).toBeInTheDocument();
  });

  it('handles 404 ticket not found cleanly', async () => {
    vi.spyOn(supportApi, 'getFounderTicket').mockRejectedValueOnce(new ApiError(404, 'Not Found', notFoundJson));

    render(<HelpTab initialTicketId="t-invalid" />);

    expect(await screen.findByText('Ticket not found.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /back to tickets/i })).toBeInTheDocument();
  });

  it('handles 409 TICKET_CLOSED (> 14 days) by replacing reply box with notice', async () => {
    vi.spyOn(supportApi, 'getFounderTicket').mockResolvedValueOnce(RESOLVED_THREAD);
    // No TICKET_CLOSED capture exists (needs a 14-day-old ticket); shape follows the captured 409 envelope.
    vi.spyOn(supportApi, 'sendFounderMessage').mockRejectedValueOnce(
      new ApiError(409, 'Conflict', { error: { code: 'TICKET_CLOSED', message: 'Ticket closed.', field_errors: [] } })
    );

    render(<HelpTab initialTicketId={THREAD.id} />);

    await screen.findByText('Invoice PDF is blank');
    fireEvent.change(screen.getByLabelText(/your reply/i), { target: { value: 'Can we reopen this?' } });
    fireEvent.click(screen.getByRole('button', { name: /send reply/i }));

    expect(await screen.findByText('This ticket was resolved more than 14 days ago.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /open a new ticket/i })).toBeInTheDocument();
  });
});
