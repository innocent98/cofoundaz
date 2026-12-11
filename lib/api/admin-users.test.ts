import { describe, expect, it, vi, beforeEach } from 'vitest';
import * as client from './client';
import {
  ApiError,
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
  type AdminMeResponse,
} from './admin-users';

vi.mock('./client', async (orig) => ({
  ...(await orig<typeof import('./client')>()),
  apiClient: vi.fn(),
}));

describe('Admin Users API (lib/api/admin-users.ts)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('hasAdminScope', () => {
    it('returns true for Super Admin regardless of scopes array', () => {
      const superAdmin: AdminMeResponse = {
        user_id: 'usr_sa_01',
        role: 'super_admin',
        scopes: [],
        email: 'sa@cofoundaz.com',
        full_name: 'Super Admin',
      };
      expect(hasAdminScope(superAdmin, 'support')).toBe(true);
      expect(hasAdminScope(superAdmin, 'content')).toBe(true);
      expect(hasAdminScope(superAdmin, 'moderation')).toBe(true);
      expect(hasAdminScope(superAdmin, 'anything')).toBe(true);
    });

    it('returns true only if required scope is present for regular admin', () => {
      const supportAdmin: AdminMeResponse = {
        user_id: 'usr_adm_01',
        role: 'admin',
        scopes: ['support', 'moderation'],
        email: 'staff@cofoundaz.com',
        full_name: 'Support Admin',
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
    it('returns true for hidden 404 without error code (admin_me_after_revoke_404.json)', () => {
      expect(isHidden404(new ApiError(404, 'Not Found', { detail: 'Not Found' }))).toBe(true);
    });

    it('returns false for enveloped 404 with error.code (workspace_unknown.json / user_profile_unknown.json)', () => {
      expect(
        isHidden404(
          new ApiError(404, 'No such workspace.', {
            error: { code: 'WORKSPACE_NOT_FOUND', message: 'No such workspace.' },
          })
        )
      ).toBe(false);
      expect(
        isHidden404(
          new ApiError(404, 'No such user.', {
            error: { code: 'USER_NOT_FOUND', message: 'No such user.' },
          })
        )
      ).toBe(false);
    });

    it('returns false for non-404 ApiErrors and non-ApiErrors', () => {
      expect(isHidden404(new ApiError(403, 'Forbidden', {}))).toBe(false);
      expect(isHidden404(new Error('Network error'))).toBe(false);
    });
  });

  describe('real API contract calls', () => {
    it('getAdminMe calls /admin/me and unwraps real envelope', async () => {
      const rawApiResponseBody = {
        data: {
          user_id: 'usr_sa_01',
          role: 'super_admin',
          scopes: [],
          email: 'admin@cofoundaz.com',
          full_name: 'Victor Super Admin',
        },
      };
      vi.mocked(client.apiClient).mockResolvedValueOnce(rawApiResponseBody);

      const res = await getAdminMe();
      expect(client.apiClient).toHaveBeenCalledWith('/admin/me');
      expect(res).toEqual(rawApiResponseBody.data);
    });

    it('getAdminKpis calls /admin/dashboard/kpis and returns KPI metrics including percent: null', async () => {
      const rawApiResponseBody = {
        data: {
          total_workspaces: { value: 1420, new_in_window: 85 },
          activation_rate: { percent: 64.0, previous_percent: 61.0 },
          paid_conversion: { percent: null, previous_percent: null },
          mrr: { minor: 18200000, currency: 'NGN' },
          signups_series: [
            { date: '2026-10-15', signups: 12, activations: 8 },
            { date: '2026-10-16', signups: 15, activations: 10 },
          ],
        },
      };
      vi.mocked(client.apiClient).mockResolvedValueOnce(rawApiResponseBody);

      const res = await getAdminKpis();
      expect(client.apiClient).toHaveBeenCalledWith('/admin/dashboard/kpis');
      expect(res).toEqual(rawApiResponseBody.data);
    });

    it('getAdminWorkspaces parses exact captured workspace list fields', async () => {
      const rawApiResponseBody = {
        data: {
          workspaces: [
            {
              id: 'ws_test_01',
              name: 'Paystack Clone',
              owner_name: 'Shola Akinlade',
              owner_email: 'shola@example.com',
              stage: 'growth',
              seats: 12,
              plan_key: 'scale',
              billing_status: 'active',
              health_score: 95,
              country: 'NG',
              last_active_at: '2026-11-18T10:00:00Z',
              created_at: '2026-01-01T00:00:00Z',
            },
          ],
        },
        meta: {
          next_cursor: 'cur_next_100',
        },
      };
      vi.mocked(client.apiClient).mockResolvedValueOnce(rawApiResponseBody);

      const res = await getAdminWorkspaces({
        query: 'Paystack',
        stage: 'growth',
        billing_status: 'active',
        cursor: 'cur_prev_99',
        limit: 20,
      });

      expect(client.apiClient).toHaveBeenCalledWith(
        '/admin/workspaces?query=Paystack&stage=growth&billing_status=active&cursor=cur_prev_99&limit=20'
      );
      expect(res.workspaces).toHaveLength(1);
      expect(res.workspaces[0].owner_name).toBe('Shola Akinlade');
      expect(res.workspaces[0].owner_email).toBe('shola@example.com');
      expect(res.workspaces[0].plan_key).toBe('scale');
      expect(res.workspaces[0].name).toBe('Paystack Clone');
      expect(res.next_cursor).toBe('cur_next_100');
    });

    it('getAdminWorkspace returns exact captured fields (usage.*, subscription.current_period_end, integrations)', async () => {
      const rawApiResponseBody = {
        data: {
          id: 'ws_test_01',
          name: 'Paystack Clone',
          owner_name: 'Shola Akinlade',
          owner_email: 'shola@example.com',
          stage: 'growth',
          seats: 12,
          plan_key: 'scale',
          billing_status: 'active',
          members: [
            {
              user_id: 'usr_founder_01',
              full_name: 'Shola Akinlade',
              email: 'shola@example.com',
              role: 'founder',
              joined_at: '2026-01-01T00:00:00Z',
            },
            {
              user_id: 'usr_tm_02',
              full_name: 'Ezra Olubi',
              email: 'ezra@example.com',
              role: 'team_member',
              joined_at: '2026-02-01T00:00:00Z',
            },
          ],
          usage: {
            ai_credits_30d: 450,
            ai_credits_limit: 1000,
            seats_used: 12,
            seats_limit: 15,
            storage_mb: 512,
            storage_limit_mb: 10240,
          },
          subscription: {
            plan_key: 'scale',
            plan_name: 'Scale',
            status: 'active',
            billing_interval: 'annual',
            current_period_end: '2026-12-01T00:00:00Z',
            trial_ends_at: null,
          },
          integrations: [
            { provider: 'slack', status: 'connected', connected_at: '2026-03-01T00:00:00Z' },
          ],
          health_score: 95,
          country: 'NG',
          created_at: '2026-01-01T00:00:00Z',
          last_active_at: '2026-11-18T10:00:00Z',
        },
      };
      vi.mocked(client.apiClient).mockResolvedValueOnce(rawApiResponseBody);

      const res = await getAdminWorkspace('ws_test_01');
      expect(client.apiClient).toHaveBeenCalledWith('/admin/workspaces/ws_test_01');
      expect(res.owner_name).toBe('Shola Akinlade');
      expect(res.usage.ai_credits_30d).toBe(450);
      expect(res.usage.seats_used).toBe(12);
      expect(res.usage.seats_limit).toBe(15);
      expect(res.usage.storage_mb).toBe(512);
      expect(res.subscription?.plan_key).toBe('scale');
      expect(res.subscription?.current_period_end).toBe('2026-12-01T00:00:00Z');
      expect(res.members[0].full_name).toBe('Shola Akinlade');
    });

    it('getAdminUsers parses exact captured fields (primary_workspace.workspace_name, plan_key, last_login_at)', async () => {
      const rawApiResponseBody = {
        data: {
          users: [
            {
              id: 'usr_founder_01',
              full_name: 'Ezra Olubi',
              email: 'ezra@example.com',
              status: 'active',
              activity: 'active',
              workspace_count: 2,
              primary_workspace: {
                workspace_id: 'ws_1',
                workspace_name: 'Paystack',
                billing_status: 'active',
                plan_key: 'pro',
              },
              created_at: '2026-01-01T00:00:00Z',
              last_login_at: '2026-11-18T09:30:00Z',
            },
          ],
        },
        meta: {
          next_cursor: 'cur_usr_50',
        },
      };
      vi.mocked(client.apiClient).mockResolvedValueOnce(rawApiResponseBody);

      const res = await getAdminUsers({
        query: 'Ezra',
        billing_status: 'active',
        activity: 'active',
        cursor: 'cur_usr_0',
        limit: 20,
      });

      expect(client.apiClient).toHaveBeenCalledWith(
        '/admin/users?query=Ezra&billing_status=active&activity=active&cursor=cur_usr_0&limit=20'
      );
      expect(res.users[0].primary_workspace?.workspace_name).toBe('Paystack');
      expect(res.users[0].primary_workspace?.plan_key).toBe('pro');
      expect(res.users[0].last_login_at).toBe('2026-11-18T09:30:00Z');
      expect(res.next_cursor).toBe('cur_usr_50');
    });

    it('getAdminUser parses exact captured fields (ip, signed_in_at, revoked_at, workspace_id)', async () => {
      const rawApiResponseBody = {
        data: {
          id: 'usr_founder_01',
          full_name: 'Ezra Olubi',
          email: 'ezra@example.com',
          phone: '+2348099887766',
          status: 'disabled',
          activity: 'active',
          is_staff: false,
          workspaces: [
            {
              workspace_id: 'ws_1',
              workspace_name: 'Paystack',
              role: 'founder',
              plan_key: 'pro',
              billing_status: 'active',
            },
          ],
          sessions: [
            {
              id: 'sess_1',
              ip: '102.89.34.1',
              user_agent: 'Chrome/120',
              signed_in_at: '2026-11-18T09:30:00Z',
              revoked_at: '2026-11-18T10:00:00Z',
            },
          ],
          can: {
            suspend: false,
            unsuspend: true,
            reset_password: true,
            resend_verification: false,
          },
          created_at: '2026-01-01T00:00:00Z',
          last_login_at: '2026-11-18T09:30:00Z',
        },
      };
      vi.mocked(client.apiClient).mockResolvedValueOnce(rawApiResponseBody);

      const res = await getAdminUser('usr_founder_01');
      expect(client.apiClient).toHaveBeenCalledWith('/admin/users/usr_founder_01');
      expect(res.sessions[0].ip).toBe('102.89.34.1');
      expect(res.sessions[0].signed_in_at).toBe('2026-11-18T09:30:00Z');
      expect(res.sessions[0].revoked_at).toBe('2026-11-18T10:00:00Z');
      expect(res.workspaces[0].workspace_id).toBe('ws_1');
      expect(res.workspaces[0].workspace_name).toBe('Paystack');
      expect(res.can.unsuspend).toBe(true);
    });

    it('suspendUser POSTs valid step-up payload with reason and totp_code', async () => {
      vi.mocked(client.apiClient).mockResolvedValueOnce({});
      const payload = { reason: 'Violation of acceptable use policy', totp_code: '456789' };

      await suspendUser('usr_1', payload);
      expect(client.apiClient).toHaveBeenCalledWith('/admin/users/usr_1/suspend', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    });

    it('unsuspendUser POSTs valid step-up payload with reason and totp_code', async () => {
      vi.mocked(client.apiClient).mockResolvedValueOnce({});
      const payload = { reason: 'Account appeal approved by staff', totp_code: '123456' };

      await unsuspendUser('usr_1', payload);
      expect(client.apiClient).toHaveBeenCalledWith('/admin/users/usr_1/unsuspend', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    });

    it('sendUserPasswordReset POSTs valid payload with reason and totp_code', async () => {
      vi.mocked(client.apiClient).mockResolvedValueOnce({});
      const payload = { reason: 'Staff triggered recovery', totp_code: '112233' };

      await sendUserPasswordReset('usr_1', payload);
      expect(client.apiClient).toHaveBeenCalledWith('/admin/users/usr_1/reset-password', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    });

    it('resendUserVerification POSTs valid payload with reason and totp_code', async () => {
      vi.mocked(client.apiClient).mockResolvedValueOnce({});
      const payload = { reason: 'User verification resend requested', totp_code: '998877' };

      await resendUserVerification('usr_1', payload);
      expect(client.apiClient).toHaveBeenCalledWith('/admin/users/usr_1/resend-verification', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    });
  });
});
