import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { IdeaClarityBanner } from './IdeaClarityBanner';
import { IdeaClarityCard } from '@/components/dashboard/idea-clarity-card';
import { parseIdeaClarity, type IdeaClaritySummary } from '@/lib/api/idea-brief';
import dashBefore from '@/lib/api/__fixtures__/idea-brief/dashboard_idea_clarity_before.json';
import dashInvestor from '@/lib/api/__fixtures__/idea-brief/dashboard_idea_clarity_after_investor.json';

vi.mock('@/components/workspace-context', () => ({
  useWorkspace: () => ({ me: { user: { id: 'u1' } }, workspaceId: 'w1', role: 'founder', loading: false }),
}));

const before = parseIdeaClarity(dashBefore) as IdeaClaritySummary;
const after = parseIdeaClarity(dashInvestor) as IdeaClaritySummary;

describe('Validation idea-clarity banner (L6)', () => {
  beforeEach(() => window.localStorage.clear());

  it('names the unclear areas and links to the brief', () => {
    render(<IdeaClarityBanner clarity={before} />);
    expect(screen.getByRole('region', { name: 'Idea clarity' })).toHaveTextContent(
      'Your idea brief has 0 of 6 areas clear. Still to clarify: Problem, Customer, Solution, Alternatives, Why now, Riskiest assumption.',
    );
    expect(screen.getByRole('link', { name: 'Clarify your idea' })).toHaveAttribute('href', '/business-builder/idea-brief');
  });

  it('"Continue to Validation" hides it, and it stays hidden on the next visit', () => {
    const { unmount } = render(<IdeaClarityBanner clarity={before} />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue to Validation' }));
    expect(screen.queryByRole('region', { name: 'Idea clarity' })).toBeNull();
    unmount();
    render(<IdeaClarityBanner clarity={before} />);
    expect(screen.queryByRole('region', { name: 'Idea clarity' })).toBeNull();
  });

  it('is absent when 4+ areas and the riskiest assumption are clear', () => {
    render(<IdeaClarityBanner clarity={{ ...before, clear_count: 4, rough_keys: ['why_now'], missing_keys: ['alternatives'] }} />);
    expect(screen.queryByRole('region', { name: 'Idea clarity' })).toBeNull();
  });
});

describe('Dashboard idea-clarity card', () => {
  it('says "Start your idea brief" before the brief exists', () => {
    render(<IdeaClarityCard clarity={before} canOpen />);
    expect(screen.getByText('Idea clarity: 0 of 6 clear')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Start your idea brief/ })).toHaveAttribute('href', '/business-builder/idea-brief');
  });

  it('says "Open your Idea Brief" once it exists, and has no link for roles without Business Builder', () => {
    const { rerender } = render(<IdeaClarityCard clarity={after} canOpen />);
    expect(screen.getByRole('link', { name: /Open your Idea Brief/ })).toBeInTheDocument();
    rerender(<IdeaClarityCard clarity={after} canOpen={false} />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('Idea clarity: 0 of 6 clear')).toBeInTheDocument();
  });

  it('renders nothing when the section is missing', () => {
    const { container } = render(<IdeaClarityCard clarity={null} canOpen />);
    expect(container).toBeEmptyDOMElement();
  });
});
