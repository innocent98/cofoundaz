import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  getSuperAdminAudit,
  getSuperAdminAuditRecent,
  exportSuperAdminAuditCsv,
  getSuperAdminStaff,
  getSuperAdminFlags,
  getFlagImpact,
  updateSuperAdminFlag,
  getSuperAdminBilling,
  overrideRefund,
  overrideCompleteRefund,
  overrideCredit,
} from './admin-super';
import { apiClient, ApiError } from './client';
import * as session from '@/lib/auth/session';
// Every fixture below is a verbatim capture from cofoundaz-api/e2e/_captures (test/fixtures/admin).
import auditPage1 from '@/test/fixtures/admin/admin_staff/audit_page1.json';
import auditPage2 from '@/test/fixtures/admin/admin_staff/audit_page2.json';
import auditNoReason from '@/test/fixtures/admin/admin_staff/audit_export_no_reason.json';
import staffListTwo from '@/test/fixtures/admin/admin_staff/staff_list_two.json';
import flagsList from '@/test/fixtures/admin/admin_flags/list_trimmed_to_this_run.json';
import impactPreview from '@/test/fixtures/admin/admin_flags/impact_preview.json';
import billingOverview from '@/test/fixtures/admin/admin_billing/overview.json';
import refundPartial from '@/test/fixtures/admin/admin_billing/refund_partial_ok.json';
import refundReplay from '@/test/fixtures/admin/admin_billing/refund_replay.json';
import creditOk from '@/test/fixtures/admin/admin_billing/credit_ok.json';

vi.mock('./client', async () => {
  const actual = await vi.importActual<typeof import('./client')>('./client');
  return { ...actual, apiClient: vi.fn() };
});

const call = (n = 0) => vi.mocked(apiClient).mock.calls[n];

describe('admin-super API (captured shapes)', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.unstubAllGlobals());

  describe('audit', () => {
    it('reads entries from data.entries and the cursor from meta.next_cursor', async () => {
      vi.mocked(apiClient).mockResolvedValueOnce(auditPage1);
      const res = await getSuperAdminAudit({ limit: 25 });
      expect(call()[0]).toBe('/super-admin/audit?limit=25');
      expect(res.items.length).toBe(auditPage1.data.entries.length);
      expect(res.items[0].actor_user_id).toBe(auditPage1.data.entries[0].actor_user_id);
      expect(res.next_cursor).toBe(auditPage1.meta.next_cursor);
    });

    it('a last page has a null cursor, and a row with no human actor keeps null actor fields', async () => {
      vi.mocked(apiClient).mockResolvedValueOnce(auditPage2);
      const res = await getSuperAdminAudit();
      expect(res.next_cursor).toBeNull();
      const bootstrapped = res.items.find((i) => i.action === 'staff.bootstrapped');
      expect(bootstrapped?.actor_user_id).toBeNull();
      expect(bootstrapped?.actor_email).toBeNull();
    });

    it('sends actor_id, action, workspace_id, date_from and date_to (never the old names) and skips "all"', async () => {
      vi.mocked(apiClient).mockResolvedValueOnce(auditPage1);
      await getSuperAdminAudit({
        actor_id: 'e5c34d48-9d41-4a01-ba44-34b34ce128bc',
        action: 'staff.',
        workspace_id: 'b39847c5-ced1-49de-b6d7-27e7e4ce3869',
        date_from: '2026-10-31T00:00:00.000Z',
        date_to: '2026-10-31T23:59:59.999Z',
        cursor: 'abc',
      });
      const url = new URL(call()[0] as string, 'http://x');
      expect(url.searchParams.get('actor_id')).toBe('e5c34d48-9d41-4a01-ba44-34b34ce128bc');
      expect(url.searchParams.get('action')).toBe('staff.');
      expect(url.searchParams.get('workspace_id')).toBe('b39847c5-ced1-49de-b6d7-27e7e4ce3869');
      expect(url.searchParams.get('date_from')).toBe('2026-10-31T00:00:00.000Z');
      expect(url.searchParams.get('date_to')).toBe('2026-10-31T23:59:59.999Z');
      expect(url.searchParams.get('cursor')).toBe('abc');
      expect(url.searchParams.has('actor')).toBe(false);
      expect(url.searchParams.has('start_date')).toBe(false);

      vi.mocked(apiClient).mockResolvedValueOnce(auditPage1);
      await getSuperAdminAudit({ action: 'all' });
      expect(call(1)[0]).toBe('/super-admin/audit');
    });

    it('recent = limit 5', async () => {
      vi.mocked(apiClient).mockResolvedValueOnce(auditPage1);
      await getSuperAdminAuditRecent();
      expect(call()[0]).toBe('/super-admin/audit?limit=5');
    });

    it('export is an authenticated fetch that sends the filters and reason, and throws the API error', async () => {
      vi.spyOn(session, 'ensureSession').mockResolvedValue(undefined as never);
      vi.spyOn(session, 'getAccessToken').mockReturnValue('tok');
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(new Response('when,actor\r\n', { status: 200 }))
        .mockResolvedValueOnce(
          new Response(JSON.stringify(auditNoReason), { status: 422, statusText: 'Unprocessable' })
        );
      vi.stubGlobal('fetch', fetchMock);

      const ok = await exportSuperAdminAuditCsv({
        reason: 'Quarterly access review',
        action: 'billing.',
        date_from: '2026-10-01T00:00:00.000Z',
      });
      expect(ok.filename).toBe('audit-log.csv');
      const [url, init] = fetchMock.mock.calls[0];
      const u = new URL(url as string, 'http://x');
      expect(u.pathname.endsWith('/super-admin/audit/export')).toBe(true);
      expect(u.searchParams.get('reason')).toBe('Quarterly access review');
      expect(u.searchParams.get('action')).toBe('billing.');
      expect((init as RequestInit).headers instanceof Headers).toBe(true);
      expect(((init as RequestInit).headers as Headers).get('Authorization')).toBe('Bearer tok');

      await expect(exportSuperAdminAuditCsv({ reason: '' })).rejects.toBeInstanceOf(ApiError);
    });
  });

  it('staff list reads data[] as-is (id is the staff row, user_id the account)', async () => {
    vi.mocked(apiClient).mockResolvedValueOnce(staffListTwo);
    const staff = await getSuperAdminStaff();
    expect(staff).toHaveLength(2);
    expect(staff[0].id).not.toBe(staff[0].user_id);
    expect(staff[1].scopes).toEqual(['content']);
  });

  describe('feature flags', () => {
    it('copies the list-level total_workspaces onto each flag', async () => {
      vi.mocked(apiClient).mockResolvedValueOnce(flagsList);
      const flags = await getSuperAdminFlags();
      expect(flags).toHaveLength(2);
      expect(flags.every((f) => f.total_workspaces === flagsList.data.total_workspaces)).toBe(true);
      expect(flags[0].workspace_allowlist).toEqual(flagsList.data.flags[0].workspace_allowlist);
    });

    it('impact reads data and sends both query params', async () => {
      vi.mocked(apiClient).mockResolvedValueOnce(impactPreview);
      const impact = await getFlagImpact('e2e_voice_ed11f57f', true, 100);
      expect(impact.affected_after).toBe(impactPreview.data.affected_after);
      expect(call()[0]).toBe(
        '/super-admin/flags/e2e_voice_ed11f57f/impact?enabled=true&rollout_pct=100'
      );
    });

    it('update sends only what it is given (no key, no null)', async () => {
      vi.mocked(apiClient).mockResolvedValueOnce({});
      await updateSuperAdminFlag('e2e_voice_ed11f57f', {
        enabled: false,
        reason: 'Kill switch for the incident',
        totp_code: '123456',
      });
      expect(call()[0]).toBe('/super-admin/flags/e2e_voice_ed11f57f');
      expect(JSON.parse((call()[1] as RequestInit).body as string)).toEqual({
        enabled: false,
        reason: 'Kill switch for the incident',
        totp_code: '123456',
      });
      expect((call()[1] as RequestInit).method).toBe('PATCH');
    });
  });

  describe('billing overrides', () => {
    it('reads the overview as captured: plan is {key,name}, invoices carry paid_at and refund_pending_minor', async () => {
      vi.mocked(apiClient).mockResolvedValueOnce(billingOverview);
      const b = await getSuperAdminBilling('b39847c5-ced1-49de-b6d7-27e7e4ce3869');
      expect(call()[0]).toBe('/super-admin/billing/b39847c5-ced1-49de-b6d7-27e7e4ce3869');
      expect(b.subscription?.plan).toEqual({ key: 'growth', name: 'Growth' });
      expect(b.invoices[0].paid_at).toBeTruthy();
      expect(b.invoices[0].refund_pending_minor).toBe(0);
      expect(b.workspace.name).toBe('PayCo');
    });

    it('a refund posts the whole envelope and reports replayed=false, then true on a replay', async () => {
      vi.mocked(apiClient).mockResolvedValueOnce(refundPartial).mockResolvedValueOnce(refundReplay);
      const body = {
        request_id: '18eb148a-5c74-423c-84f7-6a559b32de04',
        invoice_id: '045a32b5-689f-4c5f-b0b6-13ee24ff1c44',
        amount_minor: 1000000,
        reason: 'Goodwill after a failed renewal',
        totp_code: '123456',
      };
      expect((await overrideRefund('b39847c5-ced1-49de-b6d7-27e7e4ce3869', body)).replayed).toBe(false);
      expect(call()[0]).toBe('/super-admin/billing/b39847c5-ced1-49de-b6d7-27e7e4ce3869/refund');
      expect(JSON.parse((call()[1] as RequestInit).body as string)).toEqual(body);
      expect((await overrideRefund('b39847c5-ced1-49de-b6d7-27e7e4ce3869', body)).replayed).toBe(true);
    });

    it('mark-done posts reason and code only (no request_id)', async () => {
      vi.mocked(apiClient).mockResolvedValueOnce(refundPartial);
      await overrideCompleteRefund('w1', 'o1', { reason: 'Refunded in Paystack', totp_code: '123456' });
      expect(call()[0]).toBe('/super-admin/billing/w1/refunds/o1/complete');
      expect(JSON.parse((call()[1] as RequestInit).body as string)).toEqual({
        reason: 'Refunded in Paystack',
        totp_code: '123456',
      });
    });

    it('credit uses the credits field', async () => {
      vi.mocked(apiClient).mockResolvedValueOnce(creditOk);
      const r = await overrideCredit('w1', {
        credits: 500,
        request_id: '5c995e53-5789-4e41-9308-d040e0140434',
        reason: 'Goodwill after a failed renewal',
        totp_code: '123456',
      });
      expect(r.replayed).toBe(false);
      expect(call()[0]).toBe('/super-admin/billing/w1/credit');
    });
  });
});
