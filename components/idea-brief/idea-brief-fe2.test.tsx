import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import * as clientModule from '@/lib/api/client';
import { IdeaBriefView, RECHECK_COPY } from './idea-brief-view';
import { routeApi } from './test-api';
import { roughAreasFor, roughWarningCopy } from './push-dialogs';
// Verbatim live captures (cofoundaz-api e2e/_captures/idea_coach/ and idea_brief_c/).
import briefWithSuggestion from '@/lib/api/__fixtures__/idea-coach/brief_with_suggestion.json';
import suggestionAccept from '@/lib/api/__fixtures__/idea-coach/suggestion_accept.json';
import suggestionDismiss from '@/lib/api/__fixtures__/idea-coach/suggestion_dismiss.json';
import suggestionNone404 from '@/lib/api/__fixtures__/idea-coach/suggestion_none_404.json';
import getBriefWithCoach from '@/lib/api/__fixtures__/idea-coach/get_brief_with_coach.json';
import recheck202 from '@/lib/api/__fixtures__/idea-coach/recheck_202.json';
import recheckJobDone from '@/lib/api/__fixtures__/idea-coach/recheck_job_done.json';
import recheck409 from '@/lib/api/__fixtures__/idea-coach/recheck_in_progress_409.json';
import briefAfterRecheck from '@/lib/api/__fixtures__/idea-coach/brief_after_recheck.json';
import briefBeforePush from '@/lib/api/__fixtures__/idea-brief-c/brief_before_push.json';
import leanDryRun from '@/lib/api/__fixtures__/idea-brief-c/push_canvas_lean_dry_run_200.json';
import lean200 from '@/lib/api/__fixtures__/idea-brief-c/push_canvas_lean_200.json';
import canvasRepeat409 from '@/lib/api/__fixtures__/idea-brief-c/push_canvas_repeat_409.json';
import stale409 from '@/lib/api/__fixtures__/idea-brief-c/push_stale_version_409.json';
import assumptionsDryRun from '@/lib/api/__fixtures__/idea-brief-c/push_assumptions_dry_run_200.json';
import assumptions201 from '@/lib/api/__fixtures__/idea-brief-c/push_assumptions_201.json';
import assumptionsRepeat409 from '@/lib/api/__fixtures__/idea-brief-c/push_assumptions_repeat_409.json';
import patchThatClears from '@/lib/api/__fixtures__/idea-brief-c/patch_that_clears_the_brief.json';
import tmSeesQuestion from '@/lib/api/__fixtures__/idea-brief-c/brief_team_member_sees_question.json';
import stageAccept200 from '@/lib/api/__fixtures__/idea-brief-c/stage_accept_200.json';
import stageDismiss200 from '@/lib/api/__fixtures__/idea-brief-c/stage_dismiss_200.json';
import briefAfterAccept from '@/lib/api/__fixtures__/idea-brief-c/brief_after_accept.json';

let role: string | null = 'founder';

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
// The re-check job poll waits 2 s per tick; resolve it from the captured job instead.
const waitForJob = vi.fn();
vi.mock('@/lib/api/bb-jobs', () => ({ waitForJob: (...a: unknown[]) => waitForJob(...a) }));

const api = vi.mocked(clientModule.apiClient);
const ApiErr = clientModule.ApiError as unknown as new (s: number, t: string, d: unknown) => Error;
const route = (routes: Parameters<typeof routeApi>[2]) => routeApi(api, ApiErr, routes);

/**
 * NOT captured live: 409 STAGE_ALREADY_CHANGED is unit-tested only on the API
 * (guide §18, `test_accept_after_the_stage_moved_elsewhere_is_409`). Code and message are
 * the guide's; the envelope is the captured error envelope.
 */
const stageAlreadyChanged409 = {
  error: { code: 'STAGE_ALREADY_CHANGED', message: 'Your stage was already changed, so there is nothing to move.', field_errors: [] },
};

beforeEach(() => {
  vi.clearAllMocks();
  api.mockReset();
  role = 'founder';
});

describe('coach suggestions on the brief', () => {
  it('shows "Coach suggests" with its own level; Accept confirms, then replaces the text', async () => {
    const calls = route({ 'GET /idea-brief': [briefWithSuggestion], 'POST /idea-brief/areas/customer/suggestion/accept': [suggestionAccept] });
    render(<IdeaBriefView />);
    const customer = await screen.findByRole('region', { name: 'Customer' });
    expect(within(customer).getByText('Coach suggests')).toBeInTheDocument();
    expect(within(customer).getByText('Edited since last check')).toBeInTheDocument();
    fireEvent.click(within(customer).getByRole('button', { name: 'Accept the suggestion for Customer' }));
    expect(within(customer).getByText(/This replaces the current text/)).toBeInTheDocument();
    fireEvent.click(within(customer).getByRole('button', { name: 'Replace my text' }));
    await screen.findByText('Version 5');
    expect(calls.at(-1)?.key).toBe('POST /idea-brief/areas/customer/suggestion/accept');
    const after = screen.getByRole('region', { name: 'Customer' });
    expect(within(after).queryByText('Coach suggests')).toBeNull();
    expect(within(after).getByText(/market traders in one city market/i)).toBeInTheDocument();
  });

  it('Dismiss keeps the person\'s text', async () => {
    route({ 'GET /idea-brief': [briefWithSuggestion], 'POST /idea-brief/areas/customer/suggestion/dismiss': [suggestionDismiss] });
    render(<IdeaBriefView />);
    const customer = await screen.findByRole('region', { name: 'Customer' });
    fireEvent.click(within(customer).getByRole('button', { name: 'Dismiss the suggestion for Customer' }));
    await screen.findByText('Version 8');
    expect(screen.getByText('Placeholder: fabric traders in one city market, written by the founder')).toBeInTheDocument();
    expect(screen.queryByText('Coach suggests')).toBeNull();
  });

  it('a 404 (already answered elsewhere) reloads the brief and says so', async () => {
    route({
      'GET /idea-brief': [briefWithSuggestion, suggestionDismiss],
      'POST /idea-brief/areas/customer/suggestion/dismiss': [{ status: 404, body: suggestionNone404 }],
    });
    render(<IdeaBriefView />);
    const customer = await screen.findByRole('region', { name: 'Customer' });
    fireEvent.click(within(customer).getByRole('button', { name: 'Dismiss the suggestion for Customer' }));
    expect(await screen.findByText(/That suggestion is no longer there/)).toBeInTheDocument();
  });

  it('a read-only role sees the suggestion without Accept / Dismiss, Re-check, push or coach link', async () => {
    role = 'mentor';
    route({ 'GET /idea-brief': [briefWithSuggestion] });
    render(<IdeaBriefView />);
    expect(await screen.findByText('Coach suggests')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Accept the suggestion/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Re-check my brief' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send to Lean Canvas' })).toBeNull();
    expect(screen.queryByRole('link', { name: /with the coach/ })).toBeNull();
  });
});

describe('coach link and re-check', () => {
  it('"Continue with the coach" when the caller has a coach conversation', async () => {
    route({ 'GET /idea-brief': [getBriefWithCoach] });
    render(<IdeaBriefView />);
    const link = await screen.findByRole('link', { name: 'Continue with the coach' });
    expect(link).toHaveAttribute('href', '/business-builder/idea-brief/coach');
  });

  it('"Start with the coach" when there is none yet', async () => {
    route({ 'GET /idea-brief': [briefBeforePush] });
    render(<IdeaBriefView />);
    expect(await screen.findByRole('link', { name: 'Start with the coach' })).toBeInTheDocument();
  });

  it('Re-check: 202, waits on the job, then re-reads the brief', async () => {
    const calls = route({ 'GET /idea-brief': [briefWithSuggestion, briefAfterRecheck], 'POST /idea-brief/recheck': [recheck202] });
    waitForJob.mockResolvedValueOnce({ state: 'succeeded', result: recheckJobDone.data.result });
    render(<IdeaBriefView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Re-check my brief' }));
    expect(await screen.findByText(RECHECK_COPY.done)).toBeInTheDocument();
    expect(waitForJob).toHaveBeenCalledWith(recheck202.data.job_id);
    expect(calls.map((c) => c.key)).toEqual(['GET /idea-brief', 'POST /idea-brief/recheck', 'GET /idea-brief']);
    expect(screen.getByText(`Version ${briefAfterRecheck.data.version}`)).toBeInTheDocument();
  });

  it('Re-check 409 RECHECK_IN_PROGRESS shows the server message', async () => {
    route({ 'GET /idea-brief': [briefWithSuggestion], 'POST /idea-brief/recheck': [{ status: 409, body: recheck409 }] });
    render(<IdeaBriefView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Re-check my brief' }));
    expect(await screen.findByText('Your idea brief is already being checked.')).toBeInTheDocument();
  });
});

describe('push to a canvas (confirm first)', () => {
  it('dry run with the brief version, then the real push with the SAME version', async () => {
    const calls = route({
      'GET /idea-brief': [briefBeforePush],
      'POST /idea-brief/push/canvas': [leanDryRun, lean200],
    });
    render(<IdeaBriefView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Send to Lean Canvas' }));
    const dialog = await screen.findByRole('dialog', { name: 'Send to Lean Canvas' });
    // canvas is null in this dry run (never opened); only `added` is read.
    await within(dialog).findByText('These 4 items will be added to your Lean Canvas. Nothing already there is changed.');
    expect(within(dialog).getByText('Unique value proposition')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add 4 items' }));
    await within(dialog).findByText('Added 4 items to your Lean Canvas.');
    expect(within(dialog).getByRole('link', { name: 'Open Lean Canvas' })).toHaveAttribute('href', '/business-builder/lean-canvas');
    const pushes = calls.filter((c) => c.key === 'POST /idea-brief/push/canvas').map((c) => c.body);
    expect(pushes).toEqual([
      { version: 2, canvas_type: 'lean', dry_run: true },
      { version: 2, canvas_type: 'lean' },
    ]);
  });

  it('409 BRIEF_VERSION_CONFLICT on confirm: re-reads the brief, re-runs the dry run, says the list changed', async () => {
    const newer = { ...briefBeforePush, data: { ...briefBeforePush.data, version: 3 } };
    const calls = route({
      'GET /idea-brief': [briefBeforePush, newer],
      'POST /idea-brief/push/canvas': [leanDryRun, { status: 409, body: stale409 }, leanDryRun],
    });
    render(<IdeaBriefView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Send to Lean Canvas' }));
    const dialog = await screen.findByRole('dialog', { name: 'Send to Lean Canvas' });
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Add 4 items' }));
    expect(await within(dialog).findByText('Your idea brief changed, here is the updated list.')).toBeInTheDocument();
    await within(dialog).findByRole('button', { name: 'Add 4 items' });
    const pushes = calls.filter((c) => c.key === 'POST /idea-brief/push/canvas').map((c) => c.body);
    expect(pushes.at(-1)).toEqual({ version: 3, canvas_type: 'lean', dry_run: true });
  });

  it('409 NOTHING_NEW_TO_PUSH on the dry run is not an error: nothing to add, no confirm button', async () => {
    route({ 'GET /idea-brief': [briefBeforePush], 'POST /idea-brief/push/canvas': [{ status: 409, body: canvasRepeat409 }] });
    render(<IdeaBriefView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Send to Lean Canvas' }));
    const dialog = await screen.findByRole('dialog', { name: 'Send to Lean Canvas' });
    expect(await within(dialog).findByText('Everything in your idea brief is already on your Lean Canvas.')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /^Add/ })).toBeNull();
  });
});

describe('push to Validation', () => {
  it('pick → dry-run preview → add (201), with the brief version both times', async () => {
    const calls = route({
      'GET /idea-brief': [briefBeforePush],
      'POST /idea-brief/push/assumptions': [assumptionsDryRun, assumptions201],
    });
    render(<IdeaBriefView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add to Validation' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add to Validation' });
    // Both candidates start ticked; untick the second to send what the capture sent.
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /suppliers already use a business chat app/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Preview' }));
    await within(dialog).findByText('This assumption will be added to Validation:');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add to Validation' }));
    await within(dialog).findByText(/Added 1 assumption to Validation/);
    const bodies = calls.filter((c) => c.key === 'POST /idea-brief/push/assumptions').map((c) => c.body);
    expect(bodies).toEqual([
      { version: 2, statements: ['Placeholder: traders will pay a small monthly fee'], dry_run: true },
      { version: 2, statements: ['Placeholder: traders will pay a small monthly fee'] },
    ]);
  });

  it('409 ASSUMPTIONS_ALREADY_ADDED says they are already there', async () => {
    route({ 'GET /idea-brief': [briefBeforePush], 'POST /idea-brief/push/assumptions': [{ status: 409, body: assumptionsRepeat409 }] });
    render(<IdeaBriefView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add to Validation' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add to Validation' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Preview' }));
    expect(await within(dialog).findByText('These are already in Validation.')).toBeInTheDocument();
  });

  it('no riskiest-assumption tick box while that area is empty', async () => {
    route({ 'GET /idea-brief': [briefBeforePush] });
    render(<IdeaBriefView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add to Validation' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add to Validation' });
    expect(within(dialog).queryByRole('checkbox', { name: /My riskiest assumption/ })).toBeNull();
  });
});

describe('"Move to the Validation stage?"', () => {
  it('founder says yes: stage moves, templates are offered (not applied)', async () => {
    const calls = route({
      'GET /idea-brief': [patchThatClears, briefAfterAccept],
      'POST /idea-brief/stage-suggestion/accept': [stageAccept200],
      'POST /roadmap/templates/validation-sprint/apply': [{ data: {} }],
    });
    render(<IdeaBriefView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Yes, move to Validation' }));
    expect(await screen.findByText('You are now in the Validation stage.')).toBeInTheDocument();
    expect(screen.getByText(/Validation sprint/)).toBeInTheDocument();
    expect(calls.some((c) => c.key.startsWith('POST /roadmap'))).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Add to roadmap' }));
    expect(await screen.findByRole('link', { name: 'On your roadmap' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Stage question' })).toBeNull());
  });

  it('"Not now" closes it for good', async () => {
    route({ 'GET /idea-brief': [patchThatClears], 'POST /idea-brief/stage-suggestion/dismiss': [stageDismiss200] });
    render(<IdeaBriefView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
    expect(await screen.findByText(/we will not ask again/)).toBeInTheDocument();
  });

  it('409 STAGE_ALREADY_CHANGED says there is nothing to move', async () => {
    route({
      'GET /idea-brief': [patchThatClears],
      'POST /idea-brief/stage-suggestion/accept': [{ status: 409, body: stageAlreadyChanged409 }],
    });
    render(<IdeaBriefView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Yes, move to Validation' }));
    expect(await screen.findByText('Your stage was already changed, so there is nothing to move.')).toBeInTheDocument();
  });

  it('a team member sees the question without the buttons (can_answer false)', async () => {
    role = 'team_member';
    route({ 'GET /idea-brief': [tmSeesQuestion] });
    render(<IdeaBriefView />);
    expect(await screen.findByText('Your founder can move the stage.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Yes, move to Validation' })).toBeNull();
  });
});

describe('push preview warns about Rough areas', () => {
  it('no warning when every pushed area is Clear (captured brief)', async () => {
    route({
      'GET /idea-brief': [briefBeforePush],
      'POST /idea-brief/push/canvas': [leanDryRun],
    });
    render(<IdeaBriefView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Send to Lean Canvas' }));
    const dialog = await screen.findByRole('dialog', { name: 'Send to Lean Canvas' });
    await within(dialog).findByText(/will be added to your Lean Canvas/);
    expect(within(dialog).queryByText(/still Rough/)).toBeNull();
    expect(within(dialog).queryByText('Still rough')).toBeNull();
  });

  it('names a Rough area and tags its block, but still lets the founder add it', async () => {
    // Derived from the captured brief: same shape, only `clarity` changed so `customer` is Rough
    // (the real-model check on stage, 2026-12-08, produced exactly this state).
    const roughCustomer = {
      ...briefBeforePush,
      data: {
        ...briefBeforePush.data,
        clarity: { ...briefBeforePush.data.clarity, clear_count: 4, rough_keys: ['customer'] },
      },
    };
    route({
      'GET /idea-brief': [roughCustomer],
      'POST /idea-brief/push/canvas': [leanDryRun, lean200],
    });
    render(<IdeaBriefView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Send to Lean Canvas' }));
    const dialog = await screen.findByRole('dialog', { name: 'Send to Lean Canvas' });
    expect(
      await within(dialog).findByText(
        'Customer is still Rough in your idea brief. You can add it now, or clarify it first so your canvas gets the sharper version.',
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getAllByText('Still rough')).toHaveLength(1);
    fireEvent.click(within(dialog).getByRole('button', { name: /^Add \d+ items?$/ }));
    await within(dialog).findByText(/^Added \d+ items? to your Lean Canvas\.$/);
  });
});

describe('roughWarningCopy', () => {
  it('joins several areas', () => {
    expect(roughWarningCopy(['problem', 'customer', 'solution'])).toBe(
      'Problem, Customer and Solution are still Rough in your idea brief. You can add them now, or clarify them first so your canvas gets the sharper version.',
    );
  });
  it('counts solution once even though it feeds two Lean blocks', () => {
    expect(
      roughAreasFor(['solution', 'unique_value_proposition'], { clear_count: 5, total: 6, rough_keys: ['solution'], missing_keys: [] }),
    ).toEqual(['solution']);
  });
});
