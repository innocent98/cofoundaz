import { describe, expect, it } from 'vitest';
import { IDEA_BANNER_SNOOZE_MS, dismissIdeaBanner, ideaBannerKey, isIdeaBannerDismissed } from './idea-banner';

function memStore() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

describe('Validation idea banner snooze (L6)', () => {
  it('is per user and per workspace', () => {
    expect(ideaBannerKey('u1', 'w1')).not.toBe(ideaBannerKey('u2', 'w1'));
    expect(ideaBannerKey('u1', 'w1')).not.toBe(ideaBannerKey('u1', 'w2'));
  });

  it('hides for 7 days, then shows again', () => {
    const s = memStore();
    const key = ideaBannerKey('u1', 'w1');
    const t0 = 1_000_000;
    expect(isIdeaBannerDismissed(key, t0, s)).toBe(false);
    dismissIdeaBanner(key, t0, s);
    expect(isIdeaBannerDismissed(key, t0 + IDEA_BANNER_SNOOZE_MS - 1, s)).toBe(true);
    expect(isIdeaBannerDismissed(key, t0 + IDEA_BANNER_SNOOZE_MS, s)).toBe(false);
  });

  it('ignores junk values', () => {
    const s = memStore();
    s.setItem('k', 'nope');
    expect(isIdeaBannerDismissed('k', Date.now(), s)).toBe(false);
  });
});
