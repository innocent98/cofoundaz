import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React, { useState } from 'react';
import { useDialogFocus } from './useDialogFocus';

function Dialog({ name, onEscape }: { name: string; onEscape?: () => void }) {
  const ref = useDialogFocus(true, onEscape);
  return (
    <div role="dialog" aria-label={name} ref={ref}>
      <button>{name} first</button>
      <input aria-label={`${name} field`} />
      <button>{name} last</button>
      <button disabled>{name} disabled</button>
    </div>
  );
}

function Harness({ onEscape }: { onEscape?: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useDialogFocus(open, onEscape ?? (() => setOpen(false)));
  return (
    <>
      <button onClick={() => setOpen(true)}>Open</button>
      {open && (
        <div role="dialog" aria-label="d" ref={ref}>
          <button>one</button>
          <button>two</button>
        </div>
      )}
    </>
  );
}

describe('useDialogFocus', () => {
  it('focuses the first control on open and wraps Tab and Shift+Tab', () => {
    render(<Dialog name="A" />);
    const first = screen.getByText('A first');
    const last = screen.getByText('A last');
    expect(document.activeElement).toBe(first);
    last.focus();
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it('prefers the first form field over a leading Close button', () => {
    function WithForm() {
      const ref = useDialogFocus(true);
      return (
        <div ref={ref}>
          <button aria-label="Close dialog">x</button>
          <form>
            <textarea aria-label="Reason" />
          </form>
        </div>
      );
    }
    render(<WithForm />);
    expect(document.activeElement).toBe(screen.getByLabelText('Reason'));
  });

  it('keeps focus that the dialog already placed inside itself', () => {
    function Pre() {
      const ref = useDialogFocus(true);
      React.useEffect(() => {
        document.getElementById('f2')?.focus();
      }, []);
      return (
        <div ref={ref}>
          <button id="f1">1</button>
          <input id="f2" />
        </div>
      );
    }
    render(<Pre />);
    expect(document.activeElement?.id).toBe('f2');
  });

  it('calls onEscape on Escape, and does nothing when none is given', () => {
    const esc = vi.fn();
    const { unmount } = render(<Dialog name="A" onEscape={esc} />);
    fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' });
    expect(esc).toHaveBeenCalledTimes(1);
    unmount();
    const { container } = render(<Dialog name="B" />);
    fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' });
    expect(container).toBeInTheDocument();
  });

  it('returns focus to the opener when the dialog closes', () => {
    render(<Harness />);
    const opener = screen.getByText('Open');
    opener.focus();
    fireEvent.click(opener);
    expect(document.activeElement).toBe(screen.getByText('one'));
    fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('only the top dialog reacts when one opens over another', () => {
    const outer = vi.fn();
    const inner = vi.fn();
    render(
      <>
        <Dialog name="Outer" onEscape={outer} />
        <Dialog name="Inner" onEscape={inner} />
      </>,
    );
    fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' });
    expect(inner).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();
  });
});
