import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { HubTabChip, HubTabHint } from './hub-tab-hint';
import { HUB_TAB_HINTS, hubTabHint } from '@/lib/hub-tab-hints';

const HINT = 'Put a simple landing page online to see if real people sign up before you build.';

function tooltip() {
  return screen.getByRole('tooltip', { hidden: true });
}

describe('HubTabHint', () => {
  it('is hidden until hovered, shows on hover and hides when the pointer leaves', async () => {
    const user = userEvent.setup();
    render(<HubTabHint label="Smoke tests" hint={HINT} />);
    const button = screen.getByRole('button', { name: 'What is Smoke tests?' });
    expect(tooltip()).not.toBeVisible();

    await user.hover(button);
    expect(screen.getByRole('tooltip')).toHaveTextContent(HINT);

    await user.unhover(button);
    expect(tooltip()).not.toBeVisible();
  });

  it('points aria-describedby at the tooltip', () => {
    render(<HubTabHint label="Smoke tests" hint={HINT} />);
    const button = screen.getByRole('button', { name: 'What is Smoke tests?' });
    expect(button.getAttribute('aria-describedby')).toBe(tooltip().id);
  });

  it('shows on keyboard focus and hides on blur', async () => {
    const user = userEvent.setup();
    render(
      <>
        <HubTabHint label="Assumptions" hint="List what must be true." />
        <button type="button">next</button>
      </>,
    );
    await user.tab();
    expect(screen.getByRole('button', { name: 'What is Assumptions?' })).toHaveFocus();
    expect(screen.getByRole('tooltip')).toBeVisible();
    await user.tab();
    expect(tooltip()).not.toBeVisible();
  });

  it('closes on Escape', async () => {
    const user = userEvent.setup();
    render(<HubTabHint label="Assumptions" hint="List what must be true." />);
    await user.tab();
    expect(screen.getByRole('tooltip')).toBeVisible();
    await user.keyboard('{Escape}');
    expect(tooltip()).not.toBeVisible();
  });

  it('closes when the page scrolls, not when an unrelated element scrolls', async () => {
    const user = userEvent.setup();
    render(
      <>
        <HubTabHint label="Assumptions" hint="List what must be true." />
        <div data-testid="other" />
      </>,
    );
    await user.tab();
    expect(screen.getByRole('tooltip')).toBeVisible();
    fireEvent.scroll(screen.getByTestId('other'));
    expect(screen.getByRole('tooltip')).toBeVisible();
    fireEvent.scroll(document);
    expect(tooltip()).not.toBeVisible();
  });

  it('toggles on a touch tap and closes on a tap outside', () => {
    render(
      <>
        <HubTabHint label="MVP feedback" hint="Collect feedback." />
        <p>outside</p>
      </>,
    );
    const button = screen.getByRole('button', { name: 'What is MVP feedback?' });
    const tap = (el: Element) => {
      fireEvent.pointerDown(el, { pointerType: 'touch' });
      act(() => (el as HTMLElement).focus?.());
      fireEvent.click(el);
    };

    tap(button);
    expect(screen.getByRole('tooltip')).toBeVisible();
    tap(button);
    expect(tooltip()).not.toBeVisible();

    tap(button);
    expect(screen.getByRole('tooltip')).toBeVisible();
    fireEvent.pointerDown(screen.getByText('outside'), { pointerType: 'touch' });
    expect(tooltip()).not.toBeVisible();
  });
});

describe('HubTabChip', () => {
  it('clicking the icon does not navigate; the label still does', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn((e: React.MouseEvent) => e.preventDefault());
    render(
      <nav onClick={onNavigate}>
        <HubTabChip href="/validation/smoke-tests" label="Smoke tests" />
      </nav>,
    );
    const link = screen.getByRole('link', { name: 'Smoke tests' });
    const icon = screen.getByRole('button', { name: 'What is Smoke tests?' });
    // The icon is a sibling of the link, never inside it.
    expect(link.contains(icon)).toBe(false);

    await user.click(icon);
    expect(onNavigate).not.toHaveBeenCalled();
    expect(screen.getByRole('tooltip')).toHaveTextContent(hubTabHint('/validation/smoke-tests')!);

    await user.click(link);
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it('renders a plain link when there is no hint for the path', () => {
    render(<HubTabChip href="/nowhere" label="Nowhere" />);
    expect(screen.getByRole('link', { name: 'Nowhere' })).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('hub tab hint copy', () => {
  it('has no em or en dashes and stays short', () => {
    for (const [path, text] of Object.entries(HUB_TAB_HINTS)) {
      expect(text, path).not.toMatch(/[–—]/);
      expect(text.split(/\s+/).length, path).toBeLessThanOrEqual(20);
    }
  });
});
