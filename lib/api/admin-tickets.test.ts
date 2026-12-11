import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  getAdminSupportCounts,
  getAdminSupportAttention,
  getAdminSupportTickets,
  getAdminSupportTicket,
  getAdminSupportAssignees,
  getAdminCannedResponses,
  createAdminCannedResponse,
  updateAdminCannedResponse,
  deleteAdminCannedResponse,
  replyAdminSupportTicket,
  addAdminSupportNote,
  updateAdminSupportPriority,
  assignAdminSupportTicket,
  escalateAdminSupportTicket,
  resolveAdminSupportTicket,
  reopenAdminSupportTicket,
  type AdminTicketItem,
  type AdminTicketDetail,
} from './admin-tickets';
import * as client from './client';

const CAPTURED_STAFF_DETAIL_NEW: AdminTicketDetail = {
  id: 't-10',
  number: 'T-1010',
  subject: 'Critical production bug',
  category: 'bug',
  priority: 'P1',
  status: 'open',
  escalated: true,
  escalation_reason: 'Major outage reported',
  resolved_at: null,
  founder: { id: 'u-1', name: 'Alice', email: 'alice@startup.co' },
  workspace: { id: 'ws-1', name: 'Startup Alpha', plan_key: 'scale' },
  assignee: null,
  created_at: '2026-11-13T09:00:00Z',
  sla: { state: 'breached', due_at: null },
  messages: [
    {
      id: 'm-1',
      author_kind: 'founder',
      author: { id: 'u-1', name: 'Alice', email: 'alice@startup.co' },
      body: 'We cannot login!',
      created_at: '2026-11-13T09:00:00Z',
    },
  ],
  notes: [
    {
      id: 'n-1',
      author_kind: 'staff',
      author: { id: 'staff-1', name: 'Support Agent', email: 'agent@cofoundaz.com' },
      body: 'Checking auth service logs now.',
      created_at: '2026-11-13T09:05:00Z',
    },
  ],
};

describe('Admin Support Tickets API (lib/api/admin-tickets.ts)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('fetches counts for badges and chips', async () => {
    const mockCounts = {
      open: 14,
      mine: 3,
      resolved: 42,
      breached: 2,
      unassigned: 5,
    };
    const spy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce({
      data: mockCounts,
    });

    const res = await getAdminSupportCounts();
    expect(spy).toHaveBeenCalledWith('/admin/support/counts');
    expect(res).toEqual(mockCounts);
  });

  it('fetches attention counts for dashboard', async () => {
    const spy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce({
      data: {
        tickets: { open: 7, breached: 1 },
      },
    });

    const res = await getAdminSupportAttention();
    expect(spy).toHaveBeenCalledWith('/admin/dashboard/attention');
    expect(res.tickets.open).toBe(7);
    expect(res.tickets.breached).toBe(1);
  });

  it('fetches tickets with query parameters and cursor pagination', async () => {
    const mockItem: AdminTicketItem = {
      id: 't-10',
      number: 'T-1010',
      subject: 'Critical production bug',
      category: 'bug',
      priority: 'P1',
      status: 'open',
      escalated: true,
      founder: { id: 'u-1', name: 'Alice', email: 'alice@startup.co' },
      workspace: { id: 'ws-1', name: 'Startup Alpha', plan_key: 'scale' },
      assignee: { id: 'staff-1', name: 'Staff Support', email: 'staff@cofoundaz.com' },
      created_at: '2026-11-13T09:00:00Z',
      sla: { state: 'breached', due_at: '2026-11-13T10:00:00Z' },
    };

    const spy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce({
      data: { tickets: [mockItem] },
      meta: { next_cursor: 'cur_page2' },
    });

    const res = await getAdminSupportTickets({
      tab: 'open',
      priority: 'P1',
      category: 'bug',
      sla: 'breached',
      escalated: true,
      unassigned: true,
      query: 'Alpha',
      cursor: 'cur_page1',
    });

    expect(spy).toHaveBeenCalledWith(
      '/admin/support/tickets?tab=open&priority=P1&category=bug&sla=breached&escalated=true&unassigned=true&query=Alpha&cursor=cur_page1'
    );
    expect(res.tickets).toEqual([mockItem]);
    expect(res.next_cursor).toBe('cur_page2');
  });

  it('fetches flat ticket detail (staff_detail_new shape) with author_kind and author object', async () => {
    const spy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce({
      data: CAPTURED_STAFF_DETAIL_NEW,
    });

    const res = await getAdminSupportTicket('t-10');
    expect(spy).toHaveBeenCalledWith('/admin/support/tickets/t-10');
    expect(res).toEqual(CAPTURED_STAFF_DETAIL_NEW);
    expect(res.messages[0].author_kind).toBe('founder');
    expect(res.messages[0].author.email).toBe('alice@startup.co');
    expect(res.notes[0].author.name).toBe('Support Agent');
  });

  it('fetches support assignees from data.staff', async () => {
    const spy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce({
      data: { staff: [{ id: 'u-1', name: 'Agent Smith', email: 'smith@staff.com' }] },
    });
    const assignees = await getAdminSupportAssignees();
    expect(spy).toHaveBeenCalledWith('/admin/support/assignees');
    expect(assignees).toHaveLength(1);
    expect(assignees[0].name).toBe('Agent Smith');
  });

  it('manages canned responses (data.canned, POST create, PATCH update, DELETE)', async () => {
    const getSpy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce({
      data: { canned: [{ id: 'c-1', title: 'Greeting', body: 'Hello!' }] },
    });
    const items = await getAdminCannedResponses();
    expect(getSpy).toHaveBeenCalledWith('/admin/support/canned');
    expect(items).toHaveLength(1);

    const postSpy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce({
      data: { id: 'c-2', title: 'Farewell', body: 'Have a great day!' },
    });
    const created = await createAdminCannedResponse({ title: 'Farewell', body: 'Have a great day!' });
    expect(postSpy).toHaveBeenCalledWith('/admin/support/canned', {
      method: 'POST',
      body: JSON.stringify({ title: 'Farewell', body: 'Have a great day!' }),
    });
    expect(created.id).toBe('c-2');

    const patchSpy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce({
      data: { id: 'c-2', title: 'Updated', body: 'New body' },
    });
    const updated = await updateAdminCannedResponse('c-2', { title: 'Updated', body: 'New body' });
    expect(patchSpy).toHaveBeenCalledWith('/admin/support/canned/c-2', {
      method: 'PATCH',
      body: JSON.stringify({ title: 'Updated', body: 'New body' }),
    });
    expect(updated.title).toBe('Updated');

    const delSpy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce({});
    await deleteAdminCannedResponse('c-2');
    expect(delSpy).toHaveBeenCalledWith('/admin/support/canned/c-2', { method: 'DELETE' });
  });

  it('executes ticket actions (reply/notes return updated ticket; no TOTP on actions)', async () => {
    const updatedAfterReply: AdminTicketDetail = {
      ...CAPTURED_STAFF_DETAIL_NEW,
      assignee: { id: 'staff-1', name: 'Support Agent', email: 'agent@cofoundaz.com' },
      messages: [
        ...CAPTURED_STAFF_DETAIL_NEW.messages,
        {
          id: 'm-reply',
          author_kind: 'staff',
          author: { id: 'staff-1', name: 'Support Agent', email: 'agent@cofoundaz.com' },
          body: 'We fixed it.',
          created_at: '2026-11-13T10:00:00Z',
        },
      ],
    };

    const replySpy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce({
      data: updatedAfterReply,
    });
    const replyRes = await replyAdminSupportTicket('t-10', { body: 'We fixed it.' });
    expect(replySpy).toHaveBeenCalledWith('/admin/support/tickets/t-10/reply', {
      method: 'POST',
      body: JSON.stringify({ body: 'We fixed it.' }),
    });
    expect(replyRes).toEqual(updatedAfterReply);

    const updatedAfterNote: AdminTicketDetail = {
      ...updatedAfterReply,
      notes: [
        ...updatedAfterReply.notes,
        {
          id: 'n-new',
          author_kind: 'staff',
          author: { id: 'staff-1', name: 'Support Agent', email: 'agent@cofoundaz.com' },
          body: 'Customer confirmed fix.',
          created_at: '2026-11-13T10:01:00Z',
        },
      ],
    };

    const noteSpy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce({
      data: updatedAfterNote,
    });
    const noteRes = await addAdminSupportNote('t-10', { body: 'Customer confirmed fix.' });
    expect(noteSpy).toHaveBeenCalledWith('/admin/support/tickets/t-10/notes', {
      method: 'POST',
      body: JSON.stringify({ body: 'Customer confirmed fix.' }),
    });
    expect(noteRes).toEqual(updatedAfterNote);

    const prioSpy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce({});
    await updateAdminSupportPriority('t-10', 'P2');
    expect(prioSpy).toHaveBeenCalledWith('/admin/support/tickets/t-10/priority', {
      method: 'PATCH',
      body: JSON.stringify({ priority: 'P2' }),
    });

    const assignSpy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce({});
    await assignAdminSupportTicket('t-10', 'staff-99');
    expect(assignSpy).toHaveBeenCalledWith('/admin/support/tickets/t-10/assign', {
      method: 'POST',
      body: JSON.stringify({ assignee_user_id: 'staff-99' }),
    });

    const escSpy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce({});
    await escalateAdminSupportTicket('t-10', { reason: 'Severe customer dissatisfaction' });
    expect(escSpy).toHaveBeenCalledWith('/admin/support/tickets/t-10/escalate', {
      method: 'POST',
      body: JSON.stringify({ reason: 'Severe customer dissatisfaction' }),
    });

    const resSpy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce({});
    await resolveAdminSupportTicket('t-10', { message: 'Issue resolved cleanly' });
    expect(resSpy).toHaveBeenCalledWith('/admin/support/tickets/t-10/resolve', {
      method: 'POST',
      body: JSON.stringify({ message: 'Issue resolved cleanly' }),
    });

    const reopenSpy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce({});
    await reopenAdminSupportTicket('t-10', { reason: 'Customer followed up with new logs' });
    expect(reopenSpy).toHaveBeenCalledWith('/admin/support/tickets/t-10/reopen', {
      method: 'POST',
      body: JSON.stringify({ reason: 'Customer followed up with new logs' }),
    });
  });
});
