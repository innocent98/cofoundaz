import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { RangePicker } from './metric';
import { DEFAULT_RANGE } from '@/lib/analytics-format';

describe('RangePicker (D6)', () => {
  it('wraps the period pills instead of scrolling them sideways', () => {
    render(<RangePicker value={DEFAULT_RANGE} onChange={vi.fn()} idPrefix="t" />);
    const group = screen.getByRole('group', { name: 'Period' });
    expect(group.className).toContain('flex-wrap');
    expect(group.className).not.toContain('overflow-x');
    for (const name of ['This month', 'Last month', 'Custom']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
  });
});
