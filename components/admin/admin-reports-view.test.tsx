import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { AdminReportsView } from './admin-reports-view';
import * as adminReportsApi from '@/lib/api/admin-reports';
import { ApiError } from '@/lib/api/client';
import type { AdminMeResponse } from '@/lib/api/admin';
import countsJson from '@/test/fixtures/admin/admin_reports/counts.json';
import listOpenJson from '@/test/fixtures/admin/admin_reports/list_open_search_workspace.json';
import listClosedJson from '@/test/fixtures/admin/admin_reports/list_closed_tab.json';
import detailAiJson from '@/test/fixtures/admin/admin_reports/detail_ai_message.json';
import detailCommentJson from '@/test/fixtures/admin/admin_reports/detail_comment.json';
import dismissJson from '@/test/fixtures/admin/admin_reports/dismiss.json';
import escalateJson from '@/test/fixtures/admin/admin_reports/escalate.json';
import escalateAgain409Json from '@/test/fixtures/admin/admin_reports/escalate_again_409.json';
import dismissEscalated403Json from '@/test/fixtures/admin/admin_reports/dismiss_escalated_by_moderator_403.json';
import removeEscalated403Json from '@/test/fixtures/admin/admin_reports/remove_escalated_by_moderator_403.json';

type Detail = adminReportsApi.AdminReportDetail;
type Summary = adminReportsApi.AdminReportSummary;

const superAdminMe: AdminMeResponse = {
  user_id: 'sa-1',
  role: 'super_admin',
  scopes: [],
  email: 'superadmin@example.com',
};

const moderatorMe: AdminMeResponse = {
  user_id: 'mod-1',
  role: 'admin',
  scopes: ['moderation'],
  email: 'mod@example.com',
};

const COUNTS = countsJson.data as adminReportsApi.AdminReportsCounts;
const OPEN_LIST = {
  reports: listOpenJson.data.reports as unknown as Summary[],
  next_cursor: listOpenJson.meta.next_cursor,
};
const CLOSED_LIST = {
  reports: listClosedJson.data.reports as unknown as Summary[],
  next_cursor: listClosedJson.meta.next_cursor,
};
const DETAIL_AI = detailAiJson.data as unknown as Detail;
const DETAIL_COMMENT = detailCommentJson.data as unknown as Detail;
const AFTER_DISMISS = dismissJson.data as unknown as Detail;
const AFTER_ESCALATE = escalateJson.data as unknown as Detail;

const REASON_PLACEHOLDER = /State the internal reason for this decision/i;

async function waitForDetail() {
  await screen.findByText('Reported Snippet', {}, { timeout: 5000 });
}

async function openReasonDialog(openLabel: string | RegExp, submitLabel: string, reason: string) {
  fireEvent.click(await screen.findByRole('button', { name: openLabel }));
  const input = await screen.findByPlaceholderText(REASON_PLACEHOLDER);
  fireEvent.change(input, { target: { value: reason } });
  const btns = screen.getAllByRole('button', { name: submitLabel });
  fireEvent.click(btns[btns.length - 1]);
}

async function submitStepUpDialog(openLabel: RegExp, submitLabel: string, reason: string) {
  fireEvent.click(await screen.findByRole('button', { name: openLabel }));
  fireEvent.change(await screen.findByPlaceholderText(/Explain why this action is being taken/i), {
    target: { value: reason },
  });
  fireEvent.change(screen.getByPlaceholderText('000000'), { target: { value: '123456' } });
  fireEvent.click(screen.getByRole('button', { name: submitLabel }));
}

describe('AdminReportsView', { timeout: 15000 }, () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(adminReportsApi, 'getAdminReportsCounts').mockResolvedValue(COUNTS);
    vi.spyOn(adminReportsApi, 'getAdminReports').mockResolvedValue(OPEN_LIST);
    vi.spyOn(adminReportsApi, 'getAdminReport').mockResolvedValue(DETAIL_AI);
  });

  it('renders counts, list items, and detail pane (SO1: AI Co-Founder for null author)', async () => {
    // reports_on_item overridden to 2 on a captured detail so the multi-reporter banner is exercised.
    vi.spyOn(adminReportsApi, 'getAdminReport').mockResolvedValue({ ...DETAIL_AI, reports_on_item: 2 });
    render(<AdminReportsView adminMe={superAdminMe} />);

    expect(await screen.findByText('Content Moderation & Reports')).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByText('Report Co').length).toBeGreaterThan(0));
    // 2 list items + the type filter button
    expect(screen.getAllByText('AI reply').length).toBe(3);
    expect(screen.getAllByText('Comment').length).toBeGreaterThan(0);

    expect(screen.getByRole('button', { name: /^open/i }).textContent).toContain('3');
    expect(screen.getByRole('button', { name: /^escalated/i }).textContent).toContain('0');
    expect(screen.getByRole('button', { name: /^closed/i }).textContent).toContain('6');

    await waitForDetail();
    expect(screen.getByText('AI Co-Founder')).toBeInTheDocument();
    expect(screen.getByText(/2 people reported this content/i)).toBeInTheDocument();
    expect(screen.getByText(/Wrong figures/)).toBeInTheDocument();
  });

  it('D14: hides stale Dismiss/Escalate/Remove buttons immediately after dismissing a report while on Open tab', async () => {
    const dismissSpy = vi.spyOn(adminReportsApi, 'dismissAdminReport').mockResolvedValue(undefined);
    const getReportSpy = vi
      .spyOn(adminReportsApi, 'getAdminReport')
      .mockResolvedValueOnce(DETAIL_AI)
      .mockResolvedValue(AFTER_DISMISS);

    render(<AdminReportsView adminMe={superAdminMe} />);
    await screen.findByRole('button', { name: 'Dismiss Report' });

    await openReasonDialog('Dismiss Report', 'Dismiss Report', 'Valid explanation that this did not violate policy.');

    await waitFor(() => {
      expect(dismissSpy).toHaveBeenCalledWith(DETAIL_AI.id, {
        reason: 'Valid explanation that this did not violate policy.',
      });
      expect(getReportSpy).toHaveBeenCalledTimes(2);
    });

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Dismiss Report' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Escalate to Super Admin/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Remove Content/i })).not.toBeInTheDocument();
    });
  });

  it('shows a success notice (role=status) after Dismiss', async () => {
    vi.spyOn(adminReportsApi, 'dismissAdminReport').mockResolvedValue(undefined);
    render(<AdminReportsView adminMe={superAdminMe} />);
    await screen.findByRole('button', { name: 'Dismiss Report' });

    await openReasonDialog('Dismiss Report', 'Dismiss Report', 'Valid explanation that this did not violate policy.');

    expect(await screen.findByRole('status')).toHaveTextContent('Report dismissed.');
  });

  it('allows escalating a report with reason and shows a success notice', async () => {
    const escalateSpy = vi.spyOn(adminReportsApi, 'escalateAdminReport').mockResolvedValue(undefined);
    vi.spyOn(adminReportsApi, 'getAdminReport')
      .mockResolvedValueOnce(DETAIL_AI)
      .mockResolvedValue({ ...AFTER_ESCALATE, id: DETAIL_AI.id });

    render(<AdminReportsView adminMe={superAdminMe} />);
    await screen.findByRole('button', { name: /Escalate to Super Admin/i });

    await openReasonDialog(
      /Escalate to Super Admin/i,
      'Escalate to Super Admin',
      'Need second opinion on potentially harmful tax advice.'
    );

    await waitFor(() => {
      expect(escalateSpy).toHaveBeenCalledWith(DETAIL_AI.id, {
        reason: 'Need second opinion on potentially harmful tax advice.',
      });
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Report escalated to a Super Admin.');
  });

  it('409 ALREADY_ESCALATED shows a notice and no error in the dialog', async () => {
    vi.spyOn(adminReportsApi, 'escalateAdminReport').mockRejectedValue(
      new ApiError(409, 'Conflict', escalateAgain409Json)
    );
    render(<AdminReportsView adminMe={superAdminMe} />);
    await screen.findByRole('button', { name: /Escalate to Super Admin/i });

    await openReasonDialog(
      /Escalate to Super Admin/i,
      'Escalate to Super Admin',
      'Need second opinion on potentially harmful tax advice.'
    );

    expect(await screen.findByRole('status')).toHaveTextContent('This report was already escalated.');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('allows removing content (reason + TOTP), shows a notice, and isolates post-action reload errors', async () => {
    const removeSpy = vi.spyOn(adminReportsApi, 'removeAdminReportContent').mockResolvedValue(undefined);
    vi.spyOn(adminReportsApi, 'getAdminReport')
      .mockResolvedValueOnce(DETAIL_AI)
      .mockRejectedValueOnce(new Error('Transient reload failure'));

    render(<AdminReportsView adminMe={superAdminMe} />);
    fireEvent.click(await screen.findByRole('button', { name: /Remove Content/i }));

    expect(
      await screen.findByText(
        "The author will see 'Removed by moderation'. This closes every report on this item. You can restore it later."
      )
    ).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/Explain why this action is being taken/i), {
      target: { value: 'Contains severe policy violations and misleading advice.' },
    });
    fireEvent.change(screen.getByPlaceholderText('000000'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Remove content' }));

    await waitFor(() => {
      expect(removeSpy).toHaveBeenCalledWith(DETAIL_AI.id, {
        reason: 'Contains severe policy violations and misleading advice.',
        totp_code: '123456',
      });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Content removed.');
  });

  it('enforces R7: non-super-admin on escalated report sees "Waiting for a Super Admin" with actions hidden', async () => {
    vi.spyOn(adminReportsApi, 'getAdminReport').mockResolvedValue(AFTER_ESCALATE);

    render(<AdminReportsView adminMe={moderatorMe} />);

    expect(await screen.findByText('Waiting for a Super Admin')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Dismiss Report' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Remove Content/i })).toBeNull();
  });

  describe('author rendering (SO1)', () => {
    it('renders the captured author name and never an author email or raw HTML', async () => {
      // Captured comment detail with only the snippet swapped for markup, to prove it renders as text.
      vi.spyOn(adminReportsApi, 'getAdminReport').mockResolvedValue({
        ...DETAIL_COMMENT,
        snippet: '<b>x</b>',
      });
      const { container } = render(<AdminReportsView adminMe={superAdminMe} />);

      expect(await screen.findByText('A team member')).toBeInTheDocument();
      expect(screen.getByText('<b>x</b>')).toBeInTheDocument();
      expect(container.querySelector('b')).toBeNull();
      // The capture's author object has no email, and none may be rendered for the author.
      expect(detailCommentJson.data.author).not.toHaveProperty('email');
      expect(screen.getByText('Workspace member')).toBeInTheDocument();
    });
  });

  describe('Restore visibility', () => {
    // Captured comment detail forced to status 'removed' (a state the captures only have on other ids).
    const REMOVED_PLAIN: Detail = { ...DETAIL_COMMENT, status: 'removed' };
    // Same, with the escalation fields from the captured escalate response.
    const REMOVED_ESCALATED: Detail = {
      ...REMOVED_PLAIN,
      escalated_at: AFTER_ESCALATE.escalated_at,
      escalation_reason: AFTER_ESCALATE.escalation_reason,
    };

    it('hides Restore from a moderator on a removed report that went through escalation', async () => {
      vi.spyOn(adminReportsApi, 'getAdminReport').mockResolvedValue(REMOVED_ESCALATED);
      render(<AdminReportsView adminMe={moderatorMe} />);

      await waitForDetail();
      expect(screen.getByText('Removed')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Restore Content/i })).toBeNull();
    });

    it('shows Restore to a Super Admin on a removed escalated report', async () => {
      vi.spyOn(adminReportsApi, 'getAdminReport').mockResolvedValue(REMOVED_ESCALATED);
      render(<AdminReportsView adminMe={superAdminMe} />);

      expect(await screen.findByRole('button', { name: /Restore Content/i })).toBeInTheDocument();
    });

    it('shows Restore to a moderator on a removed report with no escalation', async () => {
      vi.spyOn(adminReportsApi, 'getAdminReport').mockResolvedValue(REMOVED_PLAIN);
      render(<AdminReportsView adminMe={moderatorMe} />);

      expect(await screen.findByRole('button', { name: /Restore Content/i })).toBeInTheDocument();
    });

    it('restores content on the Closed tab and shows a notice', async () => {
      const removed = { ...DETAIL_AI, id: CLOSED_LIST.reports[1].id, status: 'removed' as const };
      vi.spyOn(adminReportsApi, 'getAdminReport').mockResolvedValue(removed);
      vi.spyOn(adminReportsApi, 'getAdminReports').mockImplementation(async (params) =>
        params.tab === 'closed' ? CLOSED_LIST : OPEN_LIST
      );
      const restoreSpy = vi.spyOn(adminReportsApi, 'restoreAdminReportContent').mockResolvedValue(undefined);

      render(<AdminReportsView adminMe={superAdminMe} />);
      fireEvent.click(await screen.findByRole('button', { name: /closed/i }));

      await submitStepUpDialog(
        /Restore Content/i,
        'Restore content',
        'Content restored after author appeal verification.'
      );

      await waitFor(() => {
        expect(restoreSpy).toHaveBeenCalledWith(removed.id, {
          reason: 'Content restored after author appeal verification.',
          totp_code: '123456',
        });
      });
      expect(await screen.findByRole('status')).toHaveTextContent('Content restored.');
    });
  });

  describe('onPotentialRevoke', () => {
    it('is called with the list error, and the banner is suppressed when it returns true', async () => {
      const err = new ApiError(403, 'Forbidden', dismissEscalated403Json);
      vi.spyOn(adminReportsApi, 'getAdminReports').mockRejectedValue(err);
      const onRevoke = vi.fn().mockReturnValue(true);

      render(<AdminReportsView adminMe={superAdminMe} onPotentialRevoke={onRevoke} />);

      await waitFor(() => expect(onRevoke).toHaveBeenCalledWith(err));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('shows the server message banner for a list error when it returns false', async () => {
      const err = new ApiError(403, 'Forbidden', dismissEscalated403Json);
      vi.spyOn(adminReportsApi, 'getAdminReports').mockRejectedValue(err);
      const onRevoke = vi.fn().mockReturnValue(false);

      render(<AdminReportsView adminMe={superAdminMe} onPotentialRevoke={onRevoke} />);

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Only a Super Admin can decide an escalated report.'
      );
      expect(onRevoke).toHaveBeenCalledWith(err);
    });

    it('is called with the detail error, and no banner when it returns true', async () => {
      const err = new ApiError(403, 'Forbidden', dismissEscalated403Json);
      vi.spyOn(adminReportsApi, 'getAdminReport').mockRejectedValue(err);
      const onRevoke = vi.fn().mockReturnValue(true);

      render(<AdminReportsView adminMe={superAdminMe} onPotentialRevoke={onRevoke} />);

      await waitFor(() => expect(onRevoke).toHaveBeenCalledWith(err));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('is called with the dismiss error; true closes silently, false shows the error in the dialog', async () => {
      const err = new ApiError(403, 'Forbidden', dismissEscalated403Json);
      vi.spyOn(adminReportsApi, 'dismissAdminReport').mockRejectedValue(err);
      const onRevoke = vi.fn().mockReturnValue(false);

      const { unmount } = render(<AdminReportsView adminMe={superAdminMe} onPotentialRevoke={onRevoke} />);
      await screen.findByRole('button', { name: 'Dismiss Report' });
      await openReasonDialog('Dismiss Report', 'Dismiss Report', 'Valid explanation that this did not violate policy.');

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Only a Super Admin can decide an escalated report.');
      expect(onRevoke).toHaveBeenCalledWith(err);
      unmount();

      const revoked = vi.fn().mockReturnValue(true);
      render(<AdminReportsView adminMe={superAdminMe} onPotentialRevoke={revoked} />);
      await screen.findByRole('button', { name: 'Dismiss Report' });
      await openReasonDialog('Dismiss Report', 'Dismiss Report', 'Valid explanation that this did not violate policy.');

      await waitFor(() => expect(revoked).toHaveBeenCalledWith(err));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('is called with the remove error and no alert shows when it returns true', async () => {
      const err = new ApiError(403, 'Forbidden', removeEscalated403Json);
      vi.spyOn(adminReportsApi, 'removeAdminReportContent').mockRejectedValue(err);
      const onRevoke = vi.fn().mockReturnValue(true);

      render(<AdminReportsView adminMe={superAdminMe} onPotentialRevoke={onRevoke} />);
      await screen.findByRole('button', { name: /Remove Content/i });
      await submitStepUpDialog(/Remove Content/i, 'Remove content', 'Contains severe policy violations and misleading advice.');

      await waitFor(() => expect(onRevoke).toHaveBeenCalledWith(err));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('limits the search input to 120 characters', async () => {
    render(<AdminReportsView adminMe={superAdminMe} />);
    expect(await screen.findByLabelText('Search reports')).toHaveAttribute('maxLength', '120');
  });

  it('refetches counts when switching tab', async () => {
    const countsSpy = vi.spyOn(adminReportsApi, 'getAdminReportsCounts').mockResolvedValue(COUNTS);
    render(<AdminReportsView adminMe={superAdminMe} />);
    await waitFor(() => expect(countsSpy).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: /^escalated/i }));

    await waitFor(() => expect(countsSpy).toHaveBeenCalledTimes(2));
  });

  it('clears the notice when switching tab', async () => {
    vi.spyOn(adminReportsApi, 'dismissAdminReport').mockResolvedValue(undefined);
    render(<AdminReportsView adminMe={superAdminMe} />);
    await screen.findByRole('button', { name: 'Dismiss Report' });
    await openReasonDialog('Dismiss Report', 'Dismiss Report', 'Valid explanation that this did not violate policy.');
    const notice = await screen.findByRole('status');
    expect(within(notice).getByText('Report dismissed.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^closed/i }));

    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
  });
});
