'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, Lightbulb } from 'lucide-react';
import { areaLabel, unclearKeys, type IdeaClaritySummary } from '@/lib/api/idea-brief';
import { ClarityBar, clarityHeadline } from '@/components/idea-brief/clarity';

export const IDEA_BRIEF_HREF = '/business-builder/idea-brief';

/**
 * Dashboard card from `idea_clarity` (every role). `canOpen` is false for roles that cannot open
 * Business Builder: they see the status without a link. Renders nothing when the section is absent.
 */
export function IdeaClarityCard({ clarity, canOpen }: { clarity: IdeaClaritySummary | null | undefined; canOpen: boolean }) {
  if (!clarity) return null;
  const open = unclearKeys(clarity);
  const allClear = open.length === 0;
  const cta = clarity.has_brief ? 'Open your Idea Brief' : 'Start your idea brief';
  const detail = allClear
    ? 'Every area of your idea is clear.'
    : `Still to clarify: ${open.map(areaLabel).join(', ')}.`;

  return (
    <section
      aria-label="Idea clarity"
      className="bg-white rounded-modal border border-neutral-xe6efea shadow-card p-5 flex flex-col md:flex-row md:items-center gap-4"
    >
      <div className="flex items-start gap-3 flex-1 min-w-0">
        <div className="w-10 h-10 rounded-card bg-neutral-xe6efea text-brand-strong flex items-center justify-center shrink-0">
          <Lightbulb className="w-5 h-5" />
        </div>
        <div className="flex flex-col gap-2 min-w-0 flex-1">
          <p className="text-sm font-bold text-ink">{clarityHeadline(clarity)}</p>
          <ClarityBar clarity={clarity} className="max-w-xs" />
          <p className="text-xs text-ink-soft">{detail}</p>
        </div>
      </div>
      {canOpen && (
        <Link
          href={IDEA_BRIEF_HREF}
          className="min-h-11 md:min-h-0 self-start md:self-auto shrink-0 inline-flex items-center gap-1.5 rounded-input bg-brand-strong px-4 py-2 text-sm font-semibold text-white hover:bg-brand-rail-ink"
        >
          {cta} <ArrowRight className="w-4 h-4" />
        </Link>
      )}
    </section>
  );
}
