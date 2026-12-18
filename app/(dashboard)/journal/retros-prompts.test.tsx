import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { RetrosTab } from './retros-tab';
import { PromptsTab } from './prompts-tab';
import * as journalApi from '@/lib/api/journal';
import type { UseJournalRetrosReturn } from '@/hooks/useJournalRetros';

const offer = {
  milestone_id: 'ms-1',
  milestone_title: 'Validate demand',
  completed_at: '2026-12-10T10:00:00Z',
  prompt: 'Run a 5-minute retro on Validate demand?',
};

const retro = {
  id: 'retro-1',
  milestone_id: 'ms-2',
  milestone_title: 'Launch beta',
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-02T10:00:00Z',
  what_worked: 'Talking to users first',
  what_didnt: '',
  what_change: 'Test price earlier',
};

function makeState(over: Partial<UseJournalRetrosReturn> = {}): UseJournalRetrosReturn {
  return {
    offers: [offer],
    retros: [retro],
    loading: false,
    loaded: true,
    error: null,
    reload: vi.fn().mockResolvedValue(undefined),
    dismissOffer: vi.fn().mockResolvedValue({ ok: true }),
    create: vi.fn().mockResolvedValue({ ok: true, retro }),
    update: vi.fn().mockResolvedValue({ ok: true, retro }),
    remove: vi.fn().mockResolvedValue({ ok: true }),
    ...over,
  };
}

describe('RetrosTab', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('shows offers and past retros with an empty answer marked', () => {
    render(<RetrosTab retrosState={makeState()} />);
    expect(screen.getByText('Run a 5-minute retro on Validate demand?')).toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Retro: Launch beta' })).toBeInTheDocument();
    expect(screen.getByText('Nothing written')).toBeInTheDocument();
    expect(screen.getByText(/edited/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View on roadmap' })).toHaveAttribute('href', '/roadmap');
  });

  it('starts a retro: save is disabled until one answer has text, then creates', async () => {
    const state = makeState();
    render(<RetrosTab retrosState={state} />);
    fireEvent.click(screen.getByRole('button', { name: 'Start retro' }));
    const save = screen.getByRole('button', { name: 'Save retro' });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText('What worked'), { target: { value: 'Shipping small' } });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    await waitFor(() =>
      expect(state.create).toHaveBeenCalledWith('ms-1', { what_worked: 'Shipping small', what_didnt: '', what_change: '' })
    );
  });

  it('shows the API error inline when create fails', async () => {
    const state = makeState({
      create: vi.fn().mockResolvedValue({ ok: false, error: 'You already ran a retro for this milestone.' }),
    });
    render(<RetrosTab retrosState={state} startMilestoneId="ms-1" />);
    fireEvent.change(screen.getByLabelText("What we'll change"), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save retro' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('You already ran a retro for this milestone.');
  });

  it('dismisses an offer', async () => {
    const state = makeState();
    render(<RetrosTab retrosState={state} />);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(state.dismissOffer).toHaveBeenCalledWith('ms-1'));
  });

  it('edits a retro with the current answers prefilled', async () => {
    const state = makeState({ offers: [] });
    render(<RetrosTab retrosState={state} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByLabelText('What worked')).toHaveValue('Talking to users first');
    fireEvent.change(screen.getByLabelText("What didn't"), { target: { value: 'Late pricing' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(state.update).toHaveBeenCalledWith('retro-1', {
        what_worked: 'Talking to users first',
        what_didnt: 'Late pricing',
        what_change: 'Test price earlier',
      })
    );
  });

  it('asks before deleting, and Keep it cancels', async () => {
    const state = makeState({ offers: [] });
    render(<RetrosTab retrosState={state} />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.getByText('Delete this retro? This cannot be undone.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(state.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete retro' }));
    await waitFor(() => expect(state.remove).toHaveBeenCalledWith('retro-1'));
  });

  it('shows the empty state, loading state and error with Retry', () => {
    const { rerender } = render(<RetrosTab retrosState={makeState({ offers: [], retros: [] })} />);
    expect(screen.getByText(/No retros yet/)).toBeInTheDocument();
    rerender(<RetrosTab retrosState={makeState({ offers: [], retros: [], loaded: false, loading: true })} />);
    expect(screen.getByText('Loading retros...')).toBeInTheDocument();
    const state = makeState({ offers: [], retros: [], loaded: false, error: 'Could not load retros.' });
    rerender(<RetrosTab retrosState={state} />);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(state.reload).toHaveBeenCalled();
  });

  it('renders no em or en dashes', () => {
    const { container } = render(<RetrosTab retrosState={makeState()} />);
    expect(container.textContent).not.toMatch(/[–—]/);
  });
});

describe('PromptsTab', () => {
  beforeEach(() => vi.restoreAllMocks());

  const lib = [
    { prompt: 'What is one decision you made this week that you would make again?', theme: 'decisions' },
    { prompt: 'What gave you energy today?', theme: 'energy' },
    { prompt: 'What went well today that you do not want to overlook?', theme: 'wins' },
  ];

  it('groups by theme, filters locally and calls onWrite', async () => {
    const spy = vi.spyOn(journalApi, 'getPromptLibrary').mockResolvedValue(lib);
    const onWrite = vi.fn();
    render(<PromptsTab onWrite={onWrite} />);
    expect(await screen.findByText('What gave you energy today?')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Decisions' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Wins' }));
    expect(screen.queryByText('What gave you energy today?')).not.toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /Write about this: What went well/ }));
    expect(onWrite).toHaveBeenCalledWith(lib[2]);
  });

  it('shows an error with Retry, and the empty state for a theme with no prompts', async () => {
    const spy = vi
      .spyOn(journalApi, 'getPromptLibrary')
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce([lib[0]]);
    render(<PromptsTab onWrite={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByText(lib[0].prompt)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Team' }));
    expect(screen.getByText('No prompts to show.')).toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
