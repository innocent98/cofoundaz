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
  type AdminTicketDetail,
} from './admin-tickets';
import * as client from './client';
import countsJson from '@/test/fixtures/admin/admin_tickets/counts.json';
import attentionJson from '@/test/fixtures/admin/admin_tickets/dashboard_attention.json';
import listJson from '@/test/fixtures/admin/admin_tickets/staff_list_resolved_tab.json';
import detailNewJson from '@/test/fixtures/admin/admin_tickets/staff_detail_new.json';
import assigneesJson from '@/test/fixtures/admin/admin_tickets/assignees.json';
import cannedListJson from '@/test/fixtures/admin/admin_tickets/canned_list_trimmed_to_this_run.json';
import cannedCreateJson from '@/test/fixtures/admin/admin_tickets/canned_create.json';
import cannedUpdateJson from '@/test/fixtures/admin/admin_tickets/canned_update.json';
import cannedDeleteJson from '@/test/fixtures/admin/admin_tickets/canned_delete.json';
import replyJson from '@/test/fixtures/admin/admin_tickets/staff_reply.json';
import noteJson from '@/test/fixtures/admin/admin_tickets/note.json';
import priorityJson from '@/test/fixtures/admin/admin_tickets/priority.json';
import assignJson from '@/test/fixtures/admin/admin_tickets/assign.json';
import escalateJson from '@/test/fixtures/admin/admin_tickets/escalate.json';
import resolveJson from '@/test/fixtures/admin/admin_tickets/resolve.json';
import reopenJson from '@/test/fixtures/admin/admin_tickets/staff_reopen.json';

const CAPTURED_STAFF_DETAIL_NEW = detailNewJson.data as unknown as AdminTicketDetail;

describe('Admin Support Tickets API (lib/api/admin-tickets.ts)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('fetches counts for badges and chips', async () => {
    const spy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce(countsJson);

    const res = await getAdminSupportCounts();
    expect(spy).toHaveBeenCalledWith('/admin/support/counts');
    expect(res).toEqual(countsJson.data);
  });

  it('fetches attention counts for dashboard', async () => {
    const spy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce(attentionJson);

    const res = await getAdminSupportAttention();
    expect(spy).toHaveBeenCalledWith('/admin/dashboard/attention');
    expect(res.tickets.open).toBe(1);
    expect(res.tickets.breached).toBe(0);
  });

  it('fetches tickets with query parameters and cursor pagination', async () => {
    // Capture has next_cursor null; override with a cursor to cover paging.
    const spy = vi
      .spyOn(client, 'apiClient')
      .mockResolvedValueOnce({ ...listJson, meta: { ...listJson.meta, next_cursor: 'cur_page2' } });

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
    expect(res.tickets).toEqual(listJson.data.tickets);
    expect(res.tickets[0].number).toBe('T-1001');
    expect(res.next_cursor).toBe('cur_page2');
  });

  it('fetches flat ticket detail (staff_detail_new shape) with author_kind and author object', async () => {
    const spy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce(detailNewJson);

    const res = await getAdminSupportTicket(CAPTURED_STAFF_DETAIL_NEW.id);
    expect(spy).toHaveBeenCalledWith(`/admin/support/tickets/${CAPTURED_STAFF_DETAIL_NEW.id}`);
    expect(res).toEqual(detailNewJson.data);
    expect(res.messages[0].author_kind).toBe('founder');
    expect(res.messages[0].author?.email).toBe('delivered+e2e-d6d4db192d15@resend.dev');
    expect(res.notes).toEqual([]);
  });

  it('fetches support assignees from data.staff', async () => {
    const spy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce(assigneesJson);
    const assignees = await getAdminSupportAssignees();
    expect(spy).toHaveBeenCalledWith('/admin/support/assignees');
    expect(assignees).toHaveLength(2);
    expect(assignees[1].role).toBe('admin');
  });

  it('manages canned responses (data.canned, POST create, PATCH update, DELETE)', async () => {
    const getSpy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce(cannedListJson);
    const items = await getAdminCannedResponses();
    expect(getSpy).toHaveBeenCalledWith('/admin/support/canned');
    expect(items).toHaveLength(1);

    const id = cannedCreateJson.data.id;
    const createPayload = { title: cannedCreateJson.data.title, body: cannedCreateJson.data.body };
    const postSpy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce(cannedCreateJson);
    const created = await createAdminCannedResponse(createPayload);
    expect(postSpy).toHaveBeenCalledWith('/admin/support/canned', {
      method: 'POST',
      body: JSON.stringify(createPayload),
    });
    expect(created.id).toBe(id);

    const updatePayload = { title: cannedUpdateJson.data.title, body: cannedUpdateJson.data.body };
    const patchSpy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce(cannedUpdateJson);
    const updated = await updateAdminCannedResponse(id, updatePayload);
    expect(patchSpy).toHaveBeenCalledWith(`/admin/support/canned/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(updatePayload),
    });
    expect(updated.body).toBe('Thanks for flagging this, we are on it.');

    const delSpy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce(cannedDeleteJson);
    await deleteAdminCannedResponse(id);
    expect(delSpy).toHaveBeenCalledWith(`/admin/support/canned/${id}`, { method: 'DELETE' });
  });

  it('executes ticket actions (reply/notes return updated ticket; no TOTP on actions)', async () => {
    const id = CAPTURED_STAFF_DETAIL_NEW.id;
    const base = `/admin/support/tickets/${id}`;

    const replySpy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce(replyJson);
    const replyBody = replyJson.data.messages[1].body;
    const replyRes = await replyAdminSupportTicket(id, { body: replyBody });
    expect(replySpy).toHaveBeenCalledWith(`${base}/reply`, {
      method: 'POST',
      body: JSON.stringify({ body: replyBody }),
    });
    expect(replyRes).toEqual(replyJson.data);

    const noteSpy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce(noteJson);
    const noteBody = noteJson.data.notes[0].body;
    const noteRes = await addAdminSupportNote(id, { body: noteBody });
    expect(noteSpy).toHaveBeenCalledWith(`${base}/notes`, {
      method: 'POST',
      body: JSON.stringify({ body: noteBody }),
    });
    expect(noteRes).toEqual(noteJson.data);

    const escSpy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce(escalateJson);
    const reason = escalateJson.data.escalation_reason as string;
    await escalateAdminSupportTicket(id, { reason });
    expect(escSpy).toHaveBeenCalledWith(`${base}/escalate`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });

    const resSpy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce(resolveJson);
    await resolveAdminSupportTicket(id, { message: 'Issue resolved cleanly' });
    expect(resSpy).toHaveBeenCalledWith(`${base}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ message: 'Issue resolved cleanly' }),
    });

    const reopenSpy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce(reopenJson);
    await reopenAdminSupportTicket(id, { reason: 'Customer followed up with new logs' });
    expect(reopenSpy).toHaveBeenCalledWith(`${base}/reopen`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Customer followed up with new logs' }),
    });
  });

  it('updateAdminSupportPriority and assignAdminSupportTicket return the detail from the response envelope', async () => {
    const id = CAPTURED_STAFF_DETAIL_NEW.id;

    const prioSpy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce(priorityJson);
    const prio = await updateAdminSupportPriority(id, 'P1');
    expect(prioSpy).toHaveBeenCalledWith(`/admin/support/tickets/${id}/priority`, {
      method: 'PATCH',
      body: JSON.stringify({ priority: 'P1' }),
    });
    expect(prio).toEqual(priorityJson.data);
    expect(prio.priority).toBe('P1');

    const assigneeId = assignJson.data.assignee.id;
    const assignSpy = vi.spyOn(client, 'apiClient').mockResolvedValueOnce(assignJson);
    const assigned = await assignAdminSupportTicket(id, assigneeId);
    expect(assignSpy).toHaveBeenCalledWith(`/admin/support/tickets/${id}/assign`, {
      method: 'POST',
      body: JSON.stringify({ assignee_user_id: assigneeId }),
    });
    expect(assigned).toEqual(assignJson.data);
    expect(assigned.assignee?.id).toBe(assigneeId);
  });
});
