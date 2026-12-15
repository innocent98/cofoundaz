'use client';

import React, { useEffect, useSyncExternalStore } from 'react';
import { AlertTriangle } from 'lucide-react';
import { getPlatformStatus } from '@/lib/api/admin-danger';
import { getMaintenance, lastBlockedTime, msUntilNextCheck, retryAfterActive, setMaintenance, subscribeMaintenance } from '@/lib/maintenance';

const POLL_MS = 60_000;
const OFF = { enabled: false, message: null } as const;

/**
 * The app-wide maintenance banner. It polls the public `GET /platform/status` on load and every 60 s while the
 * tab is visible, and also shows at once when any write comes back 503 MAINTENANCE_MODE (see lib/api/client.ts).
 * It has no dismiss control on purpose: a blocked save must always be explained.
 */
export function MaintenanceBanner(): React.JSX.Element | null {
  const state = useSyncExternalStore(subscribeMaintenance, getMaintenance, () => OFF);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let ctrl: AbortController | null = null;
    let stopped = false;

    const check = async () => {
      ctrl?.abort();
      const mine = new AbortController();
      ctrl = mine;
      const startedAt = Date.now();
      const m = await getPlatformStatus(mine.signal);
      if (stopped || mine.signal.aborted) return;
      // A failed status check says nothing: keep whatever is showing.
      if (!m) return;
      // A save was refused while this check was in flight: the check may predate maintenance, so it cannot switch the banner off.
      if (!m.enabled && lastBlockedTime() >= startedAt) return;
      setMaintenance({ enabled: m.enabled, message: m.message });
    };
    const schedule = () => {
      if (stopped) return;
      timer = setTimeout(
        async () => {
          if (document.visibilityState === 'visible') await check();
          schedule();
        },
        Math.max(POLL_MS, msUntilNextCheck())
      );
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible' && !retryAfterActive()) void check();
    };

    void check();
    schedule();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      ctrl?.abort();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  if (!state.enabled) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="maintenance-banner"
      className="w-full bg-warning-100 text-warning-800 border-b border-warning-500 px-4 py-2.5 text-sm font-medium flex items-start gap-2 font-body"
    >
      <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" aria-hidden="true" />
      <span className="min-w-0 break-words">
        {state.message || 'Cofoundaz is being upgraded. Your work is safe.'}
      </span>
    </div>
  );
}
