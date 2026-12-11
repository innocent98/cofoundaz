import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import AdminPortalPage from './page';
import * as adminApi from '@/lib/api/admin';
import { ApiError } from '@/lib/api/admin';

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

// Captured payload fixtures mirroring admin_staff/ and admin_users/
const CAPTURED_SUPER_ADMIN_ME: adminApi.AdminMeResponse = {
  user_id: 'sa-1',
  email: 'super@cofoundaz.com',
  full_name: 'Super Admin',
  role: 'super_admin',
  scopes: [],
};

const CAPTURED_SUPPORT_ADMIN_ME: adminApi.AdminMeResponse = {
  user_id: 'adm-support-1',
  email: 'support@cofoundaz.com',
  full_name: 'Support Admin',
  role: 'admin',
  scopes: ['support'],
};

const CAPTURED_CONTENT_ADMIN_ME: adminApi.AdminMeResponse = {
  user_id: 'adm-content-1',
  email: 'content@cofoundaz.com',
  full_name: 'Content Admin',
  role: 'admin',
  scopes: ['content'],
};

const CAPTURED_KPIS: adminApi.DashboardKpisResponse = {
  total_workspaces: { value: 1420, new_in_window: 85 },
  activation_rate: { percent: 64, previous_percent: 61 },
  paid_conversion: { percent: 18, previous_percent: null },
  mrr: { minor: 18200000, currency: 'NGN' },
  signups_series: [{ date: '2026-10-15', signups: 12, activations: 8 }],
};

const CAPTURED_WORKSPACE_ROW: adminApi.AdminWorkspaceRow = {
  id: 'ws-test-1',
  name: 'Rewalk Co',
  owner_name: 'Femi Founder',
  owner_email: 'femi@example.com',
  stage: 'growth',
  seats: 2,
  members: 3,
  plan_key: 'scale',
  billing_status: 'active',
  health_score: 95,
  country: 'NG',
  last_active_at: '2026-11-18T10:00:00Z',
  created_at: '2026-11-01T09:00:00Z',
};

const CAPTURED_WORKSPACE_DETAIL: adminApi.AdminWorkspaceDetail = {
  id: 'ws-test-1',
  name: 'Rewalk Co',
  owner_name: 'Femi Founder',
  owner_email: 'femi@example.com',
  stage: 'growth',
  country: 'NG',
  health_score: 95,
  members: [
    {
      user_id: 'u-owner',
      full_name: 'Femi Founder',
      email: 'femi@example.com',
      role: 'founder',
      joined_at: '2026-11-01T09:00:00Z',
    },
    {
      user_id: 'u-tm',
      full_name: 'Tola Teammate',
      email: 'tola@example.com',
      role: 'team_member',
      joined_at: '2026-11-02T09:00:00Z',
    },
    {
      user_id: 'u-mentor',
      full_name: 'Maya Mentor',
      email: 'maya@example.com',
      role: 'mentor',
      joined_at: '2026-11-03T09:00:00Z',
    },
  ],
  subscription: {
    plan_key: 'scale',
    plan_name: 'Scale',
    status: 'active',
    billing_interval: 'monthly',
    current_period_end: '2026-12-15T00:00:00Z',
    trial_ends_at: null,
  },
  usage: {
    ai_credits_30d: 450,
    ai_credits_limit: 1000,
    seats_used: 2,
    seats_limit: 15,
    storage_mb: 120,
    storage_limit_mb: null,
  },
  integrations: [
    { provider: 'google_calendar', status: 'connected', connected_at: '2026-11-05T12:00:00Z' },
  ],
  created_at: '2026-11-01T09:00:00Z',
  last_active_at: '2026-11-18T10:00:00Z',
};

const CAPTURED_USER_FOUNDER: adminApi.AdminUserRow = {
  id: 'usr-1',
  full_name: 'Ezra Olubi',
  email: 'ezra@example.com',
  status: 'disabled',
  activity: 'active',
  workspace_count: 2,
  primary_workspace: {
    workspace_id: 'ws-1',
    workspace_name: 'Paystack',
    plan_key: 'growth',
    billing_status: 'active',
  },
  created_at: '2026-11-01T09:00:00Z',
  last_login_at: '2026-11-18T08:30:00Z',
};

const CAPTURED_USER_NO_WORKSPACE: adminApi.AdminUserRow = {
  id: 'usr-no-ws',
  full_name: null,
  email: 'noworkspace@example.com',
  status: 'pending_verification',
  activity: 'dormant',
  workspace_count: 0,
  primary_workspace: null,
  created_at: '2026-11-10T09:00:00Z',
  last_login_at: null,
};

const CAPTURED_USER_PROFILE: adminApi.AdminUserDetail = {
  id: 'usr-1',
  full_name: 'Ezra Olubi',
  email: 'ezra@example.com',
  phone: '+2348099887766',
  status: 'disabled',
  activity: 'active',
  is_staff: false,
  workspaces: [
    {
      workspace_id: 'ws-1',
      workspace_name: 'Paystack',
      role: 'team_member',
      plan_key: 'growth',
      billing_status: 'active',
    },
  ],
  sessions: [
    {
      id: 's-1',
      ip: '102.89.34.1',
      user_agent: 'Chrome/120',
      signed_in_at: '2026-11-18T08:00:00Z',
      revoked_at: '2026-11-18T09:00:00Z',
    },
  ],
  can: {
    suspend: true,
    unsuspend: true,
    reset_password: true,
    resend_verification: true,
  },
  created_at: '2026-11-01T09:00:00Z',
  last_login_at: '2026-11-18T08:00:00Z',
};

const CAPTURED_STAFF_TARGET_AS_ADMIN: adminApi.AdminUserDetail = {
  id: 'usr-staff-target',
  full_name: 'Lead Super Admin',
  email: 'super@cofoundaz.com',
  phone: null,
  status: 'active',
  activity: 'active',
  is_staff: true,
  workspaces: [],
  sessions: [],
  can: {
    suspend: false,
    unsuspend: false,
    reset_password: false,
    resend_verification: false,
  },
  created_at: '2026-10-01T09:00:00Z',
  last_login_at: '2026-11-18T08:00:00Z',
};

const CAPTURED_STAFF_TARGET_AS_SUPER_ADMIN: adminApi.AdminUserDetail = {
  ...CAPTURED_STAFF_TARGET_AS_ADMIN,
  phone: '+2348011112222',
  sessions: [
    {
      id: 's-sa-1',
      ip: '197.210.1.1',
      user_agent: 'Firefox/130',
      signed_in_at: '2026-11-18T08:00:00Z',
      revoked_at: null,
    },
  ],
};

describe('AdminPortalPage', { timeout: 25000 }, () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('hidden access: non-staff 404 renders null, redirects to /dashboard without flashing, and fires zero staff calls', async () => {
    vi.mocked(adminApi.getAdminMe).mockRejectedValue(
      new ApiError(404, 'Not Found', { detail: 'Not Found' })
    );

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
    vi.mocked(adminApi.getAdminMe).mockResolvedValue(CAPTURED_SUPER_ADMIN_ME);
    vi.mocked(adminApi.getAdminKpis).mockResolvedValue({
      ...CAPTURED_KPIS,
      activation_rate: { percent: null, previous_percent: 55 },
      paid_conversion: { percent: 18, previous_percent: null },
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
    vi.mocked(adminApi.getAdminMe).mockResolvedValue(CAPTURED_CONTENT_ADMIN_ME);
    vi.mocked(adminApi.getAdminKpis).mockResolvedValue(CAPTURED_KPIS);

    render(<AdminPortalPage />);

    expect(await screen.findByText('Admin Portal')).toBeInTheDocument();
    expect(screen.getByText('Admin')).toBeInTheDocument();
    expect(screen.getByText('content')).toBeInTheDocument();

    expect(screen.getByRole('tab', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Workspaces' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Users' })).not.toBeInTheDocument();
  });

  it('L6: shows access message when list fetch returns 403 FORBIDDEN', async () => {
    vi.mocked(adminApi.getAdminMe).mockResolvedValue(CAPTURED_SUPPORT_ADMIN_ME);
    vi.mocked(adminApi.getAdminKpis).mockResolvedValue(CAPTURED_KPIS);
    vi.mocked(adminApi.getAdminWorkspaces).mockRejectedValue(
      new ApiError(403, 'Forbidden', {
        error: { code: 'FORBIDDEN', message: 'Missing scope support.' },
      })
    );

    render(<AdminPortalPage />);

    expect(await screen.findByRole('tab', { name: 'Workspaces' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Workspaces' }));

    expect(await screen.findByText("You don't have access to this section.")).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('workspaces tab: does not fetch per keystroke, renders explicit usage meters, roles, renewal/trial dates, and integrations', async () => {
    vi.mocked(adminApi.getAdminMe).mockResolvedValue(CAPTURED_SUPER_ADMIN_ME);
    vi.mocked(adminApi.getAdminKpis).mockResolvedValue(CAPTURED_KPIS);
    vi.mocked(adminApi.getAdminWorkspaces).mockResolvedValue({
      workspaces: [CAPTURED_WORKSPACE_ROW],
      next_cursor: null,
    });
    vi.mocked(adminApi.getAdminWorkspace).mockResolvedValue(CAPTURED_WORKSPACE_DETAIL);

    render(<AdminPortalPage />);

    expect(await screen.findByRole('tab', { name: 'Workspaces' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Workspaces' }));

    expect(await screen.findByText('Rewalk Co')).toBeInTheDocument();
    expect(adminApi.getAdminWorkspaces).toHaveBeenCalledTimes(1);

    // L4: Typing in search input must NOT fire API requests on every keystroke
    const searchInput = screen.getByPlaceholderText('Search workspace...');
    fireEvent.change(searchInput, { target: { value: 'R' } });
    fireEvent.change(searchInput, { target: { value: 'Re' } });
    fireEvent.change(searchInput, { target: { value: 'Rewalk' } });
    expect(adminApi.getAdminWorkspaces).toHaveBeenCalledTimes(1);

    // Pressing Search fires 1 request with the query
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => {
      expect(adminApi.getAdminWorkspaces).toHaveBeenCalledTimes(2);
    });
    expect(vi.mocked(adminApi.getAdminWorkspaces).mock.calls[1][0]).toMatchObject({
      query: 'Rewalk',
    });

    // Click row to open detail modal
    fireEvent.click(screen.getByText('Rewalk Co'));

    expect(await screen.findByText('Usage Meters')).toBeInTheDocument();
    // M2: explicit AI credits, Seats, and Storage meters with Unlimited for null
    expect(screen.getByText('450 / 1000')).toBeInTheDocument();
    expect(screen.getAllByText('2 / 15').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('120 MB / Unlimited')).toBeInTheDocument();

    // M3: current_period_end rendered under Renews on
    expect(screen.getByText('Renews on:')).toBeInTheDocument();
    expect(screen.getByText('Dec 15, 2026')).toBeInTheDocument();

    // L2: mapped roles instead of raw team_member
    expect(screen.getByText('Founder')).toBeInTheDocument();
    expect(screen.getByText('Team member')).toBeInTheDocument();
    expect(screen.getByText('Mentor')).toBeInTheDocument();
    expect(screen.queryByText('team_member')).not.toBeInTheDocument();

    // L8: integration chip rendered
    expect(screen.getByText('google_calendar (connected)')).toBeInTheDocument();
  });

  it('workspaces detail: shows trial_ends_at when subscription status is trialing and handles enveloped WORKSPACE_NOT_FOUND without redirecting', async () => {
    vi.mocked(adminApi.getAdminMe).mockResolvedValue(CAPTURED_SUPER_ADMIN_ME);
    vi.mocked(adminApi.getAdminKpis).mockResolvedValue(CAPTURED_KPIS);
    vi.mocked(adminApi.getAdminWorkspaces).mockResolvedValue({
      workspaces: [
        CAPTURED_WORKSPACE_ROW,
        { ...CAPTURED_WORKSPACE_ROW, id: 'ws-missing', name: 'Ghost Co' },
      ],
      next_cursor: null,
    });
    vi.mocked(adminApi.getAdminWorkspace)
      .mockResolvedValueOnce({
        ...CAPTURED_WORKSPACE_DETAIL,
        subscription: {
          plan_key: 'growth',
          plan_name: 'Growth',
          status: 'trialing',
          billing_interval: 'monthly',
          current_period_end: null,
          trial_ends_at: '2026-12-20T00:00:00Z',
        },
      })
      .mockRejectedValueOnce(
        new ApiError(404, 'Not Found', {
          error: { code: 'WORKSPACE_NOT_FOUND', message: 'No such workspace.' },
        })
      );

    render(<AdminPortalPage />);

    expect(await screen.findByRole('tab', { name: 'Workspaces' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Workspaces' }));
    expect(await screen.findByText('Rewalk Co')).toBeInTheDocument();

    // Trialing workspace shows Trial ends on
    fireEvent.click(screen.getByText('Rewalk Co'));
    expect(await screen.findByText('Trial ends on:')).toBeInTheDocument();
    expect(screen.getByText('Dec 20, 2026')).toBeInTheDocument();

    // Close modal and open missing workspace (enveloped 404 WORKSPACE_NOT_FOUND)
    fireEvent.click(screen.getByRole('button', { name: 'Close workspace detail' }));
    fireEvent.click(screen.getByText('Ghost Co'));

    expect(await screen.findByText('No such workspace.')).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('users tab: renders users including no-workspace & Suspended, opens profile, and handles USER_NOT_FOUND without redirecting', async () => {
    vi.mocked(adminApi.getAdminMe).mockResolvedValue(CAPTURED_SUPER_ADMIN_ME);
    vi.mocked(adminApi.getAdminKpis).mockResolvedValue(CAPTURED_KPIS);
    vi.mocked(adminApi.getAdminUsers).mockResolvedValue({
      users: [CAPTURED_USER_FOUNDER, CAPTURED_USER_NO_WORKSPACE],
      next_cursor: null,
    });
    vi.mocked(adminApi.getAdminUser)
      .mockResolvedValueOnce(CAPTURED_USER_PROFILE)
      .mockRejectedValueOnce(
        new ApiError(404, 'Not Found', {
          error: { code: 'USER_NOT_FOUND', message: 'No such user.' },
        })
      );
    vi.mocked(adminApi.suspendUser).mockResolvedValue();

    render(<AdminPortalPage />);

    expect(await screen.findByRole('tab', { name: 'Users' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Users' }));

    // Founder shows Suspended (never disabled); no-workspace user shows email & Pending verification
    expect(await screen.findByText('Ezra Olubi')).toBeInTheDocument();
    expect(screen.getAllByText('Suspended').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('disabled')).not.toBeInTheDocument();
    expect(screen.getAllByText('noworkspace@example.com').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Pending verification')).toBeInTheDocument();

    // Open first user profile
    const viewButtons = screen.getAllByRole('button', { name: 'View' });
    fireEvent.click(viewButtons[0]);

    expect(await screen.findByText('User Profile')).toBeInTheDocument();
    expect(screen.getByText('102.89.34.1')).toBeInTheDocument();
    expect(screen.getByText('Role: Team member')).toBeInTheDocument();

    // Open second user -> enveloped 404 USER_NOT_FOUND stays in console
    fireEvent.click(screen.getByRole('button', { name: 'Close user profile' }));
    fireEvent.click(viewButtons[1]);

    expect(await screen.findByText('No such user.')).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('L3: shows "Hidden for staff accounts" for regular Admin viewing staff, but shows real details for Super Admin', async () => {
    // 1. Regular Admin with support scope viewing staff target
    vi.mocked(adminApi.getAdminMe).mockResolvedValue(CAPTURED_SUPPORT_ADMIN_ME);
    vi.mocked(adminApi.getAdminKpis).mockResolvedValue(CAPTURED_KPIS);
    vi.mocked(adminApi.getAdminUsers).mockResolvedValue({
      users: [
        {
          id: 'usr-staff-target',
          full_name: 'Lead Super Admin',
          email: 'super@cofoundaz.com',
          status: 'active',
          activity: 'active',
          workspace_count: 0,
          primary_workspace: null,
          created_at: '2026-10-01T09:00:00Z',
          last_login_at: '2026-11-18T08:00:00Z',
        },
      ],
      next_cursor: null,
    });
    vi.mocked(adminApi.getAdminUser).mockResolvedValue(CAPTURED_STAFF_TARGET_AS_ADMIN);

    const { unmount } = render(<AdminPortalPage />);

    expect(await screen.findByRole('tab', { name: 'Users' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Users' }));
    expect(await screen.findByText('Lead Super Admin')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'View' }));

    const hiddenItems = await screen.findAllByText('Hidden for staff accounts');
    expect(hiddenItems).toHaveLength(2); // phone + sessions
    unmount();

    // 2. Super Admin viewing staff target sees real phone & sessions
    vi.clearAllMocks();
    vi.mocked(adminApi.getAdminMe).mockResolvedValue(CAPTURED_SUPER_ADMIN_ME);
    vi.mocked(adminApi.getAdminKpis).mockResolvedValue(CAPTURED_KPIS);
    vi.mocked(adminApi.getAdminUsers).mockResolvedValue({
      users: [
        {
          id: 'usr-staff-target',
          full_name: 'Lead Super Admin',
          email: 'super@cofoundaz.com',
          status: 'active',
          activity: 'active',
          workspace_count: 0,
          primary_workspace: null,
          created_at: '2026-10-01T09:00:00Z',
          last_login_at: '2026-11-18T08:00:00Z',
        },
      ],
      next_cursor: null,
    });
    vi.mocked(adminApi.getAdminUser).mockResolvedValue(CAPTURED_STAFF_TARGET_AS_SUPER_ADMIN);

    render(<AdminPortalPage />);

    expect(await screen.findByRole('tab', { name: 'Users' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Users' }));
    expect(await screen.findByText('Lead Super Admin')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'View' }));

    expect(await screen.findByText('+2348011112222')).toBeInTheDocument();
    expect(screen.getByText('197.210.1.1')).toBeInTheDocument();
    expect(screen.queryByText('Hidden for staff accounts')).not.toBeInTheDocument();
  });

  it('post-action reload error does not cause action submission to appear failed (#14)', async () => {
    vi.mocked(adminApi.getAdminMe).mockResolvedValue(CAPTURED_SUPER_ADMIN_ME);
    vi.mocked(adminApi.getAdminKpis).mockResolvedValue(CAPTURED_KPIS);
    vi.mocked(adminApi.getAdminUsers).mockResolvedValue({
      users: [CAPTURED_USER_FOUNDER],
      next_cursor: null,
    });
    vi.mocked(adminApi.getAdminUser)
      .mockResolvedValueOnce(CAPTURED_USER_PROFILE)
      .mockRejectedValueOnce(new Error('Network error on reload'));
    vi.mocked(adminApi.suspendUser).mockResolvedValue();

    render(<AdminPortalPage />);

    expect(await screen.findByRole('tab', { name: 'Users' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Users' }));
    expect(await screen.findByText('Ezra Olubi')).toBeInTheDocument();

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
      expect(adminApi.suspendUser).toHaveBeenCalledWith('usr-1', {
        reason: 'Policy violation investigation.',
        totp_code: '654321',
      });
      expect(screen.getByText('ezra@example.com is suspended.')).toBeInTheDocument();
    });
  });

  it('L5: mid-action hidden 404 revocation clears PII and redirects silently to /dashboard', async () => {
    vi.mocked(adminApi.getAdminMe).mockResolvedValue(CAPTURED_SUPER_ADMIN_ME);
    vi.mocked(adminApi.getAdminKpis).mockResolvedValue(CAPTURED_KPIS);
    vi.mocked(adminApi.getAdminUsers).mockResolvedValue({
      users: [CAPTURED_USER_FOUNDER],
      next_cursor: null,
    });
    vi.mocked(adminApi.getAdminUser).mockResolvedValue(CAPTURED_USER_PROFILE);
    vi.mocked(adminApi.suspendUser).mockRejectedValue(
      new ApiError(404, 'Not Found', { detail: 'Not Found' })
    );

    const { container } = render(<AdminPortalPage />);

    expect(await screen.findByRole('tab', { name: 'Users' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Users' }));
    expect(await screen.findByText('Ezra Olubi')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'View' }));
    expect(await screen.findByText('User Profile')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Suspend user' }));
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
    expect(screen.queryByText('ezra@example.com')).not.toBeInTheDocument();
  });

  it('mid-session revoke: redirects to /dashboard when KPIs call returns hidden 404', async () => {
    vi.mocked(adminApi.getAdminMe).mockResolvedValue(CAPTURED_SUPER_ADMIN_ME);
    vi.mocked(adminApi.getAdminKpis).mockRejectedValue(
      new ApiError(404, 'Not Found', { detail: 'Not Found' })
    );

    render(<AdminPortalPage />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/dashboard');
    });
  });

  it('L4: ignores stale out-of-order workspace search responses', async () => {
    vi.mocked(adminApi.getAdminMe).mockResolvedValue(CAPTURED_SUPER_ADMIN_ME);
    vi.mocked(adminApi.getAdminKpis).mockResolvedValue(CAPTURED_KPIS);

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
      workspaces: [{ ...CAPTURED_WORKSPACE_ROW, id: 'ws-new', name: 'Newer Co' }],
      next_cursor: null,
    });
    expect(await screen.findByText('Newer Co')).toBeInTheDocument();

    // Now resolve the first (stale) request — it must NOT overwrite Newer Co
    resolveFirst({
      workspaces: [{ ...CAPTURED_WORKSPACE_ROW, id: 'ws-old', name: 'Stale Co' }],
      next_cursor: null,
    });

    await waitFor(() => {
      expect(screen.getByText('Newer Co')).toBeInTheDocument();
      expect(screen.queryByText('Stale Co')).not.toBeInTheDocument();
    });
  });
});
