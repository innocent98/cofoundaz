import { useEffect, useRef } from 'react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Open dialogs, oldest first. Only the top one reacts to keys, so a dialog opened over another closes alone.
const openStack: symbol[] = [];

function focusables(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => !el.hasAttribute('hidden') && el.getAttribute('aria-hidden') !== 'true',
  );
}

/**
 * Modal focus management for staff-console dialogs. Attach the returned ref to the element that
 * carries `role="dialog"`.
 *
 * - Initial focus: if the dialog already put focus inside itself (an autofocused field) that stays;
 *   otherwise the first form field, else the first focusable control, else the dialog itself.
 * - Tab and Shift+Tab wrap inside the dialog.
 * - Escape calls `onEscape` when one is given. Pass nothing (or a no-op) while a request is in
 *   flight so the dialog cannot be dismissed mid-send.
 * - On close, focus returns to the control that opened the dialog, if it is still on the page.
 */
export function useDialogFocus(isOpen: boolean, onEscape?: () => void) {
  const containerRef = useRef<HTMLDivElement>(null);
  const escapeRef = useRef(onEscape);
  useEffect(() => {
    escapeRef.current = onEscape;
  });

  useEffect(() => {
    if (!isOpen) return;
    const container = containerRef.current;
    if (!container) return;

    const id = Symbol('dialog');
    openStack.push(id);
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    if (!container.contains(document.activeElement)) {
      const first =
        container.querySelector<HTMLElement>('form input:not([disabled]):not([type="hidden"]), form select:not([disabled]), form textarea:not([disabled])') ??
        focusables(container)[0];
      if (first) {
        first.focus();
      } else {
        if (!container.hasAttribute('tabindex')) container.setAttribute('tabindex', '-1');
        container.focus();
      }
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (openStack[openStack.length - 1] !== id) return;
      if (e.key === 'Escape') {
        if (escapeRef.current) {
          e.preventDefault();
          e.stopPropagation();
          escapeRef.current();
        }
        return;
      }
      if (e.key !== 'Tab') return;
      const items = focusables(container);
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !container.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !container.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      const at = openStack.indexOf(id);
      if (at >= 0) openStack.splice(at, 1);
      if (trigger && trigger.isConnected) trigger.focus();
    };
  }, [isOpen]);

  return containerRef;
}
