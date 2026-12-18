import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import AdminPortalPage from './page';
import * as adminApi from '@/lib/api/admin';
import { ApiError } from '@/lib/api/admin';
import meSuperAdminJson from '@/test/fixtures/admin/admin_staff/admin_me_super_admin.json';
import meAdminJson from '@/test/fixtures/admin/admin_staff/admin_me_admin.json';
import revokedJson from '@/test/fixtures/admin/admin_staff/admin_me_after_revoke_404.json';
import kpisJson from '@/test/fixtures/admin/admin_users/dashboard_kpis.json';
import workspacesJson from '@/test/fixtures/admin/admin_users/workspaces_search.json';
import workspaceDetailJson from '@/test/fixtures/admin/admin_users/workspace_detail.json';
import workspaceUnknownJson from '@/test/fixtures/admin/admin_users/workspace_unknown.json';
import usersPageJson from '@/test/fixtures/admin/admin_users/users_page1.json';
import userProfileJson from '@/test/fixtures/admin/admin_users/user_profile.json';
import userSuspendedJson from '@/test/fixtures/admin/admin_users/user_profile_suspended.json';
import userStaffJson from '@/test/fixtures/admin/admin_users/user_profile_staff_as_admin.json';
import userUnknownJson from '@/test/fixtures/admin/admin_users/user_profile_unknown.json';
import wrongCodeJson from '@/test/fixtures/admin/admin_users/suspend_wrong_code.json';
import * as toolsApi from '@/lib/api/tools';
import toolsAdminListJson from '@/test/fixtures/tools/admin_list.json';

const mockPush = vi.fn();
const mockReplace = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
  usePathname: () => '/admin-portal',
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/lib/api/admin', async (orig) => {
  const actual = await orig<typeof import('@/lib/api/admin')>();
  return {
    ...actual,
    getAdminMe: vi.fn(),
    getAdminKpis: vi.fn(),
    getAdminWorkspaces: vi.fn(),
    getAdminWorkspace: vi.fn(),
    getAdminUsers: vi.fn(),
    getAdminUser: vi.fn(),
    suspendUser: vi.fn(),
    unsuspendUser: vi.fn(),
    sendUserPasswordReset: vi.fn(),
    resendUserVerification: vi.fn(),
  };
});

// Captured bodies (test/fixtures/admin). Anything spread and overridden below is a derived variant.
const SUPER_ADMIN_ME = meSuperAdminJson.data as adminApi.AdminMeResponse;
const SUPPORT_ADMIN_ME = meAdminJson.data as adminApi.AdminMeResponse;
// Derived variant: an admin without the support scope.
const CONTENT_ADMIN_ME: adminApi.AdminMeResponse = { ...SUPPORT_ADMIN_ME, scopes: ['content'] };

const KPIS: adminApi.DashboardKpisResponse = kpisJson.data;
const WORKSPACE_ROW: adminApi.AdminWorkspaceRow = workspacesJson.data.workspaces[0];
const WORKSPACE_DETAIL: adminApi.AdminWorkspaceDetail = workspaceDetailJson.data;

const [USER_NO_WORKSPACE, USER_FOUNDER]: adminApi.AdminUserRow[] = usersPageJson.data.users;
const USER_PROFILE: adminApi.AdminUserDetail = userProfileJson.data;
const STAFF_TARGET_AS_ADMIN: adminApi.AdminUserDetail = userStaffJson.data;

// Derived variant: the list row for the captured staff profile.
const STAFF_ROW: adminApi.AdminUserRow = {
  ...USER_NO_WORKSPACE,
  id: STAFF_TARGET_AS_ADMIN.id,
  email: STAFF_TARGET_AS_ADMIN.email,
  status: STAFF_TARGET_AS_ADMIN.status,
  email_verified: STAFF_TARGET_AS_ADMIN.email_verified,
};

// Derived variant: what a Super Admin sees for the same staff account.
const STAFF_TARGET_AS_SUPER_ADMIN: adminApi.AdminUserDetail = {
  ...STAFF_TARGET_AS_ADMIN,
  phone: '+2348011112222',
  sessions: [{ ...userProfileJson.data.sessions[0], ip: '197.210.1.1' }],
};

const hidden404 = () => new ApiError(404, 'Not Found', revokedJson);

describe('AdminPortalPage', { timeout: 25000 }, () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('hidden access: non-staff 404 renders null, redirects to /dashboard without flashing, and fires zero staff calls', async () => {
    vi.mocked(adminApi.getAdminMe).mockRejectedValue(hidden404());

    const { container } = render(<AdminPortalPage />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/dashboard');
    });

    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByText('404')).not.toBeInTheDocument();
    expect(screen.queryByText(/access denied/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/verifying/i)).not.toBeInTheDocument();
    expect(adminApi.getAdminKpis).not.toHaveBeenCalled();
    expect(adminApi.getAdminWorkspaces).not.toHaveBeenCalled();
    expect(adminApi.getAdminUsers).not.toHaveBeenCalled();
  });

  it('staff access & KPIs: renders Super Admin, aligned guide definitions, and omits deltas when percent is null', async () => {
    vi.mocked(adminApi.getAdminMe).mockResolvedValue(SUPER_ADMIN_ME);
    vi.mocked(adminApi.getAdminKpis).mockResolvedValue({
      // Derived variant: large numbers (formatting) and a null activation percent.
      ...KPIS,
      total_workspaces: { ...KPIS.total_workspaces, value: 1420, new_in_window: 85 },
      mrr: { ...KPIS.mrr, minor: 18200000 },
      activation_rate: { ...KPIS.activation_rate, percent: null, previous_percent: 55 },
    });

    render(<AdminPortalPage />);

    expect(await screen.findByText('Admin Portal')).toBeInTheDocument();
    expect(screen.getByText('Super admin')).toBeInTheDocument();

    expect(screen.getByRole('tab', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Workspaces' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Users' })).toBeInTheDocument();

    expect(await screen.findByText('1,420')).toBeInTheDocument();
    expect(screen.getByText('+85 in 30 days')).toBeInTheDocument();
    expect(screen.getByText('₦182,000')).toBeInTheDocument();

    // L1 & L7: null percent omits delta, guide definitions shown, no invented labels
    expect(
      screen.getByText('Finished onboarding within 14 days, last-30-day cohort')
    ).toBeInTheDocument();
    expect(screen.getByText('Active paid plans, annual / 12')).toBeInTheDocument();
    expect(screen.queryByText(/pts from prior period/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Conversion baseline')).not.toBeInTheDocument();
    expect(screen.queryByText('Paystack billings')).not.toBeInTheDocument();
  });

  it('scope gating: hides Workspaces and Users tabs for staff without support scope', async () => {
    vi.mocked(adminApi.getAdminMe).mockResolvedValue(CONTENT_ADMIN_ME);
    vi.mocked(adminApi.getAdminKpis).mockResolvedValue(KPIS);

    render(<AdminPortalPage />);

    expect(await screen.findByText('Admin Portal')).toBeInTheDocument();
    expect(screen.getByText('Admin')).toBeInTheDocument();
    expect(screen.getByText('content')).toBeInTheDocument();

    expect(screen.getByRole('tab', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Workspaces' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Users' })).not.toBeInTheDocument();
  });

  it('Tools tab (D-TOOL-2): shown with the moderation scope and to a Super Admin, never to an Admin without it', async () => {
    vi.mocked(adminApi.getAdminKpis).mockResolvedValue(KPIS);
    const list = vi.spyOn(toolsApi, 'listAdminTools').mockResolvedValue(toolsAdminListJson.data as unknown as toolsApi.AdminToolsList);

    vi.mocked(adminApi.getAdminMe).mockResolvedValue(CONTENT_ADMIN_ME);
    const first = render(<AdminPortalPage />);
    expect(await screen.findByText('Admin Portal')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Tools' })).not.toBeInTheDocument();
    first.unmount();

    for (const me of [SUPPORT_ADMIN_ME, SUPER_ADMIN_ME]) {
      vi.mocked(adminApi.getAdminMe).mockResolvedValue(me);
      const view = render(<AdminPortalPage />);
      fireEvent.click(await screen.findByRole('tab', { name: 'Tools' }));
      expect(await screen.findByRole('row', { name: /Paystack/ })).toBeInTheDocument();
      view.unmount();
    }
    expect(list).toHaveBeenCalledTimes(2);
    list.mockRestore();
  });

  it('L6: shows access message when list fetch returns 403 FORBIDDEN', async () => {
    vi.mocked(adminApi.getAdminMe).mockResolvedValue(SUPPORT_ADMIN_ME);
    vi.mocked(adminApi.getAdminKpis).mockResolvedValue(KPIS);
    vi.mocked(adminApi.getAdminWorkspaces).mockRejectedValue(
      // Derived variant: the captured error envelope with the scope-guard code.
      new ApiError(403, 'Forbidden', {
        error: { ...wrongCodeJson.error, code: 'FORBIDDEN', message: 'Missing scope support.' },
      })
    );

    render(<AdminPortalPage />);

    expect(await screen.findByRole('tab', { name: 'Workspaces' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Workspaces' }));

    expect(await screen.findByText("You don't have access to this section.")).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('workspaces tab: does not fetch per keystroke, renders explicit usage meters, roles, renewal/trial dates, and integrations', async () => {
    vi.mocked(adminApi.getAdminMe).mockResolvedValue(SUPER_ADMIN_ME);
    vi.mocked(adminApi.getAdminKpis).mockResolvedValue(KPIS);
    vi.mocked(adminApi.getAdminWorkspaces).mockResolvedValue({
      workspaces: [WORKSPACE_ROW],
      next_cursor: null,
    });
    // Derived variant: active billing, unlimited storage and one member per role.
    const member = WORKSPACE_DETAIL.members[0];
    vi.mocked(adminApi.getAdminWorkspace).mockResolvedValue({
      ...WORKSPACE_DETAIL,
      subscription: {
        ...WORKSPACE_DETAIL.subscription!,
        status: 'active',
        current_period_end: '2026-12-15T00:00:00Z',
      },
      usage: { ...WORKSPACE_DETAIL.usage, storage_limit_mb: null },
      members: [
        member,
        { ...member, user_id: 'derived-tm', role: 'team_member' },
        { ...member, user_id: 'derived-mentor', role: 'mentor' },
      ],
    });

    render(<AdminPortalPage />);

    expect(await screen.findByRole('tab', { name: 'Workspaces' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Workspaces' }));

    expect(await screen.findByText('NovaPay')).toBeInTheDocument();
    expect(adminApi.getAdminWorkspaces).toHaveBeenCalledTimes(1);

    // L4: Typing in search input must NOT fire API requests on every keystroke
    const searchInput = screen.getByPlaceholderText('Search workspace...');
    fireEvent.change(searchInput, { target: { value: 'N' } });
    fireEvent.change(searchInput, { target: { value: 'No' } });
    fireEvent.change(searchInput, { target: { value: 'Nova' } });
    expect(adminApi.getAdminWorkspaces).toHaveBeenCalledTimes(1);

    // Pressing Search fires 1 request with the query
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => {
      expect(adminApi.getAdminWorkspaces).toHaveBeenCalledTimes(2);
    });
    expect(vi.mocked(adminApi.getAdminWorkspaces).mock.calls[1][0]).toMatchObject({
      query: 'Nova',
    });

    // Click row to open detail modal
    fireEvent.click(screen.getByText('NovaPay'));

    expect(await screen.findByText('Usage Meters')).toBeInTheDocument();
    // M2: explicit AI credits, Seats, and Storage meters with Unlimited for null
    expect(screen.getByText('0 / 500')).toBeInTheDocument();
    expect(screen.getAllByText('1 / 1')).toHaveLength(2);
    expect(screen.getByText('0 MB / Unlimited')).toBeInTheDocument();

    // M3: current_period_end rendered under Renews on
    expect(screen.getByText('Renews on:')).toBeInTheDocument();
    expect(screen.getByText('Dec 15, 2026')).toBeInTheDocument();

    // L2: mapped roles instead of raw team_member
    expect(screen.getByText('Founder')).toBeInTheDocument();
    expect(screen.getByText('Team member')).toBeInTheDocument();
    expect(screen.getByText('Mentor')).toBeInTheDocument();
    expect(screen.queryByText('team_member')).not.toBeInTheDocument();

    // L8: the capture has no integrations; no captured integration object exists to derive a chip
    expect(screen.getByText('None connected')).toBeInTheDocument();
  });

  it('workspaces detail: shows trial_ends_at when subscription status is trialing and handles enveloped WORKSPACE_NOT_FOUND without redirecting', async () => {
    vi.mocked(adminApi.getAdminMe).mockResolvedValue(SUPER_ADMIN_ME);
    vi.mocked(adminApi.getAdminKpis).mockResolvedValue(KPIS);
    vi.mocked(adminApi.getAdminWorkspaces).mockResolvedValue({
      workspaces: [
        WORKSPACE_ROW,
        { ...WORKSPACE_ROW, id: 'ws-missing', name: 'Ghost Co' },
      ],
      next_cursor: null,
    });
    vi.mocked(adminApi.getAdminWorkspace)
      .mockResolvedValueOnce({
        ...WORKSPACE_DETAIL,
        // Derived variant: a trialing subscription.
        subscription: {
          ...WORKSPACE_DETAIL.subscription!,
          plan_key: 'growth',
          plan_name: 'Growth',
          status: 'trialing',
          trial_ends_at: '2026-12-20T00:00:00Z',
        },
      })
      .mockRejectedValueOnce(
        new ApiError(404, 'Not Found', workspaceUnknownJson)
      );

    render(<AdminPortalPage />);

    expect(await screen.findByRole('tab', { name: 'Workspaces' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Workspaces' }));
    expect(await screen.findByText('NovaPay')).toBeInTheDocument();

    // Trialing workspace shows Trial ends on
    fireEvent.click(screen.getByText('NovaPay'));
    expect(await screen.findByText('Trial ends on:')).toBeInTheDocument();
    expect(screen.getByText('Dec 20, 2026')).toBeInTheDocument();

    // Close modal and open missing workspace (enveloped 404 WORKSPACE_NOT_FOUND)
    fireEvent.click(screen.getByRole('button', { name: 'Close workspace detail' }));
    fireEvent.click(screen.getByText('Ghost Co'));

    expect(await screen.findByText('No such workspace.')).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('users tab: renders users including no-workspace & Suspended, opens profile, and handles USER_NOT_FOUND without redirecting', async () => {
    vi.mocked(adminApi.getAdminMe).mockResolvedValue(SUPER_ADMIN_ME);
    vi.mocked(adminApi.getAdminKpis).mockResolvedValue(KPIS);
    vi.mocked(adminApi.getAdminUsers).mockResolvedValue({
      // Derived variant: the captured founder row, suspended.
      users: [USER_NO_WORKSPACE, { ...USER_FOUNDER, status: 'disabled' }],
      next_cursor: usersPageJson.meta.next_cursor,
    });
    vi.mocked(adminApi.getAdminUser)
      .mockResolvedValueOnce(userSuspendedJson.data)
      .mockRejectedValueOnce(new ApiError(404, 'Not Found', userUnknownJson));
    vi.mocked(adminApi.suspendUser).mockResolvedValue();

    render(<AdminPortalPage />);

    expect(await screen.findByRole('tab', { name: 'Users' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Users' }));

    // Founder shows Suspended (never disabled); no-workspace user shows email & Pending verification
    expect(await screen.findByText('Ada Obi')).toBeInTheDocument();
    expect(screen.getAllByText('Suspended').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('disabled')).not.toBeInTheDocument();
    expect(screen.getAllByText(USER_NO_WORKSPACE.email).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Pending verification')).toBeInTheDocument();

    // Open first user profile
    const viewButtons = screen.getAllByRole('button', { name: 'View' });
    fireEvent.click(viewButtons[1]);

    expect(await screen.findByText('User Profile')).toBeInTheDocument();
    expect(screen.getByText('127.0.0.1')).toBeInTheDocument();
    expect(screen.getByText('Role: Founder')).toBeInTheDocument();

    // Open second user -> enveloped 404 USER_NOT_FOUND stays in console
    fireEvent.click(screen.getByRole('button', { name: 'Close user profile' }));
    fireEvent.click(viewButtons[0]);

    expect(await screen.findByText('No such user.')).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('L3: shows "Hidden for staff accounts" for regular Admin viewing staff, but shows real details for Super Admin', async () => {
    // 1. Regular Admin with support scope viewing staff target
    vi.mocked(adminApi.getAdminMe).mockResolvedValue(SUPPORT_ADMIN_ME);
    vi.mocked(adminApi.getAdminKpis).mockResolvedValue(KPIS);
    vi.mocked(adminApi.getAdminUsers).mockResolvedValue({
      users: [STAFF_ROW],
      next_cursor: null,
    });
    vi.mocked(adminApi.getAdminUser).mockResolvedValue(STAFF_TARGET_AS_ADMIN);

    const { unmount } = render(<AdminPortalPage />);

    expect(await screen.findByRole('tab', { name: 'Users' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Users' }));
    expect(await screen.findAllByText(STAFF_ROW.email)).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'View' }));

    const hiddenItems = await screen.findAllByText('Hidden for staff accounts');
    expect(hiddenItems).toHaveLength(2); // phone + sessions
    unmount();

    // 2. Super Admin viewing staff target sees real phone & sessions
    vi.clearAllMocks();
    vi.mocked(adminApi.getAdminMe).mockResolvedValue(SUPER_ADMIN_ME);
    vi.mocked(adminApi.getAdminKpis).mockResolvedValue(KPIS);
    vi.mocked(adminApi.getAdminUsers).mockResolvedValue({
      users: [STAFF_ROW],
      next_cursor: null,
    });
    vi.mocked(adminApi.getAdminUser).mockResolvedValue(STAFF_TARGET_AS_SUPER_ADMIN);

    render(<AdminPortalPage />);

    expect(await screen.findByRole('tab', { name: 'Users' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Users' }));
    expect(await screen.findAllByText(STAFF_ROW.email)).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'View' }));

    expect(await screen.findByText('+2348011112222')).toBeInTheDocument();
    expect(screen.getByText('197.210.1.1')).toBeInTheDocument();
    expect(screen.queryByText('Hidden for staff accounts')).not.toBeInTheDocument();
  });

  it('post-action reload error does not cause action submission to appear failed (#14)', async () => {
    vi.mocked(adminApi.getAdminMe).mockResolvedValue(SUPER_ADMIN_ME);
    vi.mocked(adminApi.getAdminKpis).mockResolvedValue(KPIS);
    vi.mocked(adminApi.getAdminUsers).mockResolvedValue({
      users: [USER_FOUNDER],
      next_cursor: null,
    });
    vi.mocked(adminApi.getAdminUser)
      .mockResolvedValueOnce(USER_PROFILE)
      .mockRejectedValueOnce(new Error('Network error on reload'));
    vi.mocked(adminApi.suspendUser).mockResolvedValue();

    render(<AdminPortalPage />);

    expect(await screen.findByRole('tab', { name: 'Users' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Users' }));
    expect(await screen.findByText('Ada Obi')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'View' }));
    expect(await screen.findByText('User Profile')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Suspend user' }));
    fireEvent.change(screen.getByLabelText(/Reason/i), {
      target: { value: 'Policy violation investigation.' },
    });
    fireEvent.change(screen.getByLabelText(/Authenticator code/i), {
      target: { value: '654321' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Suspend' }));

    await waitFor(() => {
      expect(adminApi.suspendUser).toHaveBeenCalledWith(USER_PROFILE.id, {
        reason: 'Policy violation investigation.',
        totp_code: '654321',
      });
      expect(screen.getByText(`${USER_PROFILE.email} is suspended.`)).toBeInTheDocument();
    });
  });

  it('L5: mid-action hidden 404 revocation clears PII and redirects silently to /dashboard', async () => {
    vi.mocked(adminApi.getAdminMe).mockResolvedValue(SUPER_ADMIN_ME);
    vi.mocked(adminApi.getAdminKpis).mockResolvedValue(KPIS);
    vi.mocked(adminApi.getAdminUsers).mockResolvedValue({
      users: [USER_FOUNDER],
      next_cursor: null,
    });
    vi.mocked(adminApi.getAdminUser).mockResolvedValue(USER_PROFILE);
    vi.mocked(adminApi.suspendUser).mockRejectedValue(hidden404());

    const { container } = render(<AdminPortalPage />);

    expect(await screen.findByRole('tab', { name: 'Users' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Users' }));
    expect(await screen.findByText('Ada Obi')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'View' }));
    expect(await screen.findByText('User Profile')).toBeInTheDocument();

    // The profile body loads after the drawer title: wait for the button (flaked on CI under load).
    fireEvent.click(await screen.findByRole('button', { name: 'Suspend user' }));
    fireEvent.change(screen.getByLabelText(/Reason/i), {
      target: { value: 'Suspicious credential breach reported.' },
    });
    fireEvent.change(screen.getByLabelText(/Authenticator code/i), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Suspend' }));

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/dashboard');
    });
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByText(USER_PROFILE.email)).not.toBeInTheDocument();
  });

  it('mid-session revoke: redirects to /dashboard when KPIs call returns hidden 404', async () => {
    vi.mocked(adminApi.getAdminMe).mockResolvedValue(SUPER_ADMIN_ME);
    vi.mocked(adminApi.getAdminKpis).mockRejectedValue(hidden404());

    render(<AdminPortalPage />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/dashboard');
    });
  });

  it('L4: ignores stale out-of-order workspace search responses', async () => {
    vi.mocked(adminApi.getAdminMe).mockResolvedValue(SUPER_ADMIN_ME);
    vi.mocked(adminApi.getAdminKpis).mockResolvedValue(KPIS);

    let resolveFirst!: (val: adminApi.AdminWorkspacesResponse) => void;
    let resolveSecond!: (val: adminApi.AdminWorkspacesResponse) => void;

    const firstPromise = new Promise<adminApi.AdminWorkspacesResponse>((r) => {
      resolveFirst = r;
    });
    const secondPromise = new Promise<adminApi.AdminWorkspacesResponse>((r) => {
      resolveSecond = r;
    });

    vi.mocked(adminApi.getAdminWorkspaces)
      .mockReturnValueOnce(firstPromise)
      .mockReturnValueOnce(secondPromise);

    render(<AdminPortalPage />);

    expect(await screen.findByRole('tab', { name: 'Workspaces' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Workspaces' }));

    // Trigger a second request via stage filter before the first resolves
    const stageSelect = await screen.findByDisplayValue('All stages');
    fireEvent.change(stageSelect, { target: { value: 'growth' } });

    await waitFor(() => {
      expect(adminApi.getAdminWorkspaces).toHaveBeenCalledTimes(2);
    });

    // Resolve the second (newer) request first
    resolveSecond({
      workspaces: [{ ...WORKSPACE_ROW, id: 'ws-new', name: 'Newer Co' }],
      next_cursor: null,
    });
    expect(await screen.findByText('Newer Co')).toBeInTheDocument();

    // Now resolve the first (stale) request — it must NOT overwrite Newer Co
    resolveFirst({
      workspaces: [{ ...WORKSPACE_ROW, id: 'ws-old', name: 'Stale Co' }],
      next_cursor: null,
    });

    await waitFor(() => {
      expect(screen.getByText('Newer Co')).toBeInTheDocument();
      expect(screen.queryByText('Stale Co')).not.toBeInTheDocument();
    });
  });

  it('user profile drawer shows the workspace name from workspaces[].name', async () => {
    vi.mocked(adminApi.getAdminMe).mockResolvedValue(SUPER_ADMIN_ME);
    vi.mocked(adminApi.getAdminKpis).mockResolvedValue(KPIS);
    vi.mocked(adminApi.getAdminUsers).mockResolvedValue({
      users: [USER_FOUNDER],
      next_cursor: null,
    });
    vi.mocked(adminApi.getAdminUser).mockResolvedValue(USER_PROFILE);

    render(<AdminPortalPage />);

    fireEvent.click(await screen.findByRole('tab', { name: 'Users' }));
    fireEvent.click(await screen.findByRole('button', { name: 'View' }));

    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByText('NovaPay')).toBeInTheDocument();
  });

  it('users billing chips send billing_status free and canceled', async () => {
    vi.mocked(adminApi.getAdminMe).mockResolvedValue(SUPER_ADMIN_ME);
    vi.mocked(adminApi.getAdminKpis).mockResolvedValue(KPIS);
    vi.mocked(adminApi.getAdminUsers).mockResolvedValue({
      users: [USER_FOUNDER],
      next_cursor: null,
    });

    render(<AdminPortalPage />);

    fireEvent.click(await screen.findByRole('tab', { name: 'Users' }));

    for (const status of ['free', 'canceled']) {
      fireEvent.click(screen.getByRole('button', { name: status }));
      await waitFor(() => {
        expect(adminApi.getAdminUsers).toHaveBeenLastCalledWith(
          expect.objectContaining({ billing_status: status }),
          expect.anything()
        );
      });
    }
  });

  it.each([
    ['a 500', new ApiError(500, 'Internal Server Error', null)],
    ['a network error', new TypeError('Failed to fetch')],
  ])('staff probe failing with %s offers a retry and does not redirect', async (_label, error) => {
    vi.mocked(adminApi.getAdminMe)
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce(SUPER_ADMIN_ME);
    vi.mocked(adminApi.getAdminKpis).mockResolvedValue(KPIS);

    render(<AdminPortalPage />);

    expect(await screen.findByText("We couldn't load this page.")).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Admin Portal')).toBeInTheDocument();
    expect(adminApi.getAdminMe).toHaveBeenCalledTimes(2);
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
