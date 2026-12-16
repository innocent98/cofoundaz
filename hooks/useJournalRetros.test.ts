import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { useJournalRetros } from './useJournalRetros';
import * as journalApi from '@/lib/api/journal';
import { ApiError } from '@/lib/api/client';

const offer = { milestone_id: 'ms-1', milestone_title: 'Validate demand', completed_at: 'x', prompt: 'Run a 5-minute retro on Validate demand?' };
const retro = {
  id: 'r-1',
  milestone_id: 'ms-1',
  milestone_title: 'Validate demand',
  created_at: 'a',
  updated_at: 'a',
  what_worked: 'w',
  what_didnt: '',
  what_change: '',
};

describe('useJournalRetros', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('does not load while disabled (locked or not a founder)', () => {
    const spy = vi.spyOn(journalApi, 'getRetroOffers').mockResolvedValue([]);
    renderHook(() => useJournalRetros(false));
    expect(spy).not.toHaveBeenCalled();
  });

  it('loads, and creating a retro removes its offer', async () => {
    vi.spyOn(journalApi, 'getRetroOffers').mockResolvedValue([offer]);
    vi.spyOn(journalApi, 'listRetros').mockResolvedValue([]);
    vi.spyOn(journalApi, 'createRetro').mockResolvedValue(retro);
    const { result } = renderHook(() => useJournalRetros(true));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.offers).toHaveLength(1);
    await act(async () => {
      await result.current.create('ms-1', { what_worked: 'w', what_didnt: '', what_change: '' });
    });
    expect(result.current.offers).toHaveLength(0);
    expect(result.current.retros).toEqual([retro]);
  });

  it('returns the server message on 409 and keeps state', async () => {
    vi.spyOn(journalApi, 'getRetroOffers').mockResolvedValue([offer]);
    vi.spyOn(journalApi, 'listRetros').mockResolvedValue([]);
    vi.spyOn(journalApi, 'createRetro').mockRejectedValue(
      new ApiError(409, 'Conflict', { error: { code: 'RETRO_EXISTS', message: 'You already ran a retro for this milestone.' } })
    );
    const { result } = renderHook(() => useJournalRetros(true));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    let res: Awaited<ReturnType<typeof result.current.create>> | undefined;
    await act(async () => {
      res = await result.current.create('ms-1', { what_worked: 'w', what_didnt: '', what_change: '' });
    });
    expect(res).toEqual({ ok: false, error: 'You already ran a retro for this milestone.' });
    expect(result.current.offers).toHaveLength(1);
  });

  it('maps JOURNAL_NOT_CONFIGURED to the storage message', async () => {
    vi.spyOn(journalApi, 'getRetroOffers').mockRejectedValue(
      new ApiError(500, 'Server Error', { error: { code: 'JOURNAL_NOT_CONFIGURED' } })
    );
    vi.spyOn(journalApi, 'listRetros').mockResolvedValue([]);
    const { result } = renderHook(() => useJournalRetros(true));
    await waitFor(() => expect(result.current.error).toBe('Journal storage is temporarily unavailable.'));
  });

  it('delete removes the retro and refreshes offers', async () => {
    const offers = vi.spyOn(journalApi, 'getRetroOffers').mockResolvedValue([]);
    vi.spyOn(journalApi, 'listRetros').mockResolvedValue([retro]);
    vi.spyOn(journalApi, 'deleteRetro').mockResolvedValue(undefined);
    const { result } = renderHook(() => useJournalRetros(true));
    await waitFor(() => expect(result.current.retros).toHaveLength(1));
    await act(async () => {
      await result.current.remove('r-1');
    });
    expect(result.current.retros).toHaveLength(0);
    expect(offers).toHaveBeenCalledTimes(2);
  });
});
