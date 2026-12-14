'use client';

import React, { Suspense } from 'react';
import { IdeaCoachView } from '@/components/idea-brief/idea-coach-view';

export default function IdeaCoachPage() {
  // IdeaCoachView reads ?focus and ?from with useSearchParams, which needs a Suspense boundary.
  return (
    <Suspense fallback={null}>
      <IdeaCoachView />
    </Suspense>
  );
}
