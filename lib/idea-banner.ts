/**
 * Validation Hub idea-clarity banner (lead default L6): dismissed per user (and per workspace)
 * for 7 days, client-side only.
 */
export const IDEA_BANNER_SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function ideaBannerKey(userId: string | null | undefined, workspaceId: string | null | undefined): string {
  return `cf_idea_banner_dismissed:${userId ?? 'anon'}:${workspaceId ?? 'none'}`;
}

function store(s?: Store): Store | null {
  if (s) return s;
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function isIdeaBannerDismissed(key: string, now: number = Date.now(), s?: Store): boolean {
  try {
    const raw = store(s)?.getItem(key);
    if (!raw) return false;
    const at = Number(raw);
    return Number.isFinite(at) && now - at >= 0 && now - at < IDEA_BANNER_SNOOZE_MS;
  } catch {
    return false;
  }
}

export function dismissIdeaBanner(key: string, now: number = Date.now(), s?: Store): void {
  try {
    store(s)?.setItem(key, String(now));
  } catch {
    // Storage blocked: the banner just shows again next visit.
  }
}
