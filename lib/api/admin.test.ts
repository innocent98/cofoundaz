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
} from './admin';
import meSuperAdminJson from '@/test/fixtures/admin/admin_staff/admin_me_super_admin.json';
import meAdminJson from '@/test/fixtures/admin/admin_staff/admin_me_admin.json';
import revokedJson from '@/test/fixtures/admin/admin_staff/admin_me_after_revoke_404.json';
import kpisJson from '@/test/fixtures/admin/admin_users/dashboard_kpis.json';
import workspacesJson from '@/test/fixtures/admin/admin_users/workspaces_search.json';
import workspaceDetailJson from '@/test/fixtures/admin/admin_users/workspace_detail.json';
import workspaceUnknownJson from '@/test/fixtures/admin/admin_users/workspace_unknown.json';
import usersPageJson from '@/test/fixtures/admin/admin_users/users_page1.json';
import userProfileJson from '@/test/fixtures/admin/admin_users/user_profile.json';
import userUnknownJson from '@/test/fixtures/admin/admin_users/user_profile_unknown.json';
import wrongCodeJson from '@/test/fixtures/admin/admin_users/suspend_wrong_code.json';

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
      const superAdmin = meSuperAdminJson.data as AdminMeResponse;
      expect(hasAdminScope(superAdmin, 'support')).toBe(true);
      expect(hasAdminScope(superAdmin, 'content')).toBe(true);
      expect(hasAdminScope(superAdmin, 'anything')).toBe(true);
    });

    it('returns true only if required scope is present for regular admin', () => {
      const supportAdmin = meAdminJson.data as AdminMeResponse;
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
      expect(isHidden404(new ApiError(404, 'Not Found', revokedJson))).toBe(true);
      expect(isHidden404(new ApiError(404, 'Not Found', null))).toBe(true);
    });

    it('returns false for enveloped 404s like USER_NOT_FOUND and WORKSPACE_NOT_FOUND', () => {
      expect(isHidden404(new ApiError(404, 'Not Found', userUnknownJson))).toBe(false);
      expect(isHidden404(new ApiError(404, 'Not Found', workspaceUnknownJson))).toBe(false);
    });

    it('returns false for non-404 ApiErrors and non-ApiError values', () => {
      expect(
        isHidden404(
          // Derived variant: the captured error envelope with another code.
          new ApiError(403, 'Forbidden', {
            error: { ...wrongCodeJson.error, code: 'FORBIDDEN' },
          })
        )
      ).toBe(false);
      expect(isHidden404(new Error('Network failure'))).toBe(false);
    });
  });

  describe('api calls', () => {
    it('getAdminMe unwraps captured /admin/me response', async () => {
      vi.mocked(client.apiClient).mockResolvedValueOnce(meAdminJson);

      const res = await getAdminMe();
      expect(client.apiClient).toHaveBeenCalledWith('/admin/me');
      expect(res).toEqual(meAdminJson.data);
    });

    it('getAdminKpis unwraps captured /admin/dashboard/kpis response including null percents', async () => {
      vi.mocked(client.apiClient).mockResolvedValueOnce(kpisJson);

      const res = await getAdminKpis();
      expect(client.apiClient).toHaveBeenCalledWith('/admin/dashboard/kpis');
      expect(res).toEqual(kpisJson.data);
      expect(res.activation_rate.previous_percent).toBeNull();
    });

    it('getAdminWorkspaces handles query parameters, cursor pagination, and AbortSignal', async () => {
      // Derived variant: the captured page with a further page available.
      vi.mocked(client.apiClient).mockResolvedValueOnce({
        ...workspacesJson,
        meta: { ...workspacesJson.meta, next_cursor: 'cursor-123' },
      });

      const controller = new AbortController();
      const res = await getAdminWorkspaces(
        {
          query: 'Nova',
          stage: 'idea',
          billing_status: 'free',
          cursor: 'prev-cursor',
          limit: 20,
        },
        { signal: controller.signal }
      );

      expect(client.apiClient).toHaveBeenCalledWith(
        '/admin/workspaces?query=Nova&stage=idea&billing_status=free&cursor=prev-cursor&limit=20',
        { signal: controller.signal }
      );
      expect(res).toEqual({
        workspaces: workspacesJson.data.workspaces,
        next_cursor: 'cursor-123',
      });
    });

    it('getAdminWorkspace unwraps captured /admin/workspaces/{id} detail payload', async () => {
      vi.mocked(client.apiClient).mockResolvedValueOnce(workspaceDetailJson);
      const { id } = workspaceDetailJson.data;

      const res = await getAdminWorkspace(id);
      expect(client.apiClient).toHaveBeenCalledWith(`/admin/workspaces/${id}`);
      expect(res).toEqual(workspaceDetailJson.data);
    });

    it('getAdminUsers unwraps captured /admin/users response including users with no workspace', async () => {
      vi.mocked(client.apiClient).mockResolvedValueOnce(usersPageJson);

      const res = await getAdminUsers({
        query: 'ada',
        billing_status: 'active',
        activity: 'active',
        cursor: 'cur-1',
        limit: 20,
      });

      expect(client.apiClient).toHaveBeenCalledWith(
        '/admin/users?query=ada&billing_status=active&activity=active&cursor=cur-1&limit=20'
      );
      expect(res).toEqual({
        users: usersPageJson.data.users,
        next_cursor: usersPageJson.meta.next_cursor,
      });
      expect(res.users[0].primary_workspace).toBeNull();
    });

    it('getAdminUser unwraps captured /admin/users/{id} profile payload', async () => {
      vi.mocked(client.apiClient).mockResolvedValueOnce(userProfileJson);
      const { id } = userProfileJson.data;

      const res = await getAdminUser(id);
      expect(client.apiClient).toHaveBeenCalledWith(`/admin/users/${id}`);
      expect(res).toEqual(userProfileJson.data);
    });

    it('suspendUser POSTs to /admin/users/{id}/suspend with reason and totp_code', async () => {
      vi.mocked(client.apiClient).mockResolvedValueOnce(undefined);
      const payload = { reason: 'Fraud activity confirmed', totp_code: '123456' };

      await suspendUser('u-1', payload);
      expect(client.apiClient).toHaveBeenCalledWith('/admin/users/u-1/suspend', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    });

    it('unsuspendUser POSTs to /admin/users/{id}/unsuspend with reason and totp_code', async () => {
      vi.mocked(client.apiClient).mockResolvedValueOnce(undefined);
      const payload = { reason: 'Identity verified', totp_code: '654321' };

      await unsuspendUser('u-1', payload);
      expect(client.apiClient).toHaveBeenCalledWith('/admin/users/u-1/unsuspend', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    });

    it('sendUserPasswordReset POSTs to /admin/users/{id}/reset-password', async () => {
      vi.mocked(client.apiClient).mockResolvedValueOnce(undefined);
      const payload = { reason: 'User requested reset', totp_code: '112233' };

      await sendUserPasswordReset('u-1', payload);
      expect(client.apiClient).toHaveBeenCalledWith('/admin/users/u-1/reset-password', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    });

    it('resendUserVerification POSTs to /admin/users/{id}/resend-verification', async () => {
      vi.mocked(client.apiClient).mockResolvedValueOnce(undefined);
      const payload = { reason: 'Email not delivered previously', totp_code: '998877' };

      await resendUserVerification('u-1', payload);
      expect(client.apiClient).toHaveBeenCalledWith('/admin/users/u-1/resend-verification', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    });
  });
});
