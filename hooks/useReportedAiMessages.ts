'use client';

import { useCallback, useEffect, useState } from 'react';
import { myReports } from '@/lib/api/reports';

/**
 * Ids of AI replies this user has reported and staff have not yet decided
 * (GET /reports/mine), so "Reported" survives a reload. `markReported` updates
 * the set right after a successful report.
 */
export function useReportedAiMessages(): {
  reportedIds: Set<string>;
  markReported: (id: string) => void;
} {
  const [reportedIds, setReportedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    myReports()
      .then((list) => {
        if (cancelled) return;
        setReportedIds(new Set(list.filter((r) => r.item_type === 'ai_message').map((r) => r.item_id)));
      })
      .catch(() => {
        // Non-critical: the Report action still works, it just won't show prior reports.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const markReported = useCallback((id: string) => {
    setReportedIds((prev) => new Set(prev).add(id));
  }, []);

  return { reportedIds, markReported };
}
