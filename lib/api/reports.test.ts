import { describe, expect, it, vi, beforeEach } from 'vitest';
import { reportItem, myReports, REPORT_REASONS } from './reports';
import * as clientModule from './client';
import { ApiError } from './client';
import mineJson from '@/test/fixtures/admin/admin_reports/mine.json';
import reportCommentOk from '@/test/fixtures/admin/admin_reports/report_comment_ok.json';
import reportAiOk from '@/test/fixtures/admin/admin_reports/report_ai_message_a_ok.json';
import duplicate409 from '@/test/fixtures/admin/admin_reports/report_duplicate_409.json';
import ownComment422 from '@/test/fixtures/admin/admin_reports/report_own_comment_422.json';
import otherNeedsNote from '@/test/fixtures/admin/admin_reports/report_other_needs_note.json';
import otherWorkspace404 from '@/test/fixtures/admin/admin_reports/report_other_workspace_404.json';

describe('reports API (shapes from captured live responses)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('reportItem', () => {
    it('sends POST /reports with item_type, item_id, reason, and trimmed note', async () => {
      const postSpy = vi.spyOn(clientModule, 'apiClient').mockResolvedValue(reportAiOk as never);
      const { item_type, item_id, reason } = reportAiOk.data;

      const res = await reportItem({
        item_type: item_type as 'ai_message',
        item_id,
        reason,
        note: '  Wrong figures  ',
      });

      expect(postSpy).toHaveBeenCalledTimes(1);
      expect(postSpy).toHaveBeenCalledWith('/reports', {
        method: 'POST',
        body: JSON.stringify({ item_type, item_id, reason, note: 'Wrong figures' }),
      });
      expect(res).toBeUndefined();
    });

    it('omits empty note when submitting report', async () => {
      const postSpy = vi.spyOn(clientModule, 'apiClient').mockResolvedValue(reportCommentOk as never);
      const { item_type, item_id, reason } = reportCommentOk.data;

      await reportItem({ item_type: item_type as 'comment', item_id, reason, note: '   ' });

      expect(postSpy).toHaveBeenCalledWith('/reports', {
        method: 'POST',
        body: JSON.stringify({ item_type, item_id, reason }),
      });
    });

    it.each([
      ['409 ALREADY_REPORTED', 409, 'Conflict', duplicate409, "You've already reported this. We'll take a look."],
      ['422 OWN_COMMENT', 422, 'Unprocessable Entity', ownComment422, "You can't report your own comment."],
      ['422 VALIDATION_ERROR (other needs note)', 422, 'Unprocessable Entity', otherNeedsNote, 'Please check the highlighted fields.'],
      ['404 NOT_FOUND', 404, 'Not Found', otherWorkspace404, 'Not found.'],
    ])('propagates %s as an ApiError carrying the captured body', async (_n, status, text, body, message) => {
      vi.spyOn(clientModule, 'apiClient').mockRejectedValueOnce(new ApiError(status, text, body));

      const err = await reportItem({
        item_type: 'comment',
        item_id: 'cmt-1',
        reason: 'other',
      }).catch((e: unknown) => e);

      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).status).toBe(status);
      expect(clientModule.formatApiErrorMessage(err)).toBe(message);
      expect((err as ApiError).data).toEqual(body);
    });
  });

  describe('myReports', () => {
    it('GETs /reports/mine and unwraps data.reports from the captured body', async () => {
      const getSpy = vi.spyOn(clientModule, 'apiClient').mockResolvedValueOnce(mineJson as never);

      const res = await myReports();
      expect(getSpy).toHaveBeenCalledWith('/reports/mine');
      expect(res).toHaveLength(3);
      expect(res).toEqual(mineJson.data.reports);
      expect(res.filter((r) => r.item_type === 'ai_message')).toHaveLength(2);
    });

    it('still accepts a bare array or a data array', async () => {
      const getSpy = vi.spyOn(clientModule, 'apiClient');
      getSpy.mockResolvedValueOnce(mineJson.data.reports as never);
      expect(await myReports()).toHaveLength(3);
      getSpy.mockResolvedValueOnce({ data: mineJson.data.reports } as never);
      expect(await myReports()).toHaveLength(3);
    });

    it('returns empty array when response has no items', async () => {
      vi.spyOn(clientModule, 'apiClient').mockResolvedValueOnce({} as never);
      const res = await myReports();
      expect(res).toEqual([]);
    });
  });

  describe('REPORT_REASONS mapping', () => {
    it('maps all 6 standard reasons', () => {
      expect(REPORT_REASONS.spam).toBe('Spam');
      expect(REPORT_REASONS.abusive).toBe('Abusive or harassing');
      expect(REPORT_REASONS.harmful).toBe('Harmful or unsafe');
      expect(REPORT_REASONS.inaccurate).toBe('Wrong or misleading');
      expect(REPORT_REASONS.privacy).toBe('Shares private information');
      expect(REPORT_REASONS.other).toBe('Something else');
    });
  });
});
