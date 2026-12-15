// Tiny shared store for "maintenance is on". The status poller and the API client (on a 503
// MAINTENANCE_MODE) both write to it; the banner reads it. It never touches the session.

export interface MaintenanceSnapshot {
  enabled: boolean;
  message: string | null;
}

const OFF: MaintenanceSnapshot = { enabled: false, message: null };
let snapshot: MaintenanceSnapshot = OFF;
const listeners = new Set<() => void>();

export function getMaintenance(): MaintenanceSnapshot {
  return snapshot;
}

export function setMaintenance(next: MaintenanceSnapshot): void {
  if (next.enabled === snapshot.enabled && next.message === snapshot.message) return;
  snapshot = next.enabled ? { enabled: true, message: next.message } : OFF;
  listeners.forEach((l) => l());
}

export function subscribeMaintenance(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** A 503 `MAINTENANCE_MODE` came back from a write: show the banner now with the API's message. */
export function reportMaintenanceBlocked(message: string | null): void {
  setMaintenance({ enabled: true, message });
}

// Respect Retry-After: the banner's poller waits at least this long before its next check.
let notBefore = 0;
export function noteRetryAfter(seconds: number): void {
  if (Number.isFinite(seconds) && seconds > 0) notBefore = Date.now() + seconds * 1000;
}
export function msUntilNextCheck(): number {
  return Math.max(0, notBefore - Date.now());
}
export function resetMaintenanceForTests(): void {
  snapshot = OFF;
  notBefore = 0;
  listeners.clear();
}
