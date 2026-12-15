import { describe, expect, it } from 'vitest';
import * as copy from './ai-copy';

describe('AI copy', () => {
  it('has no em or en dashes in any exported string', () => {
    const all = JSON.stringify(Object.values(copy));
    expect(all).not.toMatch(/[—–]/);
  });
  it('uses a colon in the composer placeholder', () => {
    expect(copy.COMPOSER_PLACEHOLDER).toBe('Ask anything: strategy, money, legal, marketing…');
  });
});
