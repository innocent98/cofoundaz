import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AdminSupportView } from './admin-support-view';
import * as adminTicketsApi from '@/lib/api/admin-tickets';
import { ApiError } from '@/lib/api/client';
import { type AdminMeResponse } from '@/lib/api/admin';
import meAdminJson from '@/test/fixtures/admin/admin_staff/admin_me_admin.json';
import revokedJson from '@/test/fixtures/admin/admin_staff/admin_me_after_revoke_404.json';
import countsJson from '@/test/fixtures/admin/admin_tickets/counts.json';
import assigneesJson from '@/test/fixtures/admin/admin_tickets/assignees.json';
import cannedJson from '@/test/fixtures/admin/admin_tickets/canned_list_trimmed_to_this_run.json';
import listResolvedJson from '@/test/fixtures/admin/admin_tickets/staff_list_resolved_tab.json';
import listSearchJson from '@/test/fixtures/admin/admin_tickets/staff_list_search_by_number.json';
import detailNewJson from '@/test/fixtures/admin/admin_tickets/staff_detail_new.json';
import replyJson from '@/test/fixtures/admin/admin_tickets/staff_reply.json';
import noteJson from '@/test/fixtures/admin/admin_tickets/note.json';
import escalateJson from '@/test/fixtures/admin/admin_tickets/escalate.json';
import priorityJson from '@/test/fixtures/admin/admin_tickets/priority.json';
import replyOnResolvedJson from '@/test/fixtures/admin/admin_tickets/reply_on_resolved_409.json';

type Detail = adminTicketsApi.AdminTicketDetail;
type Item = adminTicketsApi.AdminTicketItem;

const mockAdminMe = meAdminJson.data as AdminMeResponse;
const COUNTS = countsJson.data as adminTicketsApi.AdminSupportCounts;
const ASSIGNEES = assigneesJson.data.staff as adminTicketsApi.AdminSupportAssignee[];
const CANNED = cannedJson.data.canned as adminTicketsApi.AdminCannedResponse[];
const OPEN_ITEM = listSearchJson.data.tickets[0] as unknown as Item;
const RESOLVED_ITEM = listResolvedJson.data.tickets[0] as unknown as Item;
const DETAIL_NEW = detailNewJson.data as unknown as Detail;
const AFTER_REPLY = replyJson.data as unknown as Detail;
const AFTER_NOTE = noteJson.data as unknown as Detail;
const ESCALATED = escalateJson.data as unknown as Detail;
const AFTER_PRIORITY = priorityJson.data as unknown as Detail;
const REVOKED_404 = new ApiError(404, 'Not Found', revokedJson);

function mockCommon(opts: { item?: Item; detail?: Detail } = {}) {
  vi.spyOn(adminTicketsApi, 'getAdminSupportCounts').mockResolvedValue(COUNTS);
  vi.spyOn(adminTicketsApi, 'getAdminSupportAssignees').mockResolvedValue(ASSIGNEES);
  vi.spyOn(adminTicketsApi, 'getAdminCannedResponses').mockResolvedValue(CANNED);
  vi.spyOn(adminTicketsApi, 'getAdminSupportTickets').mockResolvedValue({
    tickets: [opts.item ?? OPEN_ITEM],
    next_cursor: null,
  });
  vi.spyOn(adminTicketsApi, 'getAdminSupportTicket').mockResolvedValue(opts.detail ?? DETAIL_NEW);
}

// Resolved variant of the captured open detail (existing keys only).
const RESOLVED_DETAIL: Detail = {
  ...DETAIL_NEW,
  status: 'resolved',
  resolved_at: '2026-11-02T14:00:00.000000+00:00',
};

describe('Admin Support View (components/admin/admin-support-view.tsx)', { timeout: 20000 }, () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders badges, filters, ticket row, priority chip, and SLA state', async () => {
    // Escalated capture, with the SLA state overridden to breached.
    const detail: Detail = { ...ESCALATED, sla: { ...ESCALATED.sla, state: 'breached' } };
    const item: Item = { ...OPEN_ITEM, priority: 'P1', escalated: true, sla: detail.sla };
    mockCommon({ item, detail });

    render(<AdminSupportView adminMe={mockAdminMe} />);

    expect(await screen.findByText('Invoice PDF is blank', {}, { timeout: 8000 })).toBeInTheDocument();
    expect(screen.getAllByText('T-1001')[0]).toBeInTheDocument();
    expect(screen.getAllByText('P1')[0]).toBeInTheDocument();
    expect(screen.getAllByText('Escalated')[0]).toBeInTheDocument();
    expect(screen.getAllByText('Overdue')[0]).toBeInTheDocument();
    expect(screen.getAllByText('Ada Obi')[0]).toBeInTheDocument();
    expect(screen.getByText('Ticket Co (starter)')).toBeInTheDocument();
    expect(
      await screen.findByText(/The PDF export of invoice INV-0004 comes out blank/, {}, { timeout: 8000 })
    ).toBeInTheDocument();
  });

  it('null-guards founder name falling back to email (#12)', async () => {
    const founder = { ...DETAIL_NEW.founder, name: null };
    mockCommon({
      item: { ...OPEN_ITEM, founder },
      detail: { ...DETAIL_NEW, founder },
    });

    render(<AdminSupportView adminMe={mockAdminMe} />);

    expect(await screen.findByText('Invoice PDF is blank', {}, { timeout: 8000 })).toBeInTheDocument();
    expect(screen.getAllByText('delivered+e2e-d6d4db192d15@resend.dev')[0]).toBeInTheDocument();
  });

  it('sends a reply and replaces thread cleanly from returned ticket payload (T3)', async () => {
    mockCommon();
    const replySpy = vi
      .spyOn(adminTicketsApi, 'replyAdminSupportTicket')
      .mockResolvedValueOnce(AFTER_REPLY);
    const staffBody = AFTER_REPLY.messages[1].body;

    render(<AdminSupportView adminMe={mockAdminMe} />);

    expect(
      await screen.findByText(/The PDF export of invoice INV-0004 comes out blank/, {}, { timeout: 8000 })
    ).toBeInTheDocument();

    const replyInput = await screen.findByPlaceholderText(/type reply to founder/i, {}, { timeout: 8000 });
    fireEvent.change(replyInput, { target: { value: staffBody } });
    fireEvent.click(screen.getByRole('button', { name: /send reply/i }));

    await waitFor(
      () => {
        expect(replySpy).toHaveBeenCalledWith(DETAIL_NEW.id, { body: staffBody });
      },
      { timeout: 8000 }
    );
    expect(await screen.findByText(staffBody, {}, { timeout: 8000 })).toBeInTheDocument();
  });

  it('adds an internal staff note and replaces thread cleanly from returned ticket payload (T3)', async () => {
    mockCommon();
    const noteSpy = vi.spyOn(adminTicketsApi, 'addAdminSupportNote').mockResolvedValueOnce(AFTER_NOTE);
    const noteBody = AFTER_NOTE.notes[0].body;

    render(<AdminSupportView adminMe={mockAdminMe} />);
    expect(await screen.findByText('Invoice PDF is blank', {}, { timeout: 8000 })).toBeInTheDocument();

    fireEvent.click(await screen.findByRole('button', { name: /internal notes/i }, { timeout: 8000 }));

    const noteInput = await screen.findByPlaceholderText(
      /internal notes visible to staff only/i,
      {},
      { timeout: 8000 }
    );
    fireEvent.change(noteInput, { target: { value: noteBody } });
    fireEvent.click(screen.getByRole('button', { name: /save internal note/i }));

    await waitFor(
      () => {
        expect(noteSpy).toHaveBeenCalledWith(DETAIL_NEW.id, { body: noteBody });
      },
      { timeout: 8000 }
    );
    expect(await screen.findByText(noteBody, {}, { timeout: 8000 })).toBeInTheDocument();
  });

  it('resolves ticket without TOTP using optional closing message confirmation dialog (T4)', async () => {
    mockCommon();
    const resolveSpy = vi.spyOn(adminTicketsApi, 'resolveAdminSupportTicket').mockResolvedValueOnce();

    render(<AdminSupportView adminMe={mockAdminMe} />);

    fireEvent.click(await screen.findByRole('button', { name: /resolve ticket/i }, { timeout: 8000 }));

    expect(await screen.findByText(/resolve ticket T-1001/i, {}, { timeout: 8000 })).toBeInTheDocument();
    expect(screen.getByText('This sends the founder a closing email.')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('000000')).not.toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/optional closing message sent to founder/i), {
      target: { value: 'Your request has been completely taken care of. Have a nice day!' },
    });

    const confirmBtn = screen.getByRole('button', { name: /confirm resolution/i });
    expect(confirmBtn).toBeEnabled();
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(resolveSpy).toHaveBeenCalledWith(DETAIL_NEW.id, {
        message: 'Your request has been completely taken care of. Have a nice day!',
      });
    });
  });

  it('validates optional reopen reason (10-500 chars when provided) before submitting (T5)', async () => {
    mockCommon({ item: RESOLVED_ITEM, detail: RESOLVED_DETAIL });
    const reopenSpy = vi.spyOn(adminTicketsApi, 'reopenAdminSupportTicket').mockResolvedValueOnce();

    render(<AdminSupportView adminMe={mockAdminMe} />);

    fireEvent.click(await screen.findByRole('button', { name: /reopen ticket/i }, { timeout: 8000 }));

    const reasonInput = await screen.findByLabelText(/reason \(optional\)/i, {}, { timeout: 8000 });
    const confirmBtn = screen.getByRole('button', { name: /confirm reopen/i });

    // Empty optional reason is allowed
    expect(confirmBtn).toBeEnabled();

    // Too-short reason (5 chars) blocks submission with validation message
    fireEvent.change(reasonInput, { target: { value: 'short' } });
    expect(confirmBtn).toBeDisabled();
    expect(screen.getByText('Reason must be between 10 and 500 characters when provided.')).toBeInTheDocument();

    // Valid reason (10+ chars) re-enables and submits
    fireEvent.change(reasonInput, { target: { value: 'Founder reported the issue recurred.' } });
    expect(confirmBtn).toBeEnabled();
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(reopenSpy).toHaveBeenCalledWith(DETAIL_NEW.id, {
        reason: 'Founder reported the issue recurred.',
      });
    });
  });

  it('handles resolve error inline without breaking page state', async () => {
    mockCommon();
    // No capture exists for a resolve failure; the message shape is the generic {message} body.
    vi.spyOn(adminTicketsApi, 'resolveAdminSupportTicket').mockRejectedValueOnce(
      new ApiError(400, 'Bad Request', { message: 'Unable to resolve ticket due to pending invoice.' })
    );

    render(<AdminSupportView adminMe={mockAdminMe} />);

    fireEvent.click(await screen.findByRole('button', { name: /resolve ticket/i }, { timeout: 8000 }));
    fireEvent.click(await screen.findByRole('button', { name: /confirm resolution/i }, { timeout: 8000 }));

    expect(
      await screen.findByText('Unable to resolve ticket due to pending invoice.', {}, { timeout: 8000 })
    ).toBeInTheDocument();
  });

  describe('revoked staff (404 {detail:"Not Found"})', () => {
    it.each(['list', 'detail', 'reply'])(
      'calls onPotentialRevoke and shows no error banner when the %s call is rejected',
      async (which) => {
        mockCommon();
        const onPotentialRevoke = vi.fn().mockReturnValue(true);
        if (which === 'list') {
          vi.spyOn(adminTicketsApi, 'getAdminSupportTickets').mockRejectedValue(REVOKED_404);
        } else if (which === 'detail') {
          vi.spyOn(adminTicketsApi, 'getAdminSupportTicket').mockRejectedValue(REVOKED_404);
        } else {
          vi.spyOn(adminTicketsApi, 'replyAdminSupportTicket').mockRejectedValue(REVOKED_404);
        }

        render(<AdminSupportView adminMe={mockAdminMe} onPotentialRevoke={onPotentialRevoke} />);

        if (which === 'reply') {
          const input = await screen.findByPlaceholderText(/type reply to founder/i, {}, { timeout: 8000 });
          fireEvent.change(input, { target: { value: 'Looking into it.' } });
          fireEvent.click(screen.getByRole('button', { name: /send reply/i }));
        }

        await waitFor(() => expect(onPotentialRevoke).toHaveBeenCalledWith(REVOKED_404), { timeout: 8000 });
        await waitFor(() => expect(screen.queryByText('Sending...')).not.toBeInTheDocument());
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(screen.queryByText('Failed to load tickets.')).not.toBeInTheDocument();
        expect(screen.queryByText('Failed to load ticket thread.')).not.toBeInTheDocument();
        expect(screen.queryByText('Failed to send reply.')).not.toBeInTheDocument();
      }
    );
  });

  it('resolved ticket: disables Priority and Assignee, hides Assign to me, replaces reply form, never alerts', async () => {
    mockCommon({ item: RESOLVED_ITEM, detail: RESOLVED_DETAIL });
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});

    render(<AdminSupportView adminMe={mockAdminMe} />);

    expect(
      await screen.findByText('This ticket is resolved. Reopen it to reply.', {}, { timeout: 8000 })
    ).toBeInTheDocument();
    expect(screen.getByDisplayValue('P2 - High')).toBeDisabled();
    expect(screen.getByDisplayValue('Unassigned')).toBeDisabled();
    expect(screen.queryByRole('button', { name: /assign to me/i })).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/type reply to founder/i)).not.toBeInTheDocument();
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('priority change updates the detail from the PATCH response; a rejection shows an inline alert, not alert()', async () => {
    mockCommon();
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const prioSpy = vi
      .spyOn(adminTicketsApi, 'updateAdminSupportPriority')
      .mockResolvedValueOnce(AFTER_PRIORITY)
      .mockRejectedValueOnce(new ApiError(409, 'Conflict', replyOnResolvedJson));

    render(<AdminSupportView adminMe={mockAdminMe} />);

    const select = await screen.findByDisplayValue('P2 - High', {}, { timeout: 8000 });
    fireEvent.change(select, { target: { value: 'P1' } });

    await waitFor(() => expect(prioSpy).toHaveBeenCalledWith(DETAIL_NEW.id, 'P1'));
    // The PATCH response also carries the assignee, so the detail follows it.
    expect(await screen.findByDisplayValue('P1 - Critical')).toBeInTheDocument();
    expect(screen.getByDisplayValue(AFTER_PRIORITY.assignee!.name)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    fireEvent.change(screen.getByDisplayValue('P1 - Critical'), { target: { value: 'P3' } });
    const alertBox = await screen.findByRole('alert');
    expect(alertBox).toHaveTextContent(replyOnResolvedJson.error.message);
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('reply textarea is capped at 5000 characters and shows a counter', async () => {
    mockCommon();

    render(<AdminSupportView adminMe={mockAdminMe} />);

    const input = await screen.findByPlaceholderText(/type reply to founder/i, {}, { timeout: 8000 });
    expect(input).toHaveAttribute('maxlength', '5000');
    expect(screen.getByText(/0 \/ 5000/)).toBeInTheDocument();
    fireEvent.change(input, { target: { value: 'hello' } });
    expect(screen.getByText(/5 \/ 5000/)).toBeInTheDocument();
  });

  it('renders "Deleted user" for a founder message whose author is null', async () => {
    const detail: Detail = {
      ...DETAIL_NEW,
      // Author removed: existing key overridden with null.
      messages: [{ ...DETAIL_NEW.messages[0], author: null }],
    };
    mockCommon({ detail });

    render(<AdminSupportView adminMe={mockAdminMe} />);

    expect(await screen.findByText('Deleted user', {}, { timeout: 8000 })).toBeInTheDocument();
    expect(screen.getByText(/The PDF export of invoice INV-0004 comes out blank/)).toBeInTheDocument();
  });
});
