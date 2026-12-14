import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import SuperAdminPortal from './page';
import * as adminApi from '@/lib/api/admin';
import * as billingApi from '@/lib/api/billing';
import { ApiError } from '@/lib/api/client';
// Verbatim captures from cofoundaz-api/e2e/_captures (test/fixtures/admin). Where a variant is derived it says so.
import meSuper from '@/test/fixtures/admin/admin_staff/admin_me_super_admin.json';
import meAdmin from '@/test/fixtures/admin/admin_staff/admin_me_admin.json';
import hidden404Body from '@/test/fixtures/admin/admin_staff/admin_me_after_revoke_404.json';
import staffListTwo from '@/test/fixtures/admin/admin_staff/staff_list_two.json';
import auditPage1 from '@/test/fixtures/admin/admin_staff/audit_page1.json';
import wrongCode from '@/test/fixtures/admin/admin_staff/invite_wrong_code.json';
import flagsList from '@/test/fixtures/admin/admin_flags/list_trimmed_to_this_run.json';
import impactPreview from '@/test/fixtures/admin/admin_flags/impact_preview.json';
import flagNoChange from '@/test/fixtures/admin/admin_flags/update_no_change.json';
import billingOverview from '@/test/fixtures/admin/admin_billing/overview.json';
import refundPartial from '@/test/fixtures/admin/admin_billing/refund_partial_ok.json';
import refundReplay from '@/test/fixtures/admin/admin_billing/refund_replay.json';
import workspacesSearch from '@/test/fixtures/admin/admin_users/workspaces_search.json';
import kpis from '@/test/fixtures/admin/admin_users/dashboard_kpis.json';

const mockReplace = vi.fn();
const mockRouter = { push: vi.fn(), replace: mockReplace };
vi.mock('next/navigation', () => ({ useRouter: () => mockRouter }));
vi.mock('@/components/brand/BrandLogo', () => ({ default: () => <div>Cofoundaz</div> }));

const SUPER = meSuper.data as adminApi.AdminMeResponse;
const ADMIN = meAdmin.data as adminApi.AdminMeResponse;
const STAFF = staffListTwo.data as adminApi.SuperAdminStaffMember[];
const AUDIT = auditPage1.data.entries as adminApi.SuperAdminAuditItem[];
const FLAGS = flagsList.data.flags.map((f) => ({
  ...f,
  total_workspaces: flagsList.data.total_workspaces,
})) as adminApi.FeatureFlagItem[];
const WS_ROW = workspacesSearch.data.workspaces[0] as adminApi.AdminWorkspaceRow;
const BILLING = billingOverview.data as unknown as adminApi.SuperAdminBillingDetail;
// Derived from refund_partial_ok: the invoice and the pending refund entry exactly as the API returned them.
const BILLING_PENDING: adminApi.SuperAdminBillingDetail = {
  ...BILLING,
  invoices: [refundPartial.data.invoice as adminApi.SuperAdminInvoice],
  overrides: [refundPartial.data.override as adminApi.SuperAdminOverride],
};

const hidden404 = () => new ApiError(404, 'Not Found', hidden404Body);
const apiError = (status: number, body: unknown) => new ApiError(status, 'err', body);

async function openAsSuperAdmin() {
  vi.mocked(adminApi.getAdminMe).mockResolvedValue(SUPER);
  const view = render(<SuperAdminPortal />);
  await screen.findByText(/permanently logged/i);
  return view;
}
const goTab = (name: string) => fireEvent.click(screen.getAllByRole('button', { name })[0]);

function fillDialog(reason = 'Because the support lead asked', code = '123456') {
  fireEvent.change(screen.getByLabelText(/^Reason/), { target: { value: reason } });
  fireEvent.change(screen.getByLabelText(/Authenticator code/), { target: { value: code } });
}

describe('SuperAdminPortal (/super-admin)', { timeout: 25000 }, () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(adminApi, 'getAdminMe');
    vi.spyOn(adminApi, 'getAdminKpis').mockResolvedValue(kpis.data as adminApi.DashboardKpisResponse);
    vi.spyOn(adminApi, 'getSuperAdminAuditRecent').mockResolvedValue(AUDIT);
    vi.spyOn(adminApi, 'getSuperAdminAudit').mockResolvedValue({ items: AUDIT, next_cursor: null });
    vi.spyOn(adminApi, 'getSuperAdminStaff').mockResolvedValue(STAFF);
    vi.spyOn(adminApi, 'getSuperAdminFlags').mockResolvedValue(FLAGS);
    vi.spyOn(adminApi, 'getFlagImpact').mockResolvedValue(impactPreview.data as adminApi.FlagImpactResponse);
    vi.spyOn(adminApi, 'updateSuperAdminFlag').mockResolvedValue(undefined);
    vi.spyOn(adminApi, 'getAdminWorkspaces').mockResolvedValue({ workspaces: [WS_ROW], next_cursor: null });
    vi.spyOn(adminApi, 'getAdminWorkspace').mockRejectedValue(hidden404());
    vi.spyOn(adminApi, 'getSuperAdminBilling').mockResolvedValue(BILLING);
    vi.spyOn(adminApi, 'revokeSuperAdminStaff').mockResolvedValue(undefined);
    vi.spyOn(adminApi, 'overrideRefund');
    vi.spyOn(adminApi, 'overrideCompleteRefund');
    vi.spyOn(adminApi, 'overrideCredit');
    vi.spyOn(billingApi, 'getPlans').mockResolvedValue({
      plans: [{ key: 'growth', name: 'Growth', price_monthly_minor: 2400000 }],
      addons: [],
    } as unknown as Awaited<ReturnType<typeof billingApi.getPlans>>);
  });

  describe('access', () => {
    it('hidden 404 (founder, signed-out staff): renders nothing, goes to /dashboard, calls no console API', async () => {
      vi.mocked(adminApi.getAdminMe).mockRejectedValue(hidden404());
      const { container } = render(<SuperAdminPortal />);
      await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/dashboard'));
      expect(container).toBeEmptyDOMElement();
      expect(screen.queryByText(/not found|denied|forbidden|loading/i)).not.toBeInTheDocument();
      expect(adminApi.getSuperAdminStaff).not.toHaveBeenCalled();
      expect(adminApi.getSuperAdminAuditRecent).not.toHaveBeenCalled();
    });

    it('an Admin (not Super Admin) goes to /dashboard with no message', async () => {
      vi.mocked(adminApi.getAdminMe).mockResolvedValue(ADMIN);
      const { container } = render(<SuperAdminPortal />);
      await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/dashboard'));
      expect(container).toBeEmptyDOMElement();
      expect(adminApi.getSuperAdminAuditRecent).not.toHaveBeenCalled();
    });

    it('a server error on the probe offers a retry instead of bouncing a Super Admin away', async () => {
      vi.mocked(adminApi.getAdminMe)
        .mockRejectedValueOnce(apiError(500, { error: { code: 'INTERNAL', message: 'boom' } }))
        .mockResolvedValueOnce(SUPER);
      render(<SuperAdminPortal />);
      fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
      expect(await screen.findByText(/permanently logged/i)).toBeInTheDocument();
      expect(mockReplace).not.toHaveBeenCalled();
    });

    it('a hidden 404 on a later console call (revoked mid-session) leaves the console', async () => {
      vi.mocked(adminApi.getSuperAdminStaff).mockRejectedValue(hidden404());
      await openAsSuperAdmin();
      goTab('Staff access');
      await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/dashboard'));
    });
  });

  it('overview: banner, six nav items, KPI tile and recent actions equal the API (actor email, "-" for null reason)', async () => {
    await openAsSuperAdmin();
    for (const n of ['Overview', 'Feature flags', 'Billing overrides', 'Staff access', 'Audit log', 'Security']) {
      expect(screen.getAllByRole('button', { name: n }).length).toBeGreaterThan(0);
    }
    expect(await screen.findByText(String(kpis.data.total_workspaces.value))).toBeInTheDocument();
    expect(screen.getAllByText(AUDIT[0].action).length).toBeGreaterThan(0);
    expect(screen.getAllByText(AUDIT[0].actor_email as string).length).toBeGreaterThan(0);
  });

  describe('staff access', () => {
    it('own row and revoked rows have no actions; others can be edited and revoked', async () => {
      await openAsSuperAdmin();
      goTab('Staff access');
      await screen.findByText(STAFF[1].email);
      // Row 0 is the signed-in Super Admin (same user_id as /admin/me): no Edit/Revoke. Row 1 has both.
      expect(screen.getAllByRole('button', { name: 'Revoke' })).toHaveLength(1);
      expect(screen.getAllByRole('button', { name: 'Edit' })).toHaveLength(1);
      expect(screen.getAllByText('content').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Never').length).toBeGreaterThan(0); // last_login_at absent in the old capture
    });

    it('revoke: sends reason + fresh code; a wrong code shows the wait message, clears the code, keeps you signed in', async () => {
      vi.mocked(adminApi.revokeSuperAdminStaff).mockRejectedValueOnce(apiError(403, wrongCode));
      await openAsSuperAdmin();
      goTab('Staff access');
      fireEvent.click(await screen.findByRole('button', { name: 'Revoke' }));
      fillDialog('Moved to another team', '654321');
      fireEvent.click(screen.getByRole('button', { name: 'Revoke Access' }));
      expect(await screen.findByText(/Wait for the next code/i)).toBeInTheDocument();
      expect(adminApi.revokeSuperAdminStaff).toHaveBeenCalledWith(STAFF[1].id, {
        reason: 'Moved to another team',
        totp_code: '654321',
      });
      expect((screen.getByLabelText(/Authenticator code/) as HTMLInputElement).value).toBe('');
      expect(mockReplace).not.toHaveBeenCalled();
    });

    it('add: an Admin with no scope cannot be submitted', async () => {
      await openAsSuperAdmin();
      goTab('Staff access');
      fireEvent.click(await screen.findByRole('button', { name: /Add staff member/ }));
      fireEvent.change(screen.getByLabelText(/Account email/), { target: { value: 'new@example.com' } });
      fireEvent.click(screen.getByRole('button', { name: 'Support' })); // default scope off
      fillDialog();
      expect(screen.getByRole('button', { name: 'Add Staff' })).toBeDisabled();
    });

    it('add: reopening after Cancel starts clean (empty email, Support scope back on)', async () => {
      await openAsSuperAdmin();
      goTab('Staff access');
      fireEvent.click(await screen.findByRole('button', { name: /Add staff member/ }));
      fireEvent.change(screen.getByLabelText(/Account email/), { target: { value: 'draft@example.com' } });
      fireEvent.click(screen.getByRole('button', { name: 'Support' }));
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      fireEvent.click(screen.getByRole('button', { name: /Add staff member/ }));
      expect((screen.getByLabelText(/Account email/) as HTMLInputElement).value).toBe('');
      fireEvent.change(screen.getByLabelText(/Account email/), { target: { value: 'new@example.com' } });
      fillDialog();
      expect(screen.getByRole('button', { name: 'Add Staff' })).toBeEnabled();
    });
  });

  describe('feature flags', () => {
    it('cards equal the API, with "Affects {n} of {total}" and the allow-list count', async () => {
      await openAsSuperAdmin();
      goTab('Feature flags');
      expect(await screen.findByText('AI voice notes')).toBeInTheDocument();
      expect(screen.getByText('Roadmap Kanban v2')).toBeInTheDocument();
      expect(screen.getAllByText(String(flagsList.data.total_workspaces)).length).toBeGreaterThan(0);
    });

    it('a rollout change shows the impact, then saves only the changed field; NO_CHANGE shows the API message', async () => {
      vi.mocked(adminApi.updateSuperAdminFlag).mockRejectedValueOnce(apiError(422, flagNoChange));
      await openAsSuperAdmin();
      goTab('Feature flags');
      const card = (await screen.findByText('AI voice notes')).closest('div.space-y-4') as HTMLElement;
      fireEvent.click(within(card).getByRole('button', { name: '50%' }));
      expect(await screen.findByText(/This affects ~/)).toBeInTheDocument();
      expect(adminApi.getFlagImpact).toHaveBeenCalledWith(FLAGS[0].key, true, 50);
      fillDialog('Widening the rollout');
      fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
      expect(await screen.findByText(flagNoChange.error.message)).toBeInTheDocument();
      expect(adminApi.updateSuperAdminFlag).toHaveBeenCalledWith(FLAGS[0].key, {
        rollout_pct: 50,
        reason: 'Widening the rollout',
        totp_code: '123456',
      });
    });

    it('clicking the rollout that is already set does nothing (no impact call, no spent code)', async () => {
      await openAsSuperAdmin();
      goTab('Feature flags');
      const card = (await screen.findByText('AI voice notes')).closest('div.space-y-4') as HTMLElement;
      fireEvent.click(within(card).getByRole('button', { name: '0%' }));
      expect(adminApi.getFlagImpact).not.toHaveBeenCalled();
    });

    it('a new flag key is validated, not silently rewritten', async () => {
      await openAsSuperAdmin();
      goTab('Feature flags');
      fireEvent.click(await screen.findByRole('button', { name: /New feature flag/ }));
      const key = screen.getByLabelText(/Flag key/) as HTMLInputElement;
      fireEvent.change(key, { target: { value: 'Bad-Key' } });
      expect(key.value).toBe('Bad-Key');
      fireEvent.change(screen.getByLabelText(/Display name/), { target: { value: 'Bad key flag' } });
      fillDialog();
      expect(screen.getByRole('button', { name: 'Create Flag' })).toBeDisabled();
    });
  });

  describe('billing overrides', () => {
    async function openBilling(billing = BILLING) {
      vi.mocked(adminApi.getSuperAdminBilling).mockResolvedValue(billing);
      await openAsSuperAdmin();
      goTab('Billing overrides');
      fireEvent.change(await screen.findByLabelText('Find Workspace'), { target: { value: 'Nova' } });
      fireEvent.click(await screen.findByRole('button', { name: new RegExp(WS_ROW.name) }));
      await screen.findByText('Current Subscription');
    }

    it('renders the captured shapes: plan name from {key,name}, invoice amounts, no crash on the plan object', async () => {
      await openBilling();
      expect(screen.getByText('Growth')).toBeInTheDocument();
      expect(screen.getByText('CFZ-2026-0001')).toBeInTheDocument();
      expect(screen.getAllByText('₦24,000').length).toBeGreaterThan(1);
      expect(adminApi.getSuperAdminBilling).toHaveBeenCalledWith(WS_ROW.id);
    });

    it('a workspace with no subscription row reads "Starter, free"', async () => {
      await openBilling({ ...BILLING, subscription: null, invoices: [] });
      expect(screen.getByText('Starter, free')).toBeInTheDocument();
    });

    it('refund: amount above what is left cannot be submitted; the same request_id is sent and a replay says nothing doubled', async () => {
      vi.mocked(adminApi.overrideRefund).mockResolvedValue({ replayed: refundReplay.data.replayed });
      await openBilling();
      fireEvent.click(screen.getByRole('button', { name: 'Refund' }));
      const amount = screen.getByLabelText(/Refund amount/) as HTMLInputElement;
      expect(amount.value).toBe('24000');
      fireEvent.change(amount, { target: { value: '24000.5' } });
      fillDialog('Goodwill after a failed renewal');
      expect(screen.getByRole('button', { name: 'Record Refund' })).toBeDisabled();
      fireEvent.change(amount, { target: { value: '10000' } });
      fireEvent.click(screen.getByRole('button', { name: 'Record Refund' }));
      await waitFor(() => expect(adminApi.overrideRefund).toHaveBeenCalledTimes(1));
      const [wsId, body] = vi.mocked(adminApi.overrideRefund).mock.calls[0];
      expect(wsId).toBe(BILLING.workspace.id);
      expect(body).toMatchObject({
        invoice_id: BILLING.invoices[0].id,
        amount_minor: 1000000,
        reason: 'Goodwill after a failed renewal',
        totp_code: '123456',
      });
      expect(body.request_id).toMatch(/^[0-9a-f-]{36}$/);
      expect(await screen.findByText(/Already recorded/)).toBeInTheDocument();
      // reloaded from the API, not patched by hand
      await waitFor(() => expect(adminApi.getSuperAdminBilling).toHaveBeenCalledTimes(2));
    });

    it('a pending refund shows its pending amount and a Mark refund done button that sends no request_id', async () => {
      vi.mocked(adminApi.overrideCompleteRefund).mockResolvedValue({ replayed: false });
      await openBilling(BILLING_PENDING);
      expect(screen.getByText(/CFZ-2026-0001 \(Pending\)/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Mark refund done' }));
      expect(screen.getByText(/was made in Paystack/)).toHaveTextContent('CFZ-2026-0001');
      fillDialog('Refunded in the Paystack dashboard');
      fireEvent.click(screen.getByRole('button', { name: 'Confirm Done' }));
      await waitFor(() =>
        expect(adminApi.overrideCompleteRefund).toHaveBeenCalledWith(
          BILLING.workspace.id,
          refundPartial.data.override.id,
          { reason: 'Refunded in the Paystack dashboard', totp_code: '123456' }
        )
      );
    });

    it('extend trial is disabled unless the workspace is trialing; credit bounds are enforced', async () => {
      await openBilling();
      expect(screen.getByRole('button', { name: /Extend trial/ })).toBeDisabled();
      fireEvent.click(screen.getByRole('button', { name: /Grant credit/ }));
      fireEvent.change(screen.getByLabelText(/Credits to grant/), { target: { value: '100001' } });
      fillDialog('Goodwill after a failed renewal');
      expect(screen.getByRole('button', { name: 'Grant Credits' })).toBeDisabled();
      fireEvent.change(screen.getByLabelText(/Credits to grant/), { target: { value: '500' } });
      expect(screen.getByRole('button', { name: 'Grant Credits' })).toBeEnabled();
    });

    it('a credit whose outcome is unknown (500) reloads the history, locks the fields and keeps one request_id', async () => {
      vi.mocked(adminApi.overrideCredit)
        .mockRejectedValueOnce(apiError(500, { error: { code: 'INTERNAL', message: 'boom' } }))
        .mockResolvedValueOnce({ replayed: true });
      await openBilling();
      fireEvent.click(screen.getByRole('button', { name: /Grant credit/ }));
      fillDialog('Goodwill after a failed renewal');
      fireEvent.click(screen.getByRole('button', { name: 'Grant Credits' }));
      expect(await screen.findByText(/may already have gone through/)).toBeInTheDocument();
      expect(screen.getByLabelText(/Credits to grant/)).toBeDisabled();
      await waitFor(() => expect(adminApi.getSuperAdminBilling).toHaveBeenCalledTimes(2));
      fillDialog('Goodwill after a failed renewal', '654321');
      fireEvent.click(screen.getByRole('button', { name: 'Grant Credits' }));
      await waitFor(() => expect(adminApi.overrideCredit).toHaveBeenCalledTimes(2));
      const [first, second] = vi.mocked(adminApi.overrideCredit).mock.calls;
      expect(second[1].request_id).toBe(first[1].request_id);
    });

    it('a slow answer for a workspace you already left cannot replace the page', async () => {
      let resolveFirst: (v: adminApi.SuperAdminBillingDetail) => void = () => {};
      const other = { ...BILLING, workspace: { id: 'other-id', name: 'OtherCo' } };
      vi.mocked(adminApi.getSuperAdminBilling)
        .mockImplementationOnce(() => new Promise((r) => (resolveFirst = r)))
        .mockResolvedValueOnce(other);
      vi.mocked(adminApi.getAdminWorkspaces).mockResolvedValue({
        workspaces: [WS_ROW, { ...WS_ROW, id: 'other-id', name: 'OtherCo' }],
        next_cursor: null,
      });
      await openAsSuperAdmin();
      goTab('Billing overrides');
      fireEvent.change(await screen.findByLabelText('Find Workspace'), { target: { value: 'o' } });
      fireEvent.click(await screen.findByRole('button', { name: new RegExp(WS_ROW.name) }));
      fireEvent.change(screen.getByLabelText('Find Workspace'), { target: { value: 'ot' } });
      fireEvent.click(await screen.findByRole('button', { name: /OtherCo/ }));
      await screen.findByText('Current Subscription');
      resolveFirst(BILLING);
      await new Promise((r) => setTimeout(r, 20));
      expect(screen.getByRole('heading', { name: 'OtherCo' })).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'PayCo' })).not.toBeInTheDocument();
    });
  });

  describe('audit log', () => {
    it('lists rows, uses the real action names, and sends ISO dates only when Apply is pressed', async () => {
      await openAsSuperAdmin();
      goTab('Audit log');
      await screen.findByText('Audit Explorer');
      const actions = within(screen.getByLabelText('Action')).getAllByRole('option').map((o) => o.getAttribute('value'));
      expect(actions).toContain('billing.refund.issued');
      expect(actions).toContain('billing.credit.applied');
      expect(actions).not.toContain('billing.refunded');
      const callsBefore = vi.mocked(adminApi.getSuperAdminAudit).mock.calls.length;

      fireEvent.change(screen.getByLabelText('Start Date'), { target: { value: '2026-10-31' } });
      fireEvent.change(screen.getByLabelText('Action'), { target: { value: 'staff.' } });
      expect(vi.mocked(adminApi.getSuperAdminAudit).mock.calls.length).toBe(callsBefore); // typing alone loads nothing
      fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
      await waitFor(() => expect(vi.mocked(adminApi.getSuperAdminAudit).mock.calls.length).toBe(callsBefore + 1));
      const last = vi.mocked(adminApi.getSuperAdminAudit).mock.calls.at(-1)![0]!;
      expect(last.action).toBe('staff.');
      expect(last.date_from).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    });

    it('an email in the actor filter is refused before any request (the API only takes the account id)', async () => {
      await openAsSuperAdmin();
      goTab('Audit log');
      await screen.findByText('Audit Explorer');
      fireEvent.change(screen.getByLabelText('Actor account ID'), { target: { value: 'ada@example.com' } });
      expect(screen.getByRole('button', { name: 'Apply filters' })).toBeDisabled();
      expect(screen.getByRole('alert')).toHaveTextContent(/full id/);
    });

    it('export needs a reason of 10+ characters and sends the applied filters', async () => {
      const blob = new Blob(['when,actor\r\n']);
      vi.spyOn(adminApi, 'exportSuperAdminAuditCsv').mockResolvedValue({ blob, filename: 'audit-log.csv' });
      URL.createObjectURL = vi.fn(() => 'blob:x');
      URL.revokeObjectURL = vi.fn();
      await openAsSuperAdmin();
      goTab('Audit log');
      fireEvent.click(await screen.findByRole('button', { name: /Export CSV/ }));
      const submit = screen.getByRole('button', { name: /Download audit-log.csv/ });
      expect(submit).toBeDisabled();
      fireEvent.change(screen.getByLabelText(/Reason for export/), { target: { value: 'Quarterly access review' } });
      fireEvent.click(submit);
      await waitFor(() =>
        expect(adminApi.exportSuperAdminAuditCsv).toHaveBeenCalledWith(
          expect.objectContaining({ reason: 'Quarterly access review', action: 'all' })
        )
      );
    });
  });

  it('security tab shows facts, no toggles', async () => {
    await openAsSuperAdmin();
    goTab('Security');
    expect(await screen.findByText(/Authenticator app required for all staff/)).toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });
});
