import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  getFounderTickets,
  createFounderTicket,
  getFounderTicket,
  sendFounderMessage,
  type FounderTicketDetail,
} from './support';
import * as client from './client';
import founderListJson from '@/test/fixtures/admin/admin_tickets/founder_list.json';
import founderThreadJson from '@/test/fixtures/admin/admin_tickets/founder_thread.json';
import openOkJson from '@/test/fixtures/admin/admin_tickets/open_ok.json';
import founderReplyJson from '@/test/fixtures/admin/admin_tickets/founder_reply.json';
import founderReplyReopensJson from '@/test/fixtures/admin/admin_tickets/founder_reply_reopens.json';

const CAPTURED_FOUNDER_THREAD = founderThreadJson.data as unknown as FounderTicketDetail;

describe('Founder Support API (lib/api/support.ts)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('fetches tickets with optional status and cursor', async () => {
    const spy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce(founderListJson);

    const res = await getFounderTickets({ status: 'open', cursor: 'cur_1' });
    expect(spy).toHaveBeenCalledWith('/support/tickets?status=open&cursor=cur_1');
    expect(res.tickets).toEqual(founderListJson.data.tickets);
    expect(res.next_cursor).toBeNull();
  });

  it('creates a new support ticket sending body and unwraps flat ticket detail', async () => {
    const spy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce(openOkJson);
    const payload = {
      category: 'billing' as const,
      subject: openOkJson.data.subject,
      body: openOkJson.data.messages[0].body,
    };

    const res = await createFounderTicket(payload);

    expect(spy).toHaveBeenCalledWith('/support/tickets', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    expect(res).toEqual(openOkJson.data);
  });

  it('fetches flat thread detail (founder_thread shape) with author_kind, author_name, and is_mine', async () => {
    const spy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce(founderThreadJson);

    const res = await getFounderTicket(CAPTURED_FOUNDER_THREAD.id);
    expect(spy).toHaveBeenCalledWith(`/support/tickets/${CAPTURED_FOUNDER_THREAD.id}`);
    expect(res).toEqual(founderThreadJson.data);
    expect(res.messages[0].is_mine).toBe(true);
    expect(res.messages[0].author_name).toBe('Ada Obi');
  });

  it('sends a reply to an existing ticket and returns the updated flat ticket thread', async () => {
    const spy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce(founderReplyJson);
    const body = founderReplyJson.data.messages[founderReplyJson.data.messages.length - 1].body;

    const res = await sendFounderMessage(CAPTURED_FOUNDER_THREAD.id, { body });
    expect(spy).toHaveBeenCalledWith(`/support/tickets/${CAPTURED_FOUNDER_THREAD.id}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    });
    expect(res).toEqual(founderReplyJson.data);
  });

  it('a founder reply on a resolved ticket returns the reopened thread', async () => {
    vi.spyOn(client, 'apiClient').mockResolvedValueOnce(founderReplyReopensJson);
    const res = await sendFounderMessage(CAPTURED_FOUNDER_THREAD.id, { body: 'It is back, sorry.' });
    expect(res).toEqual(founderReplyReopensJson.data);
    expect(res.status).toBe('open');
  });
});
