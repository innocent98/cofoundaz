import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import * as clientModule from '@/lib/api/client';
import { IdeaBriefView } from './idea-brief-view';
// Verbatim live captures (cofoundaz-api e2e/_captures/idea_brief/).
import getSeeded from '@/lib/api/__fixtures__/idea-brief/get_seeded.json';
import getMentor from '@/lib/api/__fixtures__/idea-brief/get_mentor.json';
import patchFounder from '@/lib/api/__fixtures__/idea-brief/patch_founder.json';
import stale409 from '@/lib/api/__fixtures__/idea-brief/patch_stale_409.json';
import tooLong422 from '@/lib/api/__fixtures__/idea-brief/patch_too_long_422.json';
import versionsList from '@/lib/api/__fixtures__/idea-brief/versions_list.json';
import version1 from '@/lib/api/__fixtures__/idea-brief/version_1.json';
import restoreV1 from '@/lib/api/__fixtures__/idea-brief/restore_v1.json';

let role: string | null = 'founder';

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

const api = vi.mocked(clientModule.apiClient);
const ApiErr = clientModule.ApiError as unknown as new (s: number, t: string, d: unknown) => Error;

async function renderLoaded() {
  render(<IdeaBriefView />);
  await screen.findByText('Idea clarity: 0 of 6 clear');
}

describe('Idea Brief tab (FE 1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.mockReset();
    role = 'founder';
  });

  it('shows six areas with levels, hints and the seeded Problem from onboarding', async () => {
    api.mockResolvedValueOnce(getSeeded);
    await renderLoaded();
    for (const label of ['Problem', 'Customer', 'Solution', 'Alternatives', 'Why now', 'Riskiest assumption']) {
      expect(screen.getByRole('heading', { name: label })).toBeInTheDocument();
    }
    const problem = screen.getByRole('region', { name: 'Problem' });
    expect(within(problem).getByText('Rough')).toBeInTheDocument();
    expect(within(problem).getByText('Not checked yet.')).toBeInTheDocument();
    expect(within(problem).getByText(/From onboarding/)).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Customer' })).getByText('Missing')).toBeInTheDocument();
  });

  it('founder edits one area: PATCH carries the version and only that area', async () => {
    api.mockResolvedValueOnce(getSeeded).mockResolvedValueOnce(patchFounder);
    await renderLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'Edit Alternatives' }));
    fireEvent.change(screen.getByLabelText('Alternatives text'), { target: { value: 'Phone calls' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Version 2');
    expect(api).toHaveBeenLastCalledWith('/idea-brief', {
      method: 'PATCH',
      body: JSON.stringify({ version: 1, areas: { alternatives: { text: 'Phone calls' } } }),
    });
    const alt = screen.getByRole('region', { name: 'Alternatives' });
    expect(within(alt).getByText('Say more: at least 12 words, with a concrete example.')).toBeInTheDocument();
    expect(within(alt).getByText(/Edited by Placeholder Founder/)).toBeInTheDocument();
  });

  it('409 BRIEF_VERSION_CONFLICT keeps the typed text, blocks saving, and reloads on request', async () => {
    api.mockResolvedValueOnce(getSeeded).mockRejectedValueOnce(new ApiErr(409, 'Conflict', stale409)).mockResolvedValueOnce(patchFounder);
    await renderLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'Edit Customer' }));
    fireEvent.change(screen.getByLabelText('Customer text'), { target: { value: 'My unsaved words' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('button', { name: 'Reload latest' })).toBeInTheDocument();
    expect(screen.getByLabelText('Customer text')).toHaveValue('My unsaved words');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Reload latest' }));
    await screen.findByText(/Reloaded the latest brief/);
    expect(api).toHaveBeenLastCalledWith('/idea-brief');
    expect(screen.getByLabelText('Customer text')).toHaveValue('My unsaved words');
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('shows the server field error on a 422', async () => {
    api.mockResolvedValueOnce(getSeeded).mockRejectedValueOnce(new ApiErr(422, 'Unprocessable', tooLong422));
    await renderLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'Edit Solution' }));
    fireEvent.change(screen.getByLabelText('Solution text'), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Keep it under 1000 characters.');
  });

  it('counts characters and blocks text over 1000', async () => {
    api.mockResolvedValueOnce(getSeeded);
    await renderLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'Edit Solution' }));
    fireEvent.change(screen.getByLabelText('Solution text'), { target: { value: 'a'.repeat(1001) } });
    expect(screen.getByText('1001 / 1000')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('a read-only role sees the brief without edit or restore controls', async () => {
    role = 'mentor';
    api.mockResolvedValueOnce(getMentor).mockResolvedValueOnce(versionsList).mockResolvedValueOnce(version1);
    render(<IdeaBriefView />);
    await screen.findByText(/View only/);
    expect(screen.queryByRole('button', { name: /^Edit/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    fireEvent.click(await screen.findByRole('button', { name: /Version 1/ }));
    await screen.findByText('Preview of version 1');
    expect(screen.queryByRole('button', { name: /Restore/ })).toBeNull();
  });

  it('founder restores an old version after confirming; sends the current version', async () => {
    api
      .mockResolvedValueOnce({ ...getSeeded, data: { ...getSeeded.data, version: 3 } })
      .mockResolvedValueOnce(versionsList)
      .mockResolvedValueOnce(version1)
      .mockResolvedValueOnce(restoreV1);
    render(<IdeaBriefView />);
    await screen.findByText('Version 3');
    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    fireEvent.click(await screen.findByRole('button', { name: /Version 1/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Restore this version' }));
    expect(screen.getByText(/This replaces the current brief with version 1/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    await waitFor(() =>
      expect(api).toHaveBeenLastCalledWith('/idea-brief/versions/1/restore', { method: 'POST', body: JSON.stringify({ version: 3 }) }),
    );
    await screen.findByText('Version 4');
  });
});
