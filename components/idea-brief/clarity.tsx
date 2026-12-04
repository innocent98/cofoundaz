import React from 'react';
import { IDEA_AREAS, levelFromClarity, type ClarityLevel, type IdeaClarity } from '@/lib/api/idea-brief';

export const LEVEL_STYLE: Record<ClarityLevel, { label: string; badge: string; bar: string }> = {
  missing: { label: 'Missing', badge: 'bg-neutral-xe6efea text-ink-soft border-line-soft', bar: 'bg-line-soft' },
  rough: { label: 'Rough', badge: 'bg-warning-50 text-warning-800 border-warning-500/40', bar: 'bg-warning-500' },
  clear: { label: 'Clear', badge: 'bg-success-50 text-success-800 border-success-500/40', bar: 'bg-success-500' },
};

export function ClarityBadge({ level }: { level: ClarityLevel }) {
  const s = LEVEL_STYLE[level] ?? LEVEL_STYLE.missing;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${s.badge}`}>
      {s.label}
    </span>
  );
}

/** Six segments, one per area in the fixed order, coloured by level. */
export function ClarityBar({ clarity, className = '' }: { clarity: IdeaClarity; className?: string }) {
  return (
    <div className={`flex gap-1 ${className}`} aria-hidden="true">
      {IDEA_AREAS.map((a) => (
        <span key={a.key} title={a.label} className={`h-1.5 flex-1 rounded-full ${LEVEL_STYLE[levelFromClarity(clarity, a.key)].bar}`} />
      ))}
    </div>
  );
}

export function clarityHeadline(c: IdeaClarity): string {
  return `Idea clarity: ${c.clear_count} of ${c.total} clear`;
}
