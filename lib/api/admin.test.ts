import { describe, expect, it, vi, beforeEach } from 'vitest';
import * as client from './client';
import {
  getAdminMe,
  getAdminKpis,
  getAdminWorkspaces,
  getAdminWorkspace,
  getAdminUsers,
  getAdminUser,
  suspendUser,
  unsuspendUser,
  sendUserPasswordReset,
  resendUserVerification,
  hasAdminScope,
  isHidden404,
  ApiError,
  type AdminMeResponse,
  type DashboardKpisResponse,
  type AdminWorkspaceRow,
  type AdminWorkspaceDetail,
  type AdminUserRow,
  type AdminUserDetail,
} from './admin';

vi.mock('./client', async (orig) => ({
  ...(await orig<typeof import('./client')>()),
  apiClient: vi.fn(),
}));

describe('admin api', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('hasAdminScope', () => {
    it('returns true for Super Admin regardless of scopes array', () => {
      const superAdmin: AdminMeResponse = {
        user_id: 'sa-1',
        email: 'super@cofoundaz.com',
        full_name: 'Super Admin',
        role: 'super_admin',
        scopes: [],
      };
      expect(hasAdminScope(superAdmin, 'support')).toBe(true);
      expect(hasAdminScope(superAdmin, 'content')).toBe(true);
      expect(hasAdminScope(superAdmin, 'anything')).toBe(true);
    });

    it('returns true only if required scope is present for regular admin', () => {
      const supportAdmin: AdminMeResponse = {
        user_id: 'adm-1',
        email: 'support@cofoundaz.com',
        full_name: 'Support Admin',
        role: 'admin',
        scopes: ['support', 'moderation'],
      };
      expect(hasAdminScope(supportAdmin, 'support')).toBe(true);
      expect(hasAdminScope(supportAdmin, 'moderation')).toBe(true);
      expect(hasAdminScope(supportAdmin, 'content')).toBe(false);
    });

    it('returns false for null me object', () => {
      expect(hasAdminScope(null, 'support')).toBe(false);
    });
  });

  describe('isHidden404', () => {
    it('returns true for hidden staff-guard 404 without an error envelope code', () => {
      expect(isHidden404(new ApiError(404, 'Not Found', { detail: 'Not Found' }))).toBe(true);
      expect(isHidden404(new ApiError(404, 'Not Found', null))).toBe(true);
    });

    it('returns false for enveloped 404s like USER_NOT_FOUND and WORKSPACE_NOT_FOUND', () => {
      expect(
        isHidden404(
          new ApiError(404, 'Not Found', {
            error: { code: 'USER_NOT_FOUND', message: 'No such user.' },
          })
        )
      ).toBe(false);
      expect(
        isHidden404(
          new ApiError(404, 'Not Found', {
            error: { code: 'WORKSPACE_NOT_FOUND', message: 'No such workspace.' },
          })
        )
      ).toBe(false);
    });

    it('returns false for non-404 ApiErrors and non-ApiError values', () => {
      expect(
        isHidden404(
          new ApiError(403, 'Forbidden', {
            error: { code: 'FORBIDDEN', message: 'Forbidden' },
          })
        )
      ).toBe(false);
      expect(isHidden404(new Error('Network failure'))).toBe(false);
    });
  });

  describe('api calls', () => {
    it('getAdminMe unwraps captured /admin/me response', async () => {
      const mockMe: AdminMeResponse = {
        user_id: 'usr-admin-1',
        email: 'support@cofoundaz.com',
        full_name: 'Ada Support',
        role: 'admin',
        scopes: ['support'],
      };
      vi.mocked(client.apiClient).mockResolvedValueOnce({ data: mockMe });

      const res = await getAdminMe();
      expect(client.apiClient).toHaveBeenCalledWith('/admin/me');
      expect(res).toEqual(mockMe);
    });

    it('getAdminKpis unwraps captured /admin/dashboard/kpis response including null percents', async () => {
      const mockKpis: DashboardKpisResponse = {
        total_workspaces: { value: 120, new_in_window: 15 },
        activation_rate: { percent: null, previous_percent: null },
        paid_conversion: { percent: 12.5, previous_percent: null },
        mrr: { minor: 5000000, currency: 'NGN' },
        signups_series: [{ date: '2026-10-01', signups: 10, activations: 8 }],
      };
      vi.mocked(client.apiClient).mockResolvedValueOnce({ data: mockKpis });

      const res = await getAdminKpis();
      expect(client.apiClient).toHaveBeenCalledWith('/admin/dashboard/kpis');
      expect(res).toEqual(mockKpis);
    });

    it('getAdminWorkspaces handles query parameters, cursor pagination, and AbortSignal', async () => {
      const mockWorkspaces: AdminWorkspaceRow[] = [
        {
          id: 'ws-1',
          name: 'Rewalk Co',
          owner_name: 'Femi Founder',
          owner_email: 'femi@example.com',
          stage: 'idea',
          seats: 2,
          members: 3,
          plan_key: 'starter',
          billing_status: 'free',
          health_score: 74,
          country: 'NG',
          last_active_at: '2026-11-18T10:00:00Z',
          created_at: '2026-11-01T09:00:00Z',
        },
      ];
      vi.mocked(client.apiClient).mockResolvedValueOnce({
        data: { workspaces: mockWorkspaces },
        meta: { next_cursor: 'cursor-123' },
      });

      const controller = new AbortController();
      const res = await getAdminWorkspaces(
        {
          query: 'Rewalk',
          stage: 'idea',
          billing_status: 'free',
          cursor: 'prev-cursor',
          limit: 20,
        },
        { signal: controller.signal }
      );

      expect(client.apiClient).toHaveBeenCalledWith(
        '/admin/workspaces?query=Rewalk&stage=idea&billing_status=free&cursor=prev-cursor&limit=20',
        { signal: controller.signal }
      );
      expect(res).toEqual({
        workspaces: mockWorkspaces,
        next_cursor: 'cursor-123',
      });
    });

    it('getAdminWorkspace unwraps captured /admin/workspaces/{id} detail payload', async () => {
      const mockDetail: AdminWorkspaceDetail = {
        id: 'ws-1',
        name: 'Rewalk Co',
        owner_name: 'Femi Founder',
        owner_email: 'femi@example.com',
        stage: 'growth',
        country: 'NG',
        health_score: 85,
        members: [
          {
            user_id: 'u-1',
            full_name: 'Femi Founder',
            email: 'femi@example.com',
            role: 'founder',
            joined_at: '2026-11-01T09:00:00Z',
          },
          {
            user_id: 'u-2',
            full_name: 'Tola Teammate',
            email: 'tola@example.com',
            role: 'team_member',
            joined_at: '2026-11-02T09:00:00Z',
          },
        ],
        subscription: {
          plan_key: 'growth',
          plan_name: 'Growth',
          status: 'active',
          billing_interval: 'monthly',
          current_period_end: '2026-12-01T00:00:00Z',
          trial_ends_at: null,
        },
        usage: {
          ai_credits_30d: 450,
          ai_credits_limit: 1000,
          seats_used: 2,
          seats_limit: 5,
          storage_mb: 120,
          storage_limit_mb: null,
        },
        integrations: [
          { provider: 'google_calendar', status: 'connected', connected_at: '2026-11-05T12:00:00Z' },
        ],
        created_at: '2026-11-01T09:00:00Z',
        last_active_at: '2026-11-18T10:00:00Z',
      };
      vi.mocked(client.apiClient).mockResolvedValueOnce({ data: mockDetail });

      const res = await getAdminWorkspace('ws-1');
      expect(client.apiClient).toHaveBeenCalledWith('/admin/workspaces/ws-1');
      expect(res).toEqual(mockDetail);
    });

    it('getAdminUsers unwraps captured /admin/users response including users with no workspace', async () => {
      const mockUsers: AdminUserRow[] = [
        {
          id: 'u-1',
          full_name: 'Femi Founder',
          email: 'femi@example.com',
          status: 'active',
          activity: 'active',
          workspace_count: 2,
          primary_workspace: {
            workspace_id: 'ws-1',
            workspace_name: 'Rewalk Co',
            plan_key: 'starter',
            billing_status: 'free',
          },
          created_at: '2026-11-01T09:00:00Z',
          last_login_at: '2026-11-18T08:30:00Z',
        },
        {
          id: 'u-2',
          full_name: null,
          email: 'pending@example.com',
          status: 'pending_verification',
          activity: 'dormant',
          workspace_count: 0,
          primary_workspace: null,
          created_at: '2026-11-10T09:00:00Z',
          last_login_at: null,
        },
      ];
      vi.mocked(client.apiClient).mockResolvedValueOnce({
        data: { users: mockUsers },
        meta: { next_cursor: 'user-cursor-99' },
      });

      const res = await getAdminUsers({
        query: 'femi',
        billing_status: 'active',
        activity: 'active',
        cursor: 'cur-1',
        limit: 20,
      });

      expect(client.apiClient).toHaveBeenCalledWith(
        '/admin/users?query=femi&billing_status=active&activity=active&cursor=cur-1&limit=20'
      );
      expect(res).toEqual({
        users: mockUsers,
        next_cursor: 'user-cursor-99',
      });
    });

    it('getAdminUser unwraps captured /admin/users/{id} profile payload', async () => {
      const mockDetail: AdminUserDetail = {
        id: 'u-1',
        full_name: 'Femi Founder',
        email: 'femi@example.com',
        phone: '+2348012345678',
        status: 'active',
        activity: 'active',
        is_staff: false,
        workspaces: [
          {
            workspace_id: 'ws-1',
            workspace_name: 'Rewalk Co',
            role: 'founder',
            plan_key: 'starter',
            billing_status: 'free',
          },
        ],
        sessions: [
          {
            id: 's-1',
            ip: '127.0.0.1',
            user_agent: 'Mozilla/5.0',
            signed_in_at: '2026-11-18T08:00:00Z',
            revoked_at: null,
          },
        ],
        can: {
          suspend: true,
          unsuspend: false,
          reset_password: true,
          resend_verification: false,
        },
        created_at: '2026-11-01T09:00:00Z',
        last_login_at: '2026-11-18T08:00:00Z',
      };
      vi.mocked(client.apiClient).mockResolvedValueOnce({ data: mockDetail });

      const res = await getAdminUser('u-1');
      expect(client.apiClient).toHaveBeenCalledWith('/admin/users/u-1');
      expect(res).toEqual(mockDetail);
    });

    it('suspendUser POSTs to /admin/users/{id}/suspend with reason and totp_code', async () => {
      vi.mocked(client.apiClient).mockResolvedValueOnce({});
      const payload = { reason: 'Fraud activity confirmed', totp_code: '123456' };

      await suspendUser('u-1', payload);
      expect(client.apiClient).toHaveBeenCalledWith('/admin/users/u-1/suspend', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    });

    it('unsuspendUser POSTs to /admin/users/{id}/unsuspend with reason and totp_code', async () => {
      vi.mocked(client.apiClient).mockResolvedValueOnce({});
      const payload = { reason: 'Identity verified', totp_code: '654321' };

      await unsuspendUser('u-1', payload);
      expect(client.apiClient).toHaveBeenCalledWith('/admin/users/u-1/unsuspend', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    });

    it('sendUserPasswordReset POSTs to /admin/users/{id}/reset-password', async () => {
      vi.mocked(client.apiClient).mockResolvedValueOnce({});
      const payload = { reason: 'User requested reset', totp_code: '112233' };

      await sendUserPasswordReset('u-1', payload);
      expect(client.apiClient).toHaveBeenCalledWith('/admin/users/u-1/reset-password', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    });

    it('resendUserVerification POSTs to /admin/users/{id}/resend-verification', async () => {
      vi.mocked(client.apiClient).mockResolvedValueOnce({});
      const payload = { reason: 'Email not delivered previously', totp_code: '998877' };

      await resendUserVerification('u-1', payload);
      expect(client.apiClient).toHaveBeenCalledWith('/admin/users/u-1/resend-verification', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    });
  });
});
