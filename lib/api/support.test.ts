import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  getFounderTickets,
  createFounderTicket,
  getFounderTicket,
  sendFounderMessage,
  type FounderTicketItem,
  type FounderTicketDetail,
} from './support';
import * as client from './client';

const CAPTURED_FOUNDER_THREAD: FounderTicketDetail = {
  id: 't-1',
  number: 'T-1001',
  subject: 'Invoice query',
  category: 'billing',
  status: 'open',
  created_at: '2026-11-13T10:00:00Z',
  resolved_at: null,
  messages: [
    {
      id: 'm-1',
      author_kind: 'founder',
      author_name: 'John Doe',
      is_mine: true,
      body: 'Hello, where can I download my invoice?',
      created_at: '2026-11-13T10:00:00Z',
    },
    {
      id: 'm-2',
      author_kind: 'staff',
      author_name: 'Cofoundaz Support',
      is_mine: false,
      body: 'Hi John, you can find it under Settings > Billing > Invoices.',
      created_at: '2026-11-13T10:30:00Z',
    },
  ],
};

describe('Founder Support API (lib/api/support.ts)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('fetches tickets with optional status and cursor', async () => {
    const mockTickets: FounderTicketItem[] = [
      {
        id: 't-1',
        number: 'T-1001',
        subject: 'Cannot access billing invoice',
        category: 'billing',
        status: 'open',
        last_message_at: '2026-11-13T12:00:00Z',
        last_author: 'staff',
      },
    ];

    const spy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce({
      data: { tickets: mockTickets },
      meta: { next_cursor: 'cur_abc' },
    });

    const res = await getFounderTickets({ status: 'open', cursor: 'cur_1' });
    expect(spy).toHaveBeenCalledWith('/support/tickets?status=open&cursor=cur_1');
    expect(res.tickets).toEqual(mockTickets);
    expect(res.next_cursor).toBe('cur_abc');
  });

  it('creates a new support ticket sending body and unwraps flat ticket detail', async () => {
    const createdTicket: FounderTicketDetail = {
      id: 't-new',
      number: 'T-1002',
      subject: 'Button broken on onboarding',
      category: 'bug',
      status: 'open',
      created_at: '2026-11-13T12:00:00Z',
      resolved_at: null,
      messages: [
        {
          id: 'm-new',
          author_kind: 'founder',
          author_name: 'John Doe',
          is_mine: true,
          body: 'When I click continue on step 2, nothing happens.',
          created_at: '2026-11-13T12:00:00Z',
        },
      ],
    };

    const spy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce({
      data: createdTicket,
    });

    const res = await createFounderTicket({
      category: 'bug',
      subject: 'Button broken on onboarding',
      body: 'When I click continue on step 2, nothing happens.',
    });

    expect(spy).toHaveBeenCalledWith('/support/tickets', {
      method: 'POST',
      body: JSON.stringify({
        category: 'bug',
        subject: 'Button broken on onboarding',
        body: 'When I click continue on step 2, nothing happens.',
      }),
    });
    expect(res).toEqual(createdTicket);
  });

  it('fetches flat thread detail (founder_thread shape) with author_kind, author_name, and is_mine', async () => {
    const spy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce({
      data: CAPTURED_FOUNDER_THREAD,
    });

    const res = await getFounderTicket('t-1');
    expect(spy).toHaveBeenCalledWith('/support/tickets/t-1');
    expect(res).toEqual(CAPTURED_FOUNDER_THREAD);
    expect(res.messages[0].is_mine).toBe(true);
    expect(res.messages[1].author_name).toBe('Cofoundaz Support');
    expect(res.messages[1].is_mine).toBe(false);
  });

  it('sends a reply to an existing ticket and returns the updated flat ticket thread', async () => {
    const updatedThread: FounderTicketDetail = {
      ...CAPTURED_FOUNDER_THREAD,
      status: 'open',
      messages: [
        ...CAPTURED_FOUNDER_THREAD.messages,
        {
          id: 'm-3',
          author_kind: 'founder',
          author_name: 'John Doe',
          is_mine: true,
          body: 'Thank you, I found it!',
          created_at: '2026-11-13T11:00:00Z',
        },
      ],
    };

    const spy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce({
      data: updatedThread,
    });

    const res = await sendFounderMessage('t-1', { body: 'Thank you, I found it!' });
    expect(spy).toHaveBeenCalledWith('/support/tickets/t-1/messages', {
      method: 'POST',
      body: JSON.stringify({ body: 'Thank you, I found it!' }),
    });
    expect(res).toEqual(updatedThread);
    expect(res.messages).toHaveLength(3);
  });
});
