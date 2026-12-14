import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  getAdminReportsCounts,
  getAdminReports,
  getAdminReport,
  dismissAdminReport,
  escalateAdminReport,
  removeAdminReportContent,
  restoreAdminReportContent,
} from './admin-reports';
import * as clientModule from './client';
import { ApiError } from './client';
import countsJson from '@/test/fixtures/admin/admin_reports/counts.json';
import listOpenJson from '@/test/fixtures/admin/admin_reports/list_open_search_workspace.json';
import listClosedJson from '@/test/fixtures/admin/admin_reports/list_closed_tab.json';
import detailCommentJson from '@/test/fixtures/admin/admin_reports/detail_comment.json';
import detailAiJson from '@/test/fixtures/admin/admin_reports/detail_ai_message.json';
import dismissJson from '@/test/fixtures/admin/admin_reports/dismiss.json';
import escalateJson from '@/test/fixtures/admin/admin_reports/escalate.json';
import removeJson from '@/test/fixtures/admin/admin_reports/remove_ai_message.json';
import restoreJson from '@/test/fixtures/admin/admin_reports/restore.json';
import dismissClosed409Json from '@/test/fixtures/admin/admin_reports/dismiss_closed_409.json';

describe('admin-reports API (shapes from captured live responses)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('getAdminReportsCounts', () => {
    it('fetches /admin/reports/counts and unwraps data', async () => {
      const getSpy = vi.spyOn(clientModule, 'apiClient').mockResolvedValueOnce(countsJson as never);

      const res = await getAdminReportsCounts();
      expect(getSpy).toHaveBeenCalledWith('/admin/reports/counts');
      expect(res).toEqual(countsJson.data);
      expect(res).toEqual({ open: 3, escalated: 0, closed: 6 });
    });
  });

  describe('getAdminReports', () => {
    it('builds query params and returns reports from data plus next_cursor from meta', async () => {
      const getSpy = vi.spyOn(clientModule, 'apiClient').mockResolvedValueOnce(listOpenJson as never);

      const res = await getAdminReports({
        tab: 'open',
        type: 'ai_message',
        reason: 'harmful',
        query: ' Report Co ',
        cursor: 'cur-1',
      });

      expect(getSpy).toHaveBeenCalledWith(
        '/admin/reports?tab=open&type=ai_message&reason=harmful&query=Report+Co&cursor=cur-1'
      );
      expect(res.reports).toEqual(listOpenJson.data.reports);
      expect(res.reports).toHaveLength(3);
      expect(res.next_cursor).toBeNull();
    });

    it('omits "all" filters and blank queries', async () => {
      const getSpy = vi.spyOn(clientModule, 'apiClient').mockResolvedValueOnce(listClosedJson as never);

      const res = await getAdminReports({ tab: 'closed', type: 'all', reason: 'all', query: '   ' });

      expect(getSpy).toHaveBeenCalledWith('/admin/reports?tab=closed');
      expect(res.reports).toHaveLength(listClosedJson.data.reports.length);
      expect(res.reports.map((r) => r.status)).toContain('removed');
    });

    it('passes through a non-null next_cursor from meta', async () => {
      // Derived from a captured list body with only meta.next_cursor changed (captures have no next page).
      vi.spyOn(clientModule, 'apiClient').mockResolvedValueOnce({
        ...listOpenJson,
        meta: { ...listOpenJson.meta, next_cursor: 'cur-2' },
      } as never);

      const res = await getAdminReports({ tab: 'open' });
      expect(res.next_cursor).toBe('cur-2');
    });
  });

  describe('getAdminReport', () => {
    it('fetches comment detail by ID and unwraps data (author has id+name only)', async () => {
      const id = detailCommentJson.data.id;
      const getSpy = vi.spyOn(clientModule, 'apiClient').mockResolvedValueOnce(detailCommentJson as never);

      const res = await getAdminReport(id);
      expect(getSpy).toHaveBeenCalledWith(`/admin/reports/${id}`);
      expect(res).toEqual(detailCommentJson.data);
      expect(res.author).toEqual({ id: '2fd846b8-b47f-4ac9-a866-76e2fa39d8fa', name: 'A team member' });
    });

    it('returns author null for an AI message detail', async () => {
      vi.spyOn(clientModule, 'apiClient').mockResolvedValueOnce(detailAiJson as never);
      const res = await getAdminReport(detailAiJson.data.id);
      expect(res.author).toBeNull();
      expect(res.item_type).toBe('ai_message');
    });
  });

  describe('dismissAdminReport', () => {
    it('posts to /admin/reports/{id}/dismiss with reason', async () => {
      const id = dismissJson.data.id;
      const postSpy = vi.spyOn(clientModule, 'apiClient').mockResolvedValue(dismissJson as never);

      const res = await dismissAdminReport(id, { reason: dismissJson.data.decision_reason });
      expect(postSpy).toHaveBeenCalledWith(`/admin/reports/${id}/dismiss`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Figures match the workspace data; not an error' }),
      });
      expect(res).toBeUndefined();
    });

    it('propagates 409 REPORT_CLOSED ApiError when report is already decided', async () => {
      vi.spyOn(clientModule, 'apiClient').mockRejectedValueOnce(
        new ApiError(409, 'Conflict', dismissClosed409Json)
      );

      await expect(
        dismissAdminReport('rep-1', { reason: 'Already closed duplicate decision.' })
      ).rejects.toMatchObject({
        status: 409,
        data: { error: { code: 'REPORT_CLOSED', message: 'This report is already closed.' } },
      });
    });
  });

  describe('escalateAdminReport', () => {
    it('posts to /admin/reports/{id}/escalate with reason', async () => {
      const id = escalateJson.data.id;
      const postSpy = vi.spyOn(clientModule, 'apiClient').mockResolvedValue(escalateJson as never);

      await escalateAdminReport(id, { reason: escalateJson.data.escalation_reason });
      expect(postSpy).toHaveBeenCalledWith(`/admin/reports/${id}/escalate`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Targeted abuse of a named person; needs a Super Admin call' }),
      });
    });
  });

  describe('removeAdminReportContent', () => {
    it('posts to /admin/reports/{id}/remove with reason and totp_code', async () => {
      const id = removeJson.data.id;
      const postSpy = vi.spyOn(clientModule, 'apiClient').mockResolvedValue(removeJson as never);

      await removeAdminReportContent(id, {
        reason: removeJson.data.decision_reason,
        totp_code: '123456',
      });
      expect(postSpy).toHaveBeenCalledWith(`/admin/reports/${id}/remove`, {
        method: 'POST',
        body: JSON.stringify({
          reason: 'Harmful financial advice to a founder',
          totp_code: '123456',
        }),
      });
    });
  });

  describe('restoreAdminReportContent', () => {
    it('posts to /admin/reports/{id}/restore with reason and totp_code', async () => {
      const id = restoreJson.data.id;
      const postSpy = vi.spyOn(clientModule, 'apiClient').mockResolvedValue(restoreJson as never);

      await restoreAdminReportContent(id, {
        reason: restoreJson.data.decision_reason,
        totp_code: '654321',
      });
      expect(postSpy).toHaveBeenCalledWith(`/admin/reports/${id}/restore`, {
        method: 'POST',
        body: JSON.stringify({
          reason: 'Second look: context was a quoted example',
          totp_code: '654321',
        }),
      });
    });
  });
});
