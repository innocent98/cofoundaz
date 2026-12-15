import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { ChatMessage } from './chat-message';
import type { ChatMessage as Msg } from '@/lib/api/aiChat';

const base: Msg = {
  id: 'm1', role: 'assistant', status: 'ready', content: 'Here is my take.', created_at: 't',
  agent: { key: 'finance', name: 'Finance Advisor' },
  reasoning_summary: 'Answered by the Finance Advisor because it is about finance.',
  disclaimer: 'Not financial advice.', actions: [], feedback: null,
};
const handlers = () => ({ onRegenerate: vi.fn(), onFeedback: vi.fn(), onAction: vi.fn().mockResolvedValue(undefined) });
const setup = (m: Partial<Msg> = {}, opts: { isLatest?: boolean; busy?: boolean } = {}) => {
  const h = handlers();
  render(<ChatMessage message={{ ...base, ...m }} isLatest={opts.isLatest ?? true} busy={opts.busy ?? false} handlers={h} />);
  return h;
};

describe('ChatMessage', () => {
  it('labels the specialist and shows the disclaimer as its own block', () => {
    setup();
    expect(screen.getByText('Finance Advisor via Co-Founder')).toBeTruthy();
    expect(screen.getByText('Not financial advice.')).toBeTruthy();
  });

  it('falls back to Co-Founder with no agent', () => {
    setup({ agent: null, disclaimer: null });
    expect(screen.getByText('Co-Founder')).toBeTruthy();
  });

  it('"Why I said this" expands the reasoning summary', () => {
    setup();
    expect(screen.queryByText(/Answered by the Finance Advisor/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Why I said this' }));
    expect(screen.getByText(/Answered by the Finance Advisor/)).toBeTruthy();
  });

  it('thumbs and regenerate call their handlers; thumb shows the pressed state', () => {
    const h = setup({ feedback: 'up' });
    expect(screen.getByRole('button', { name: 'Good reply' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Bad reply' }));
    expect(h.onFeedback).toHaveBeenCalledWith('m1', 'down');
    fireEvent.click(screen.getByRole('button', { name: /Regenerate/ }));
    expect(h.onRegenerate).toHaveBeenCalledWith('m1');
  });

  it('hides Regenerate once a reply made a change, or when it is not the latest', () => {
    const exec = { id: 'a1', kind: 'add_task' as const, label: 'Add', status: 'executed' as const, undoable: true, href: '/roadmap', result_label: 'Task added' };
    setup({ actions: [exec] });
    expect(screen.queryByRole('button', { name: /Regenerate/ })).toBeNull();
  });

  it('a failed reply shows Retry, no thumbs', () => {
    const h = setup({ status: 'failed', content: '' });
    expect(screen.queryByRole('button', { name: 'Good reply' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
    expect(h.onRegenerate).toHaveBeenCalledWith('m1');
  });

  it('a cancelled reply says Cancelled and offers Retry', () => {
    setup({ status: 'cancelled', content: '' });
    expect(screen.getByText('Cancelled.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Retry/ })).toBeTruthy();
  });

  it('proposed chips confirm and dismiss; an executed chip offers Open it and Undo', async () => {
    const proposed = { id: 'a1', kind: 'add_task' as const, label: 'Add as task: Call five customers', status: 'proposed' as const, undoable: false, href: null, result_label: null };
    const h = setup({ actions: [proposed] });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(h.onAction).toHaveBeenCalledWith('m1', 'a1', 'confirm'));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(h.onAction).toHaveBeenCalledWith('m1', 'a1', 'dismiss'));
  });

  it('executed chip: Open it links to href and Undo calls undo', async () => {
    const exec = { id: 'a1', kind: 'add_task' as const, label: 'Add', status: 'executed' as const, undoable: true, href: '/roadmap', result_label: 'Task added' };
    const h = setup({ actions: [exec] });
    expect(screen.getByText('Done: Task added')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open it' }).getAttribute('href')).toBe('/roadmap');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(h.onAction).toHaveBeenCalledWith('m1', 'a1', 'undo'));
  });

  it('a failed turn with its own reason (daily limit) offers no Retry', () => {
    setup({ status: 'failed', content: "Today's AI usage limit for your workspace has been reached. Try again tomorrow." });
    expect(screen.getByText(/usage limit/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Retry/ })).toBeNull();
  });

  it('renders report action on ready assistant reply and opens dialog', () => {
    setup();
    const reportBtn = screen.getByRole('button', { name: 'Report reply' });
    expect(reportBtn).toBeInTheDocument();
    fireEvent.click(reportBtn);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('renders Reported label when isReported is true', () => {
    const h = handlers();
    render(<ChatMessage message={base} isLatest={true} busy={false} handlers={h} isReported={true} />);
    expect(screen.getByText('Reported')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Report reply' })).toBeNull();
  });

  it('renders removed content without action buttons when removed_by_moderation is true', () => {
    setup({ removed_by_moderation: true, content: 'Removed by moderation' });
    expect(screen.getByText('Removed by moderation')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Report reply' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Copy reply' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Good reply' })).toBeNull();
  });

  it('gives a pending action card full-width text with the buttons on their own row', () => {
    const proposed = { id: 'a9', kind: 'add_task' as const, label: 'Add as task: Talk to five potential riders', status: 'proposed' as const, undoable: false, href: null, result_label: null };
    setup({ actions: [proposed] });
    const label = screen.getByText(proposed.label);
    expect(label.className).toContain('w-full');
    const card = label.parentElement as HTMLElement;
    expect(card.className).toContain('flex-col');
    // Always stacked, at every width: the bubble can be narrow even on a wide screen (side rails).
    expect(card.className).not.toMatch(/(?:sm|md|lg|xl):flex-row/);
    const confirm = screen.getByRole('button', { name: 'Confirm' });
    expect(confirm.parentElement).not.toBe(card);
    expect(confirm.parentElement).toBe(screen.getByRole('button', { name: 'Dismiss' }).parentElement);
  });
});
