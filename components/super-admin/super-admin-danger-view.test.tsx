import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { configure, render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { SuperAdminDangerView } from './super-admin-danger-view';
import * as danger from '@/lib/api/admin-danger';
import * as session from '@/lib/auth/session';
import { ApiError } from '@/lib/api/client';
// Verbatim captures from cofoundaz-api/e2e/_captures/admin_danger_zone.
import overviewCap from '@/test/fixtures/admin/admin_danger_zone/danger_zone_overview.json';
import listAll from '@/test/fixtures/admin/admin_danger_zone/approvals_list_all.json';
import createdCap from '@/test/fixtures/admin/admin_danger_zone/request_created.json';
import ownRefused from '@/test/fixtures/admin/admin_danger_zone/approve_own_request_refused.json';
import alreadyDecided from '@/test/fixtures/admin/admin_danger_zone/approve_already_decided.json';
import notOn from '@/test/fixtures/admin/admin_danger_zone/maintenance_disable_when_off.json';
import wrongCode from '@/test/fixtures/admin/admin_danger_zone/request_wrong_code.json';
import approvedMaint from '@/test/fixtures/admin/admin_danger_zone/request_approved_maintenance_on.json';
import signoutApproved from '@/test/fixtures/admin/admin_danger_zone/signout_approved.json';
import afterSignout from '@/test/fixtures/admin/admin_danger_zone/danger_zone_after_signout.json';
import statusOn from '@/test/fixtures/admin/admin_danger_zone/status_on.json';
import founder404 from '@/test/fixtures/admin/admin_danger_zone/danger_zone_founder_404.json';

// The confirm dialog renders after several awaited fetches; on a loaded CI runner that can pass
// Testing Library's 1 s default, so this file waits up to 5 s. A test makes several such waits,
// so each test gets 20 s instead of vitest's 5 s default (a passing test is no slower).
configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20_000 });

const OVERVIEW = overviewCap.data as danger.DangerZoneOverview;
const ALL = listAll.data.requests as danger.ApprovalRequest[];
const REQUESTER = ALL[0].requested_by.user_id; // account A
const APPROVER = OVERVIEW.eligible_approvers[0]; // account B
const A = { user_id: REQUESTER, email: ALL[0].requested_by.email, role: 'super_admin' as const, scopes: [] };
const B = { user_id: APPROVER.user_id, email: APPROVER.email, role: 'super_admin' as const, scopes: [] };
const PENDING = ALL.filter((r) => r.status === 'pending');
const apiError = (status: number, body: unknown) => new ApiError(status, 'err', body);

function mount(me = A, onAccessLost = vi.fn()) {
  render(<SuperAdminDangerView currentStaff={me} onAccessLost={onAccessLost} />);
  return onAccessLost;
}
async function fill(code = '123456', reason = 'Because the incident needs it') {
  fireEvent.change(await screen.findByLabelText(/^Reason/), { target: { value: reason } });
  fireEvent.change(screen.getByLabelText(/Authenticator code/), { target: { value: code } });
}
const submit = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }));

// The request buttons render disabled until the overview loads. Clicking one too early is a no-op and the
// dialog never opens, so wait until it is enabled before clicking.
async function openRequestDialog(name: string) {
  const button = await screen.findByRole('button', { name });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
}

describe('SuperAdminDangerView', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(danger, 'getDangerZone').mockResolvedValue(OVERVIEW);
    vi.spyOn(danger, 'listApprovals').mockResolvedValue({ requests: PENDING, next_cursor: null });
  });
  afterEach(() => vi.restoreAllMocks());

  it('shows the overview from the API: maintenance off, never signed out, waiting count', async () => {
    mount();
    expect(await screen.findByText('Off')).toBeInTheDocument();
    expect(screen.getByText('Never')).toBeInTheDocument();
    expect(screen.queryByText(/rotate|purge/i)).not.toBeInTheDocument();
    expect(danger.listApprovals).toHaveBeenCalledWith({ status: 'pending' });
  });

  it('shows the time of the last global sign-out', async () => {
    vi.mocked(danger.getDangerZone).mockResolvedValue(afterSignout.data as danger.DangerZoneOverview);
    mount();
    await screen.findByText('Off');
    expect(screen.queryByText('Never')).not.toBeInTheDocument();
  });

  it('with no second Super Admin both request buttons are disabled and say why', async () => {
    vi.mocked(danger.getDangerZone).mockResolvedValue({ ...OVERVIEW, eligible_approvers: [] });
    mount();
    expect(await screen.findByText('Another active Super Admin is needed to approve this.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Turn on maintenance mode' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Sign everyone out' })).toBeDisabled();
  });

  it('requests maintenance with a message and a designated approver, then toasts and refetches', async () => {
    const create = vi.spyOn(danger, 'requestApproval').mockResolvedValue(createdCap.data as danger.ApprovalRequest);
    mount();
    await openRequestDialog('Turn on maintenance mode');
    expect(await screen.findByText(/Every founder's saves are blocked until someone switches maintenance off/)).toBeInTheDocument();
    const select = (await screen.findByLabelText('Approver')) as HTMLSelectElement;
    expect(select.options[0].textContent).toBe('Any other Super Admin');
    await waitFor(() => expect(select.options.length).toBeGreaterThan(1));
    fireEvent.change(select, { target: { value: APPROVER.user_id } });
    fireEvent.change(screen.getByLabelText(/Message founders/), { target: { value: 'Back by 10:00 WAT' } });
    await fill();
    submit('Send request');
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create).toHaveBeenCalledWith({
      action: 'maintenance_enable',
      reason: 'Because the incident needs it',
      totp_code: '123456',
      message: 'Back by 10:00 WAT',
      approver_user_id: APPROVER.user_id,
    });
    expect(await screen.findByText(/Request sent\. It runs when another Super Admin approves it, and expires in 60 minutes\./)).toBeInTheDocument();
    expect(vi.mocked(danger.getDangerZone).mock.calls.length).toBeGreaterThan(1);
  });

  it('the sign-out request has no message field and sends no approver for "Any"', async () => {
    const create = vi.spyOn(danger, 'requestApproval').mockResolvedValue(createdCap.data as danger.ApprovalRequest);
    mount();
    await openRequestDialog('Sign everyone out');
    expect(await screen.findByText(/including you once it's approved/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Message founders/)).not.toBeInTheDocument();
    await fill();
    submit('Send request');
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0][0].approver_user_id).toBeUndefined();
    expect(create.mock.calls[0][0].message).toBeUndefined();
  });

  it('blocks a message over 280 characters', async () => {
    mount();
    await openRequestDialog('Turn on maintenance mode');
    fireEvent.change(await screen.findByLabelText(/Message founders/), { target: { value: 'x'.repeat(281) } });
    await fill();
    expect(screen.getByRole('button', { name: 'Send request' })).toBeDisabled();
  });

  it('shows the API message for a duplicate request and keeps the dialog open', async () => {
    vi.spyOn(danger, 'requestApproval').mockRejectedValue(
      apiError(409, { error: { code: 'APPROVAL_ALREADY_PENDING', message: 'You already have an open request for this. Cancel it or wait for an answer.' } })
    );
    mount();
    await openRequestDialog('Sign everyone out');
    await fill();
    submit('Send request');
    expect(await screen.findByText('You already have an open request for this. Cancel it or wait for an answer.')).toBeInTheDocument();
    await waitFor(() => expect(vi.mocked(danger.listApprovals).mock.calls.length).toBeGreaterThan(1)); // 409: refetch
  });

  it('a wrong authenticator code shows the shared dialog message and does not sign anyone out', async () => {
    vi.spyOn(danger, 'requestApproval').mockRejectedValue(apiError(403, wrongCode));
    const clear = vi.spyOn(session, 'clearSession');
    mount();
    await openRequestDialog('Sign everyone out');
    await fill();
    submit('Send request');
    expect(await screen.findByText(/already used or isn't right/)).toBeInTheDocument();
    expect(clear).not.toHaveBeenCalled();
  });

  it('the requester sees Cancel but no Approve or Reject on their own pending row', async () => {
    mount(A);
    await screen.findByTestId('approval-row');
    expect(screen.getByRole('button', { name: 'Cancel request' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument();
    expect(screen.getByText(/\(you\)/)).toBeInTheDocument();
    // If forced anyway, the API's own refusal text is what the dialog shows.
    expect(ownRefused.error.code).toBe('CANNOT_DECIDE_OWN_REQUEST');
  });

  it('cancels your own request through the step-up dialog', async () => {
    const cancel = vi.spyOn(danger, 'cancelRequest').mockResolvedValue({ ...PENDING[0], status: 'cancelled' });
    mount(A);
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel request' }));
    await fill();
    fireEvent.click(await screen.findByRole('button', { name: 'Withdraw request' }));
    await waitFor(() => expect(cancel).toHaveBeenCalledWith(PENDING[0].id, { reason: 'Because the incident needs it', totp_code: '123456' }));
    expect(await screen.findByText('Request cancelled.')).toBeInTheDocument();
  });

  it('the other Super Admin can approve and reject, and a reject sends the reason', async () => {
    const reject = vi.spyOn(danger, 'rejectRequest').mockResolvedValue({ ...PENDING[0], status: 'rejected' });
    mount(B);
    await screen.findByTestId('approval-row');
    expect(screen.queryByRole('button', { name: 'Cancel request' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    await fill();
    fireEvent.click(screen.getAllByRole('button', { name: 'Reject' }).at(-1)!);
    await waitFor(() => expect(reject).toHaveBeenCalled());
  });

  it('a request designated to someone else shows no decision buttons to a third Super Admin', async () => {
    const third = { ...B, user_id: 'third-user-placeholder' };
    vi.mocked(danger.listApprovals).mockResolvedValue({ requests: [ { ...PENDING[0], designated_approver: APPROVER } ], next_cursor: null });
    mount(third);
    await screen.findByTestId('approval-row');
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
    expect(screen.getByText(/Waiting for/)).toBeInTheDocument();
  });

  it('approving a global sign-out clears the session and lands on /login with the notice', async () => {
    const approve = vi.spyOn(danger, 'approveRequest').mockResolvedValue({
      ...PENDING[0],
      status: 'approved',
      outcome: signoutApproved.data.outcome,
    } as danger.ApprovalRequest);
    const clear = vi.spyOn(session, 'clearSession').mockImplementation(() => {});
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    mount(B);
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    expect(await screen.findByText(/including you once it's approved/)).toBeInTheDocument();
    await fill();
    fireEvent.click(screen.getAllByRole('button', { name: 'Approve' }).at(-1)!);
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/login?session=signedout'));
    expect(approve).toHaveBeenCalled();
    expect(clear).toHaveBeenCalledWith({ broadcast: true });
    // No refetch after our own session died.
    expect(vi.mocked(danger.getDangerZone)).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it('approving maintenance stays on the page and refetches', async () => {
    vi.spyOn(danger, 'approveRequest').mockResolvedValue(approvedMaint.data as danger.ApprovalRequest);
    vi.mocked(danger.listApprovals).mockResolvedValue({ requests: [{ ...PENDING[0], action: 'maintenance_enable' }], next_cursor: null });
    mount(B);
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    await fill();
    fireEvent.click(screen.getAllByRole('button', { name: 'Approve' }).at(-1)!);
    expect(await screen.findByText('Approved. Maintenance mode is on.')).toBeInTheDocument();
  });

  it('APPROVAL_NOT_PENDING shows the message and refetches the list', async () => {
    vi.spyOn(danger, 'rejectRequest').mockRejectedValue(apiError(409, alreadyDecided));
    mount(B);
    fireEvent.click(await screen.findByRole('button', { name: 'Reject' }));
    await fill();
    fireEvent.click(screen.getAllByRole('button', { name: 'Reject' }).at(-1)!);
    expect(await screen.findByText('That request is already rejected.')).toBeInTheDocument();
    await waitFor(() => expect(vi.mocked(danger.listApprovals).mock.calls.length).toBeGreaterThan(1));
  });

  it('when maintenance is on it offers a one-person Turn off with no approver select', async () => {
    vi.mocked(danger.getDangerZone).mockResolvedValue({
      ...OVERVIEW,
      maintenance: statusOn.data.maintenance,
    });
    const off = vi.spyOn(danger, 'disableMaintenance').mockResolvedValue({ enabled: false, message: null, since: null });
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Turn maintenance off' }));
    expect(screen.queryByLabelText('Approver')).not.toBeInTheDocument();
    await fill();
    fireEvent.click(screen.getAllByRole('button', { name: 'Turn maintenance off' }).at(-1)!);
    await waitFor(() => expect(off).toHaveBeenCalledWith({ reason: 'Because the incident needs it', totp_code: '123456' }));
    expect(await screen.findByText('Maintenance is off.')).toBeInTheDocument();
  });

  it('MAINTENANCE_NOT_ON shows the API message and refetches', async () => {
    vi.mocked(danger.getDangerZone).mockResolvedValue({ ...OVERVIEW, maintenance: statusOn.data.maintenance });
    vi.spyOn(danger, 'disableMaintenance').mockRejectedValue(apiError(409, notOn));
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Turn maintenance off' }));
    await fill();
    fireEvent.click(screen.getAllByRole('button', { name: 'Turn maintenance off' }).at(-1)!);
    expect(await screen.findByText("Maintenance mode isn't on.")).toBeInTheDocument();
  });

  it('filter chips reload by status, and Load more follows meta.next_cursor', async () => {
    vi.mocked(danger.listApprovals)
      .mockResolvedValueOnce({ requests: PENDING, next_cursor: null })
      .mockResolvedValueOnce({ requests: ALL.slice(1, 3), next_cursor: 'cursor-1' })
      .mockResolvedValueOnce({ requests: ALL.slice(3), next_cursor: null });
    mount();
    await screen.findByTestId('approval-row');
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    await waitFor(() => expect(danger.listApprovals).toHaveBeenLastCalledWith({ status: undefined }));
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
    await waitFor(() => expect(danger.listApprovals).toHaveBeenLastCalledWith({ status: undefined, cursor: 'cursor-1' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument());
    expect(screen.getAllByTestId('approval-row')).toHaveLength(ALL.length - 1);
  });

  it('settled rows show who decided and why, and have no actions', async () => {
    const rejected = ALL.find((r) => r.status === 'rejected')!;
    vi.mocked(danger.listApprovals).mockResolvedValue({ requests: [rejected, { ...rejected, id: 'exp', status: 'expired', decided_by: null }], next_cursor: null });
    mount();
    const rows = await screen.findAllByTestId('approval-row');
    expect(rows[0]).toHaveTextContent(/Rejected by/);
    expect(rows[0]).toHaveTextContent(rejected.decision_reason!);
    expect(rows[1]).toHaveTextContent(/Expired/);
    expect(screen.queryByRole('button', { name: /^(Approve|Reject|Cancel request)$/ })).not.toBeInTheDocument();
  });

  it('the hidden 404 leaves the console without a message', async () => {
    vi.mocked(danger.getDangerZone).mockRejectedValue(apiError(404, founder404));
    const lost = mount();
    await waitFor(() => expect(lost).toHaveBeenCalled());
    expect(screen.queryByText(/not found/i)).not.toBeInTheDocument();
  });
});
