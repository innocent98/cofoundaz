import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import * as clientModule from '@/lib/api/client';
import { IdeaCoachView } from './idea-coach-view';
import { routeApi } from './test-api';
// Verbatim live captures (cofoundaz-api e2e/_captures/idea_coach/).
import coachStart201 from '@/lib/api/__fixtures__/idea-coach/coach_start_201.json';
import coachMessage202 from '@/lib/api/__fixtures__/idea-coach/coach_message_202.json';
import threadAfterTurn from '@/lib/api/__fixtures__/idea-coach/coach_thread_after_turn.json';
import getBriefWithCoach from '@/lib/api/__fixtures__/idea-coach/get_brief_with_coach.json';
import briefAfterTurn from '@/lib/api/__fixtures__/idea-coach/brief_after_coach_turn.json';
import focusUnknown422 from '@/lib/api/__fixtures__/idea-coach/focus_unknown_422.json';
import getMentor from '@/lib/api/__fixtures__/idea-brief/get_mentor.json';

let role: string | null = 'founder';
let search = '';

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(search) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/components/workspace-context', () => ({
  useWorkspace: () => ({ me: { user: { id: 'u1' } }, workspaceId: 'w1', role, loading: false }),
}));
vi.mock('@/lib/api/client', () => ({
  apiClient: vi.fn(),
  ApiError: class ApiError extends Error {
    constructor(public status: number, public statusText: string, public data: unknown) {
      super(`API Error ${status}: ${statusText}`);
    }
  },
}));
// Poll without the real 1.5 s wait.
vi.mock('@/hooks/useAICoFounder', async (orig) => ({ ...(await orig<typeof import('@/hooks/useAICoFounder')>()), POLL_MS: 0 }));

const api = vi.mocked(clientModule.apiClient);
const ApiErr = clientModule.ApiError as unknown as new (s: number, t: string, d: unknown) => Error;
const route = (routes: Parameters<typeof routeApi>[2]) => routeApi(api, ApiErr, routes);
const convId = coachStart201.data.id;
const opener = coachStart201.data.messages[0].content;

beforeEach(() => {
  vi.clearAllMocks();
  api.mockReset();
  role = 'founder';
  search = '';
});

describe('Idea Coach split view', () => {
  it('opens with the fixed opener, sends with a focus chip, then re-reads and highlights the brief', async () => {
    const calls = route({
      'POST /idea-brief/coach': [coachStart201],
      'GET /idea-brief': [getBriefWithCoach, briefAfterTurn],
      [`POST /ai/conversations/${convId}/messages`]: [coachMessage202],
      [`GET /ai/conversations/${convId}`]: [threadAfterTurn],
    });
    render(<IdeaCoachView />);
    expect(await screen.findByText(opener)).toBeInTheDocument();
    expect(await screen.findByText('Your first coaching session is free.')).toBeInTheDocument();

    const chips = screen.getByRole('group', { name: 'Talk about:' });
    fireEvent.click(within(chips).getByRole('button', { name: 'Customer' }));
    expect(within(chips).getByRole('button', { name: 'Customer' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: 'Placeholder answer: traders in one market' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByText(/So far: market traders lose stock money/)).toBeInTheDocument();
    await waitFor(() => expect(calls.filter((c) => c.key === 'GET /idea-brief')).toHaveLength(2));
    expect(calls.find((c) => c.key.endsWith('/messages'))?.body).toEqual({
      content: 'Placeholder answer: traders in one market',
      focus: 'customer',
    });
    // The chip steers one message only.
    expect(within(chips).getByRole('button', { name: 'Customer' })).toHaveAttribute('aria-pressed', 'false');
    const customer = await screen.findByRole('region', { name: 'Customer' });
    expect(customer).toHaveAttribute('data-changed', 'true');
    expect(within(customer).getByText('Written by the Idea Coach', { exact: false })).toBeInTheDocument();
  });

  it('a refused message (422 focus) keeps the draft and shows the field error', async () => {
    route({
      'POST /idea-brief/coach': [coachStart201],
      'GET /idea-brief': [getBriefWithCoach],
      [`POST /ai/conversations/${convId}/messages`]: [{ status: 422, body: focusUnknown422 }],
    });
    render(<IdeaCoachView />);
    await screen.findByText(opener);
    fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: 'My draft' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Input should be 'problem'/);
    expect(screen.getByLabelText('Your answer')).toHaveValue('My draft');
  });

  it('?focus= (the mission nudge) preselects that area chip', async () => {
    search = 'focus=why_now';
    route({ 'POST /idea-brief/coach': [coachStart201], 'GET /idea-brief': [getBriefWithCoach] });
    render(<IdeaCoachView />);
    await screen.findByText(opener);
    expect(screen.getByRole('button', { name: 'Why now' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Your next message is about: Why now')).toBeInTheDocument();
  });

  it('after onboarding: offers the coach first and creates nothing until Start', async () => {
    search = 'from=onboarding';
    const calls = route({ 'POST /idea-brief/coach': [coachStart201], 'GET /idea-brief': [getBriefWithCoach] });
    render(<IdeaCoachView />);
    expect(screen.getByRole('heading', { name: 'Get your idea clear first (about 10 min)' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Skip to my dashboard' })).toHaveAttribute('href', '/dashboard');
    expect(calls).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Start with the coach' }));
    expect(await screen.findByText(opener)).toBeInTheDocument();
  });

  it('a read-only role (mentor) gets the brief and no chat; the coach is never called', async () => {
    role = 'mentor';
    const calls = route({ 'GET /idea-brief': [getMentor] });
    render(<IdeaCoachView />);
    expect(await screen.findByText(/The Idea Coach is for founders and team members/)).toBeInTheDocument();
    await screen.findByText(/View only/);
    expect(screen.queryByLabelText('Your answer')).toBeNull();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(calls.some((c) => c.key === 'POST /idea-brief/coach')).toBe(false);
  });

  it('the Chat / Brief toggle switches panels (375 px layout)', async () => {
    route({ 'POST /idea-brief/coach': [coachStart201], 'GET /idea-brief': [getBriefWithCoach] });
    render(<IdeaCoachView />);
    await screen.findByText(opener);
    const chatPanel = screen.getByRole('tabpanel', { name: 'Chat' });
    const briefPanel = screen.getByRole('tabpanel', { name: 'Brief' });
    expect(chatPanel.className).toMatch(/(^| )flex/);
    expect(briefPanel.className).toMatch(/(^| )hidden/);
    fireEvent.click(screen.getByRole('tab', { name: 'Brief' }));
    expect(briefPanel.className).toMatch(/(^| )flex/);
    expect(chatPanel.className).toMatch(/(^| )hidden/);
  });
});
