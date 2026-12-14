import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { useReportedAiMessages } from './useReportedAiMessages';
import * as clientModule from '@/lib/api/client';
import mineJson from '@/test/fixtures/admin/admin_reports/mine.json';

const AI_IDS = mineJson.data.reports.filter((r) => r.item_type === 'ai_message').map((r) => r.item_id);
const COMMENT_IDS = mineJson.data.reports.filter((r) => r.item_type === 'comment').map((r) => r.item_id);

describe('useReportedAiMessages', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('puts ai_message item_ids from /reports/mine in reportedIds and leaves comments out', async () => {
    vi.spyOn(clientModule, 'apiClient').mockResolvedValue(mineJson as never);
    const { result } = renderHook(() => useReportedAiMessages());

    await waitFor(() => expect(result.current.reportedIds.size).toBe(2));
    for (const id of AI_IDS) expect(result.current.reportedIds.has(id)).toBe(true);
    for (const id of COMMENT_IDS) expect(result.current.reportedIds.has(id)).toBe(false);
  });

  it('markReported adds an id', async () => {
    vi.spyOn(clientModule, 'apiClient').mockResolvedValue(mineJson as never);
    const { result } = renderHook(() => useReportedAiMessages());
    await waitFor(() => expect(result.current.reportedIds.size).toBe(2));

    act(() => result.current.markReported('new-ai-msg-placeholder'));

    expect(result.current.reportedIds.has('new-ai-msg-placeholder')).toBe(true);
    expect(result.current.reportedIds.size).toBe(3);
  });

  it('leaves an empty set when myReports fails', async () => {
    const spy = vi.spyOn(clientModule, 'apiClient').mockRejectedValue(new Error('network down'));
    const { result } = renderHook(() => useReportedAiMessages());

    await waitFor(() => expect(spy).toHaveBeenCalled());
    await act(async () => {});
    expect(result.current.reportedIds.size).toBe(0);

    act(() => result.current.markReported('x'));
    expect(result.current.reportedIds.has('x')).toBe(true);
  });
});
