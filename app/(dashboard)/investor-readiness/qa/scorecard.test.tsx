import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';

const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock('@/components/workspace-context', () => ({ useWorkspace: () => ({ role: 'founder', loading: false }) }));
vi.mock('@/hooks/useQaSession', () => ({
  useQaSession: () => ({
    sessions: [], session: session.current, loading: false, error: null, actionError: null, budgetLow: false,
    busy: null, slow: false, capReached: false, backToSetup: vi.fn(), reload: vi.fn(), start: vi.fn(), send: vi.fn(),
    end: vi.fn(), open: vi.fn(), resumePolling: vi.fn(),
  }),
}));

import MockQAPage from './page';

const ans = (i: number, extra = {}) => ({ i, question: `Q${i}`, answer: `A${i}`, rating: 3, feedback: `F${i}`, ...extra });
const make = (answers: ReturnType<typeof ans>[], strongest: unknown, weakest: unknown) => ({
  id: 's1', status: 'scored', focus: 'general', intensity: 'standard', rating_label: 'Good',
  scorecard: { trend: null, rating: 'good', rating_label: 'Good', average: 3, answers, strongest, weakest },
});

describe('Mock Q&A scorecard', () => {
  it('shows a single answer once, as "Your answer", with its model answer', () => {
    const a = ans(0, { model_answer: 'Say it like this.' });
    session.current = make([ans(0)], ans(0), a);
    render(<MockQAPage />);
    expect(screen.getByText('Your answer')).toBeTruthy();
    expect(screen.queryByText('Strongest answer')).toBeNull();
    expect(screen.queryByText('Weakest answer')).toBeNull();
    expect(screen.getAllByText('"A0"')).toHaveLength(1);
    expect(screen.getByText('Say it like this.')).toBeTruthy();
  });

  it('keeps Strongest and Weakest when they are different answers', () => {
    session.current = make([ans(0), ans(1)], ans(1), ans(0));
    render(<MockQAPage />);
    expect(screen.getByText('Strongest answer')).toBeTruthy();
    expect(screen.getByText('Weakest answer')).toBeTruthy();
    expect(screen.queryByText('Your answer')).toBeNull();
  });
});
