import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/api/client';
import { apiErrorInfo } from '@/lib/api/api-error';
import {
  cancelReply,
  getConversation,
  postMessage,
  regenerateReply,
  sendFeedback,
  type ChatMessage,
} from '@/lib/api/aiChat';
import { ideaBriefApi, type IdeaAreaKey } from '@/lib/api/idea-brief';
import { isGeneratingTurn, POLL_MS, TIMEOUT_MS } from './useAICoFounder';

/**
 * The Idea Coach chat (guide §9-10). The same AI chat endpoints as the AI Co-Founder
 * (post 202, poll the conversation, Cancel, Regenerate); only STARTING is new:
 * `POST /idea-brief/coach` returns the caller's conversation (200) or a new one
 * with the fixed opener (201). After every reply that leaves `generating`, the
 * brief may have changed, so `onReplySettled` tells the page to re-read it.
 */

export const COACH_REPLY_FAILED_COPY = "Couldn't reach the Idea Coach. Try again.";

function coachErrorMessage(err: unknown): string {
  const info = apiErrorInfo(err, "Couldn't send your message. Try again.");
  if (info.status === 403) return 'The Idea Coach is for founders and team members.';
  if (info.status === 404) return 'That coach conversation is no longer available. Reload the page.';
  if (info.status === 409) return info.message || 'The coach is still replying. Try again in a moment.';
  if (info.status === 422) return info.fieldErrors[0]?.message ?? info.message;
  if (info.status === 429) return info.message || 'Too many messages. Wait a moment, then try again.';
  return info.message;
}

export function useIdeaCoach({ enabled, onReplySettled }: { enabled: boolean; onReplySettled?: () => void }) {
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runRef = useRef(0);
  const sendingRef = useRef(false);
  const localIdRef = useRef(0);
  const settledRef = useRef(onReplySettled);
  useEffect(() => {
    settledRef.current = onReplySettled;
  });
  useEffect(
    () => () => {
      runRef.current += 1;
    },
    [],
  );

  const isGenerating = isGeneratingTurn(messages[messages.length - 1]);

  const poll = useCallback(async (id: string, run: number) => {
    const deadline = Date.now() + TIMEOUT_MS;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      if (run !== runRef.current) return;
      try {
        const conv = await getConversation(id);
        if (run !== runRef.current) return;
        if (!isGeneratingTurn(conv.messages[conv.messages.length - 1])) {
          setMessages(conv.messages);
          setError(null);
          settledRef.current?.();
          return;
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) break;
      }
    }
    if (run !== runRef.current) return;
    setError(COACH_REPLY_FAILED_COPY);
    setMessages((prev) =>
      prev.map((m, i) => (i === prev.length - 1 && isGeneratingTurn(m) ? { ...m, status: 'failed' } : m)),
    );
  }, []);

  const start = useCallback(async () => {
    setStarting(true);
    setStartError(null);
    try {
      const conv = await ideaBriefApi.startCoach();
      setConversationId(conv.id);
      setMessages(conv.messages);
      // Resumed mid-reply (e.g. the page reloaded while the coach was answering): keep waiting on it.
      if (isGeneratingTurn(conv.messages[conv.messages.length - 1])) void poll(conv.id, ++runRef.current);
    } catch (err) {
      setStartError(coachErrorMessage(err));
    } finally {
      setStarting(false);
    }
  }, [poll]);

  useEffect(() => {
    if (!enabled) return;
    queueMicrotask(() => {
      void start();
    });
  }, [enabled, start]);

  /** Resolves true once accepted (the reply is then polled), false if refused so the caller keeps the draft. */
  const send = useCallback(
    async (content: string, focus?: IdeaAreaKey | null): Promise<boolean> => {
      const text = content.trim();
      if (!text || !conversationId || isGenerating || sendingRef.current) return false;
      sendingRef.current = true;
      setError(null);
      const run = ++runRef.current;
      const n = ++localIdRef.current;
      const now = new Date().toISOString();
      const before = messages;
      const pending: ChatMessage = { id: `local-assistant-${n}`, role: 'assistant', status: 'generating', content: '', created_at: now };
      setMessages([...before, { id: `local-user-${n}`, role: 'user', status: 'ready', content: text, created_at: now }, pending]);
      try {
        const turn = await postMessage(conversationId, text, focus ?? null);
        if (run !== runRef.current) return true;
        setMessages((prev) => prev.map((m) => (m.id === pending.id ? turn : m)));
        void poll(conversationId, run);
        return true;
      } catch (err) {
        if (run === runRef.current) {
          setMessages(before);
          setError(coachErrorMessage(err));
        }
        return false;
      } finally {
        sendingRef.current = false;
      }
    },
    [conversationId, isGenerating, messages, poll],
  );

  const cancel = useCallback(async () => {
    const last = messages[messages.length - 1];
    if (!conversationId || !isGeneratingTurn(last) || last.id.startsWith('local-')) return;
    runRef.current += 1;
    try {
      const turn = await cancelReply(conversationId, last.id);
      setMessages((prev) => prev.map((m) => (m.id === turn.id ? turn : m)));
    } catch (err) {
      // 409: it finished first. Re-read the thread either way.
      if (!(err instanceof ApiError && err.status === 409)) setError(coachErrorMessage(err));
      try {
        const conv = await getConversation(conversationId);
        setMessages(conv.messages);
      } catch {
        /* keep what we have */
      }
    }
    settledRef.current?.();
  }, [conversationId, messages]);

  const regenerate = useCallback(
    async (messageId: string) => {
      if (!conversationId || isGenerating) return;
      setError(null);
      const run = ++runRef.current;
      try {
        const turn = await regenerateReply(conversationId, messageId);
        if (run !== runRef.current) return;
        setMessages((prev) => prev.map((m) => (m.id === messageId ? turn : m)));
        void poll(conversationId, run);
      } catch (err) {
        setError(coachErrorMessage(err));
      }
    },
    [conversationId, isGenerating, poll],
  );

  const feedback = useCallback(async (messageId: string, rating: 'up' | 'down') => {
    try {
      const updated = await sendFeedback(messageId, rating);
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    } catch (err) {
      setError(coachErrorMessage(err));
    }
  }, []);

  return { conversationId, messages, starting, startError, error, isGenerating, start, send, cancel, regenerate, feedback };
}
