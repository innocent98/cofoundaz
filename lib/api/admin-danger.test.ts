import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { getDangerZone, listApprovals, requestApproval, approveRequest, disableMaintenance, getPlatformStatus } from './admin-danger';
import { apiClient } from './client';
import overview from '@/test/fixtures/admin/admin_danger_zone/danger_zone_overview.json';
import listAll from '@/test/fixtures/admin/admin_danger_zone/approvals_list_all.json';
import created from '@/test/fixtures/admin/admin_danger_zone/request_created.json';
import approved from '@/test/fixtures/admin/admin_danger_zone/request_approved_maintenance_on.json';
import disabled from '@/test/fixtures/admin/admin_danger_zone/maintenance_disabled.json';
import statusOn from '@/test/fixtures/admin/admin_danger_zone/status_on.json';

vi.mock('./client', async () => {
  const actual = await vi.importActual<typeof import('./client')>('./client');
  return { ...actual, apiClient: vi.fn() };
});
const call = () => vi.mocked(apiClient).mock.calls[0];

describe('admin-danger API (captured shapes)', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.unstubAllGlobals());

  it('reads the overview from data', async () => {
    vi.mocked(apiClient).mockResolvedValueOnce(overview);
    const res = await getDangerZone();
    expect(call()[0]).toBe('/super-admin/danger-zone');
    expect(res.eligible_approvers).toHaveLength(1);
    expect(res.last_global_signout_at).toBeNull();
  });

  it('lists requests from data.requests and the cursor from meta.next_cursor, with status and cursor in the query', async () => {
    vi.mocked(apiClient).mockResolvedValueOnce(listAll);
    const res = await listApprovals({ status: 'pending', cursor: 'abc' });
    expect(call()[0]).toBe('/super-admin/approvals?status=pending&cursor=abc&limit=20');
    expect(res.requests).toHaveLength(listAll.data.requests.length);
    expect(res.next_cursor).toBeNull();
  });

  it('"All" sends no status', async () => {
    vi.mocked(apiClient).mockResolvedValueOnce(listAll);
    await listApprovals({});
    expect(call()[0]).toBe('/super-admin/approvals?limit=20');
  });

  it('request drops an empty message and an empty approver, and never sends a message for sign-out', async () => {
    vi.mocked(apiClient).mockResolvedValue(created);
    await requestApproval({ action: 'maintenance_enable', reason: 'r'.repeat(12), totp_code: '123456', message: '  ', approver_user_id: '' });
    expect(JSON.parse(call()[1]!.body as string)).toEqual({ action: 'maintenance_enable', reason: 'r'.repeat(12), totp_code: '123456' });
    vi.mocked(apiClient).mockClear();
    await requestApproval({ action: 'global_signout', reason: 'r'.repeat(12), totp_code: '123456', message: 'oops', approver_user_id: 'u1' });
    expect(JSON.parse(call()[1]!.body as string)).toEqual({ action: 'global_signout', reason: 'r'.repeat(12), totp_code: '123456', approver_user_id: 'u1' });
  });

  it('approve posts only reason and code to the id path and returns the settled request', async () => {
    vi.mocked(apiClient).mockResolvedValueOnce(approved);
    const res = await approveRequest('id 1', { reason: 'r'.repeat(12), totp_code: '123456' });
    expect(call()[0]).toBe('/super-admin/approvals/id%201/approve');
    expect(res.status).toBe('approved');
  });

  it('disable returns the maintenance state', async () => {
    vi.mocked(apiClient).mockResolvedValueOnce(disabled);
    const res = await disableMaintenance({ reason: 'r'.repeat(12), totp_code: '123456' });
    expect(call()[0]).toBe('/super-admin/maintenance/disable');
    expect(res.enabled).toBe(false);
  });

  it('platform status is a plain unauthenticated fetch and a failure gives null', async () => {
    const f = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(statusOn), { status: 200 })).mockRejectedValueOnce(new Error('x'));
    vi.stubGlobal('fetch', f);
    expect((await getPlatformStatus())?.enabled).toBe(true);
    expect(f.mock.calls[0][0]).toMatch(/\/platform\/status$/);
    expect(f.mock.calls[0][1].headers).toBeUndefined();
    expect(await getPlatformStatus()).toBeNull();
  });
});
