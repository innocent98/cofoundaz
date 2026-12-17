'use client';

import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { CircleHelp } from 'lucide-react';
import { hubTabHint } from '@/lib/hub-tab-hints';

/** Gap between the icon and the tooltip, and the minimum gap to the viewport edge (px). */
const GAP = 8;

const noopSubscribe = () => () => {};

type HubTabHintProps = {
  /** The tab's visible label, used in the button's accessible name. */
  label: string;
  /** The plain-English sentence shown in the tooltip. */
  hint: string;
  className?: string;
};

/**
 * A small help icon that explains what a hub tab is for.
 *
 * - Mouse: shows while the pointer is over the icon, hides when it leaves.
 * - Keyboard: shows on focus, hides on blur or Escape.
 * - Touch: a tap toggles it; a tap outside or Escape closes it.
 * - Clicking the icon never triggers the tab's link.
 *
 * The tooltip is portalled to <body> with fixed positioning, so the
 * horizontally scrolling tab row cannot clip it, and it is clamped inside the viewport.
 */
export function HubTabHint({ label, hint, className = '' }: HubTabHintProps) {
  const tooltipId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const lastPointerType = useRef<string | null>(null);
  const [open, setOpen] = useState(false);
  // True only on the client (the portal needs document.body); false during SSR.
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);

  const close = useCallback(() => setOpen(false), []);

  // Place the tooltip below the icon (above it when there is no room), clamped to the viewport.
  // Written straight to the DOM node, so it is in place before the browser paints.
  useLayoutEffect(() => {
    if (!open) return;
    const button = buttonRef.current;
    const tip = tooltipRef.current;
    if (!button || !tip) return;
    const r = button.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const left = Math.min(Math.max(r.left + r.width / 2 - w / 2, GAP), Math.max(GAP, vw - w - GAP));
    let top = r.bottom + GAP;
    if (top + h > vh - GAP && r.top - h - GAP >= GAP) top = r.top - h - GAP;
    tip.style.top = `${top}px`;
    tip.style.left = `${left}px`;
  }, [open]);

  // While open: Escape and a tap or click outside close it; scrolling or resizing closes it
  // too, so it never floats away from its tab.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (t && (buttonRef.current?.contains(t) || tooltipRef.current?.contains(t))) return;
      close();
    };
    // Only a scroll that moves the icon (the page or the tab row) closes it; an unrelated
    // scroller elsewhere on the page must not.
    const onScroll = (e: Event) => {
      const t = e.target;
      if (t === document || (t instanceof Node && buttonRef.current && t.contains(buttonRef.current))) close();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open, close]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={`What is ${label}?`}
        aria-describedby={mounted ? tooltipId : undefined}
        aria-expanded={open}
        data-hub-tab-hint=""
        // A 16px icon with a 44px invisible hit area (the ::after box), so touch targets
        // meet 44px without making the chip itself bigger.
        className={`relative inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500 after:absolute after:-inset-[14px] after:content-[''] ${className}`}
        onPointerDown={(e) => {
          lastPointerType.current = e.pointerType || 'mouse';
        }}
        onPointerEnter={(e) => {
          if (e.pointerType !== 'touch' && e.pointerType !== 'pen') setOpen(true);
        }}
        onPointerLeave={(e) => {
          if (e.pointerType !== 'touch' && e.pointerType !== 'pen') setOpen(false);
        }}
        onFocus={() => {
          // A tap focuses the button before its click; let the click decide (toggle).
          if (lastPointerType.current) return;
          setOpen(true);
        }}
        onBlur={() => {
          lastPointerType.current = null;
          setOpen(false);
        }}
        onClick={(e) => {
          // Never let the click reach the tab's link.
          e.preventDefault();
          e.stopPropagation();
          const type = lastPointerType.current;
          lastPointerType.current = null;
          if (type === 'mouse') setOpen(true);
          else setOpen((v) => !v); // touch, pen, or keyboard Enter / Space
        }}
      >
        <CircleHelp aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2} />
      </button>
      {mounted &&
        createPortal(
          <div
            ref={tooltipRef}
            id={tooltipId}
            role="tooltip"
            hidden={!open}
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              maxWidth: 'min(260px, calc(100vw - 16px))',
            }}
            className="z-[70] w-max rounded-card bg-brand-rail-ink px-3 py-2 text-xs font-medium leading-snug text-white shadow-raised whitespace-normal pointer-events-none"
          >
            {hint}
          </div>,
          document.body,
        )}
    </>
  );
}

type HubTabChipProps = Omit<React.ComponentProps<typeof Link>, 'children' | 'href' | 'onSelect'> & {
  href: string;
  /** The tab's visible label. */
  label: string;
  /** Override the hint copy; defaults to the entry for `href` in lib/hub-tab-hints.ts. */
  hint?: string;
  /**
   * For hubs whose tabs are buttons that call router.push (Sales, Assessment): render a
   * <button> calling this instead of a <Link>, keeping their existing behaviour.
   */
  onSelect?: () => void;
  /** Extra right padding on the tab so the icon sits inside the chip. */
  hintPad?: string;
  /** Classes for the wrapper (e.g. `flex` when the tab is `block`). */
  wrapperClassName?: string;
  /** Classes for the icon button (e.g. its right offset). */
  hintClassName?: string;
};

/**
 * A hub sub-tab chip: the tab's own <Link> (or button), its styling unchanged apart from
 * extra right padding, plus a HubTabHint icon drawn inside the chip's right edge. The icon
 * is a sibling of the tab, never nested in it, so there is no interactive content inside
 * an <a> or <button>. With no hint for `href`, it renders the plain tab.
 */
export function HubTabChip({
  href,
  label,
  hint,
  onSelect,
  hintPad = '2.5rem',
  wrapperClassName = 'inline-flex',
  hintClassName = 'right-3',
  style,
  ...linkProps
}: HubTabChipProps) {
  const text = hint ?? hubTabHint(href);
  const tabStyle = text ? { ...style, paddingRight: hintPad } : style;
  const tab = onSelect ? (
    <button
      type="button"
      onClick={onSelect}
      style={tabStyle}
      className={linkProps.className}
      aria-current={linkProps['aria-current']}
    >
      {label}
    </button>
  ) : (
    <Link href={href} style={tabStyle} {...linkProps}>
      {label}
    </Link>
  );
  if (!text) return tab;
  return (
    <span className={`relative shrink-0 items-center ${wrapperClassName}`}>
      {tab}
      <HubTabHint
        label={label}
        hint={text}
        className={`absolute! top-1/2 -translate-y-1/2 ${hintClassName}`}
      />
    </span>
  );
}
