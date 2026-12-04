'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Lightbulb } from 'lucide-react';
import { useWorkspace } from '@/components/workspace-context';
import { areaLabel, ideaBannerNeeded, unclearKeys, type IdeaClaritySummary } from '@/lib/api/idea-brief';
import { dismissIdeaBanner, ideaBannerKey, isIdeaBannerDismissed } from '@/lib/idea-banner';
import { IDEA_BRIEF_HREF } from '@/components/dashboard/idea-clarity-card';

export function ideaBannerCopy(c: IdeaClaritySummary): string {
  const open = unclearKeys(c).map(areaLabel);
  const head = `Your idea brief has ${c.clear_count} of ${c.total} areas clear.`;
  const rest = open.length ? ` Still to clarify: ${open.join(', ')}.` : '';
  return `${head}${rest} Validation works best when you know who you are testing with and what you are testing.`;
}

/**
 * Lead default L6: shown while fewer than 4 areas are clear or the riskiest assumption is not clear.
 * Never blocks Validation; "Continue to Validation" hides it for this user for 7 days.
 */
export function IdeaClarityBanner({ clarity }: { clarity: IdeaClaritySummary | null }) {
  const { me, workspaceId } = useWorkspace();
  const key = ideaBannerKey(me?.user?.id, workspaceId);
  const [hiddenKey, setHiddenKey] = useState<string | null>(null);

  if (!ideaBannerNeeded(clarity) || !clarity) return null;
  if (hiddenKey === key || isIdeaBannerDismissed(key)) return null;

  const onContinue = () => {
    dismissIdeaBanner(key);
    setHiddenKey(key);
  };

  return (
    <div
      role="region"
      aria-label="Idea clarity"
      className="flex flex-col gap-3 rounded-card border border-accent-xeadbca bg-neutral-xf9f7f2 px-5 py-4 md:flex-row md:items-center md:justify-between"
    >
      <div className="flex items-start gap-3">
        <Lightbulb className="w-5 h-5 text-accent-700 shrink-0 mt-0.5" aria-hidden="true" />
        <p className="text-sm font-medium text-warning leading-relaxed">{ideaBannerCopy(clarity)}</p>
      </div>
      <div className="flex gap-2 shrink-0 flex-wrap">
        <Link
          href={IDEA_BRIEF_HREF}
          className="min-h-11 md:min-h-0 inline-flex items-center rounded-input bg-accent-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-accent-700"
        >
          Clarify your idea
        </Link>
        <button
          type="button"
          onClick={onContinue}
          className="min-h-11 md:min-h-0 rounded-input border border-accent-xeadbca bg-white px-4 py-2 text-sm font-semibold text-ink-body hover:bg-surface-ghost"
        >
          Continue to Validation
        </button>
      </div>
    </div>
  );
}
