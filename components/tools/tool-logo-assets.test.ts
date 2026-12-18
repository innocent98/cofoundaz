import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The API's migration 0122 points these seeded tools at /tools/logos/<slug>.png, so each file must
// exist here, be a real PNG, and stay within the 1 MB the Admin logo upload allows.
const SLUGS = ['luran-ai', 'beyric-note-taker', 'github', 'flutterwave'];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

describe('seeded tool logos in public/tools/logos', () => {
  it.each(SLUGS)('%s.png is a PNG under 1 MB', (slug) => {
    const bytes = readFileSync(join(process.cwd(), 'public', 'tools', 'logos', `${slug}.png`));
    expect([...bytes.subarray(0, 8)]).toEqual(PNG);
    expect(bytes.length).toBeLessThanOrEqual(1024 * 1024);
  });
});
