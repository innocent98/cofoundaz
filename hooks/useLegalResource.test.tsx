import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useLegalResource } from './useLegalResource';

describe('useLegalResource', () => {
  it('a reload held from before a filter change refetches with the current filter', async () => {
    const all = vi.fn(async () => ['mark', 'patent']);
    const patents = vi.fn(async () => ['patent']);
    const { result, rerender } = renderHook(({ load }) => useLegalResource(load), { initialProps: { load: all } });
    await waitFor(() => expect(result.current.data).toEqual(['mark', 'patent']));
    // A save's onSaved closure captured this reload before the user changed the filter.
    const staleReload = result.current.reload;
    rerender({ load: patents });
    await waitFor(() => expect(result.current.data).toEqual(['patent']));
    all.mockClear();
    await act(() => staleReload());
    expect(all).not.toHaveBeenCalled();
    expect(result.current.data).toEqual(['patent']);
  });

  it('keeps reload stable across renders', async () => {
    const load = vi.fn(async () => [1]);
    const { result, rerender } = renderHook(({ l }) => useLegalResource(l), { initialProps: { l: load } });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    const first = result.current.reload;
    rerender({ l: vi.fn(async () => [2]) });
    expect(result.current.reload).toBe(first);
  });
});
