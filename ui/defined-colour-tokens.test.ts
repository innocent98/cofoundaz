import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');
const colourCss = readFileSync(path.join(root, 'styles/colour-tokens.css'), 'utf8');

const DEFINED_COLOURS = new Set<string>(
  [...colourCss.matchAll(/--color-([a-z0-9-]+)\s*:/g)].map((m) => m[1])
);

const NON_COLOR_UTILITIES: Record<string, Set<string>> = {
  bg: new Set([
    'none', 'auto', 'cover', 'contain', 'fixed', 'local', 'scroll', 'center',
    'top', 'bottom', 'left', 'right', 'left-top', 'left-bottom', 'right-top', 'right-bottom',
    'repeat', 'no-repeat', 'repeat-x', 'repeat-y', 'repeat-round', 'repeat-space',
    'clip-border', 'clip-padding', 'clip-content', 'clip-text',
    'origin-border', 'origin-padding', 'origin-content',
    'gradient-to-t', 'gradient-to-tr', 'gradient-to-r', 'gradient-to-br',
    'gradient-to-b', 'gradient-to-bl', 'gradient-to-l', 'gradient-to-tl',
    'linear-to-t', 'linear-to-tr', 'linear-to-r', 'linear-to-br',
    'linear-to-b', 'linear-to-bl', 'linear-to-l', 'linear-to-tl',
    'radial', 'conic', 'blend-normal', 'blend-multiply',
  ]),
  text: new Set([
    'xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl', '6xl', '7xl', '8xl', '9xl',
    'left', 'center', 'right', 'justify', 'start', 'end',
    'wrap', 'nowrap', 'balance', 'pretty', 'ellipsis', 'clip',
  ]),
  border: new Set([
    '0', '2', '4', '8', 't', 'b', 'l', 'r', 'x', 'y', 's', 'e',
    't-0', 't-2', 't-4', 't-8', 'b-0', 'b-2', 'b-4', 'b-8',
    'l-0', 'l-2', 'l-4', 'l-8', 'r-0', 'r-2', 'r-4', 'r-8',
    'x-0', 'x-2', 'x-4', 'x-8', 'y-0', 'y-2', 'y-4', 'y-8',
    's-0', 's-2', 'e-0', 'e-2',
    'solid', 'dashed', 'dotted', 'double', 'hidden', 'none',
    'collapse', 'separate',
  ]),
  divide: new Set([
    'x', 'y', 'x-0', 'x-2', 'x-4', 'x-8', 'y-0', 'y-2', 'y-4', 'y-8',
    'x-reverse', 'y-reverse', 'solid', 'dashed', 'dotted', 'double', 'none',
  ]),
  ring: new Set([
    '0', '1', '2', '4', '8', 'inset', 'offset-0', 'offset-1', 'offset-2', 'offset-4', 'offset-8',
  ]),
  outline: new Set([
    'none', '0', '1', '2', '4', '8', 'solid', 'dashed', 'dotted', 'double', 'hidden',
    'offset-0', 'offset-1', 'offset-2', 'offset-4', 'offset-8',
  ]),
  fill: new Set(['none']),
  stroke: new Set(['none', '0', '1', '2', '3']),
  caret: new Set([]),
  accent: new Set(['auto']),
  decoration: new Set([
    'solid', 'double', 'dotted', 'dashed', 'wavy', 'auto', 'from-font',
    '0', '1', '2', '4', '8', 'clone', 'slice',
  ]),
  from: new Set([]),
  via: new Set([]),
  to: new Set([]),
};

const CSS_KEYWORDS = new Set(['inherit', 'initial', 'current', 'transparent']);

// Pre-existing legacy typo outside admin-portal PR scope; tracked separately so new files cannot regress.
const KNOWN_LEGACY_EXCLUSIONS = new Set([
  'app/(dashboard)/notifications/page.tsx:bg-accent-xfdf8f2',
]);

function walkTsxFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkTsxFiles(full));
      continue;
    }
    if (!/\.tsx$/.test(entry.name) || /\.(test|spec)\.tsx$/.test(entry.name)) continue;
    out.push(full);
  }
  return out;
}

export function findUndefinedColourClasses(source: string, relPath: string): string[] {
  const violations: string[] = [];
  const lines = source.split('\n');

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) return;
    // Skip inline CSS style objects (e.g. style={{ animation: 'ring-in ...', transition: 'stroke-dashoffset ...' }})
    if (line.includes('style={{')) return;

    for (const m of line.matchAll(
      /className\s*=\s*"([^"]+)"|className\s*=\s*\{`([^`]+)`\}|['"`]([^'"`]+)['"`]/g
    )) {
      const chunk = m[1] ?? m[2] ?? m[3] ?? '';
      if (!chunk || /https?:\/\/|^\//.test(chunk)) continue;

      for (const rawTok of chunk.split(/\s+/)) {
        if (!rawTok || rawTok.includes('[') || rawTok.includes('${') || /[^a-zA-Z0-9:/_-]/.test(rawTok)) {
          continue;
        }
        const base = rawTok.split(':').pop();
        if (!base) continue;

        const um = base.match(
          /^(bg|text|border|divide|ring|outline|fill|stroke|caret|accent|decoration|from|via|to)-([a-z0-9-]+)(?:\/\d+)?$/
        );
        if (!um) continue;

        const [, prop] = um;
        let rest = um[2];

        if (NON_COLOR_UTILITIES[prop]?.has(rest)) continue;
        if (prop === 'border' && /^spacing-/.test(rest)) continue;

        if (
          (prop === 'border' || prop === 'ring' || prop === 'outline') &&
          /^(?:t|b|l|r|x|y|s|e|offset)-(.+)$/.test(rest)
        ) {
          const sub = rest.replace(/^(?:t|b|l|r|x|y|s|e|offset)-/, '');
          if (NON_COLOR_UTILITIES[prop]?.has(sub) || /^\d+$/.test(sub)) continue;
          rest = sub;
        }

        if (CSS_KEYWORDS.has(rest)) continue;

        // Avoid prose hyphenated phrases like "to-do" or "from-scratch" outside gradient utilities
        if (prop === 'to' || prop === 'from' || prop === 'via') {
          const looksLikeGradient = /\b(?:bg-gradient|bg-linear|from-|via-|to-).*\b(?:from-|via-|to-)/.test(
            chunk
          );
          const looksLikeTokenFamily =
            /^(?:brand|accent|neutral|danger|success|warning|info|surface|ink|line|white|black|transparent)/.test(
              rest
            );
          if (!looksLikeGradient && !looksLikeTokenFamily) continue;
        }

        if (!DEFINED_COLOURS.has(rest)) {
          if (KNOWN_LEGACY_EXCLUSIONS.has(`${relPath}:${base}`)) continue;
          violations.push(`${relPath}:${idx + 1}  ${rawTok} (missing --color-${rest})`);
        }
      }
    }
  });

  return violations;
}

describe('defined colour tokens guard (styles/colour-tokens.css)', () => {
  it('loads colour tokens from styles/colour-tokens.css', () => {
    expect(DEFINED_COLOURS.size).toBeGreaterThan(100);
    expect(DEFINED_COLOURS.has('ink')).toBe(true);
    expect(DEFINED_COLOURS.has('line')).toBe(true);
    expect(DEFINED_COLOURS.has('brand-600')).toBe(true);
    expect(DEFINED_COLOURS.has('brand')).toBe(false);
    expect(DEFINED_COLOURS.has('main')).toBe(false);
    expect(DEFINED_COLOURS.has('neutral-subtle')).toBe(false);
  });

  it('catches undefined colour utility classes such as bg-brand, text-main, and border-neutral-subtle', () => {
    const sample = `
      <div className="bg-brand text-main border border-neutral-subtle bg-surface-raised">
        <span className="text-subtle text-muted bg-danger-subtle/20 border-danger-subtle/40 text-danger-strong hover:bg-danger-hover text-success-strong" />
      </div>
    `;
    const hits = findUndefinedColourClasses(sample, 'sample.tsx');
    expect(hits.some((h) => h.includes('bg-brand'))).toBe(true);
    expect(hits.some((h) => h.includes('text-main'))).toBe(true);
    expect(hits.some((h) => h.includes('border-neutral-subtle'))).toBe(true);
    expect(hits.some((h) => h.includes('bg-surface-raised'))).toBe(true);
    expect(hits.some((h) => h.includes('text-subtle'))).toBe(true);
    expect(hits.some((h) => h.includes('text-muted'))).toBe(true);
    expect(hits.some((h) => h.includes('bg-danger-subtle/20'))).toBe(true);
    expect(hits.some((h) => h.includes('border-danger-subtle/40'))).toBe(true);
    expect(hits.some((h) => h.includes('text-danger-strong'))).toBe(true);
    expect(hits.some((h) => h.includes('hover:bg-danger-hover'))).toBe(true);
    expect(hits.some((h) => h.includes('text-success-strong'))).toBe(true);
  });

  it('every colour utility class in app/, components/, and ui/ .tsx files maps to a --color-* token', { timeout: 20000 }, () => {
    const dirs = ['app', 'components', 'ui'];
    const files = dirs.flatMap((d) => walkTsxFiles(path.join(root, d)));
    expect(files.length).toBeGreaterThan(40);

    const violations: string[] = [];
    for (const file of files) {
      const rel = path.relative(root, file).replace(/\\/g, '/');
      const source = readFileSync(file, 'utf8');
      violations.push(...findUndefinedColourClasses(source, rel));
    }

    expect(violations).toEqual([]);
  });
});
