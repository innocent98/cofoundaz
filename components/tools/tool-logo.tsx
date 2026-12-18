'use client';

import React, { useState } from 'react';
import { toolInitials } from '@/lib/api/tools';

/** A tool's logo, or its initials when it has none or the image fails to load. */
export function ToolLogo({ name, logoUrl, size = 'md' }: { name: string; logoUrl: string | null; size?: 'sm' | 'md' }) {
  const [broken, setBroken] = useState(false);
  const box = size === 'sm' ? 'w-8 h-8 text-xs' : 'w-12 h-12 text-sm';
  if (logoUrl && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logoUrl}
        alt=""
        onError={() => setBroken(true)}
        className={`${box} shrink-0 rounded-input object-contain bg-surface border border-line`}
      />
    );
  }
  return (
    <div
      aria-hidden="true"
      className={`${box} shrink-0 rounded-input bg-brand-50 text-brand-700 font-bold flex items-center justify-center`}
    >
      {toolInitials(name)}
    </div>
  );
}
