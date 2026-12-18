'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiError, formatApiErrorMessage } from '@/lib/api/client';
import {
  createRetro,
  deleteRetro,
  dismissRetroOffer,
  getRetroOffers,
  isJournalNotConfigured,
  listRetros,
  updateRetro,
  type JournalRetro,
  type RetroAnswers,
  type RetroOffer,
} from '@/lib/api/journal';

export type RetroResult = { ok: true; retro: JournalRetro } | { ok: false; error: string };

export interface UseJournalRetrosReturn {
  offers: RetroOffer[];
  retros: JournalRetro[];
  loading: boolean;
  loaded: boolean;
  error: string | null;
  reload: () => Promise<void>;
  dismissOffer: (milestoneId: string) => Promise<{ ok: boolean; error?: string }>;
  create: (milestoneId: string, answers: RetroAnswers) => Promise<RetroResult>;
  update: (id: string, answers: RetroAnswers) => Promise<RetroResult>;
  remove: (id: string) => Promise<{ ok: boolean; error?: string }>;
}

function describeError(err: unknown, fallback: string): string {
  if (isJournalNotConfigured(err)) return 'Journal storage is temporarily unavailable.';
  if (err instanceof ApiError && err.status === 423) return 'Your journal is locked.';
  return formatApiErrorMessage(err, fallback);
}

/** Offers and retros for the Retros tab and the Today offer line. Loads once `enabled` turns true (unlocked founder). */
export function useJournalRetros(enabled: boolean): UseJournalRetrosReturn {
  const [offers, setOffers] = useState<RetroOffer[]>([]);
  const [retros, setRetros] = useState<JournalRetro[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [o, r] = await Promise.all([getRetroOffers(), listRetros()]);
      setOffers(o);
      setRetros(r);
      setLoaded(true);
    } catch (err) {
      setError(describeError(err, 'Could not load retros.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    queueMicrotask(() => {
      void reload();
    });
  }, [enabled, reload]);

  const dismissOffer = async (milestoneId: string) => {
    try {
      await dismissRetroOffer(milestoneId);
      setOffers((prev) => prev.filter((o) => o.milestone_id !== milestoneId));
      return { ok: true };
    } catch (err) {
      return { ok: false, error: describeError(err, 'Could not dismiss this offer.') };
    }
  };

  const create = async (milestoneId: string, answers: RetroAnswers): Promise<RetroResult> => {
    try {
      const retro = await createRetro(milestoneId, answers);
      setRetros((prev) => [retro, ...prev.filter((r) => r.id !== retro.id)]);
      setOffers((prev) => prev.filter((o) => o.milestone_id !== milestoneId));
      return { ok: true, retro };
    } catch (err) {
      return { ok: false, error: describeError(err, 'Could not save this retro.') };
    }
  };

  const update = async (id: string, answers: RetroAnswers): Promise<RetroResult> => {
    try {
      const retro = await updateRetro(id, answers);
      setRetros((prev) => prev.map((r) => (r.id === id ? retro : r)));
      return { ok: true, retro };
    } catch (err) {
      return { ok: false, error: describeError(err, 'Could not save this retro.') };
    }
  };

  const remove = async (id: string) => {
    try {
      await deleteRetro(id);
      setRetros((prev) => prev.filter((r) => r.id !== id));
      // A deleted retro on a recent milestone is offered again by the API.
      void getRetroOffers().then(setOffers).catch(() => undefined);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: describeError(err, 'Could not delete this retro.') };
    }
  };

  return { offers, retros, loading, loaded, error, reload, dismissOffer, create, update, remove };
}
