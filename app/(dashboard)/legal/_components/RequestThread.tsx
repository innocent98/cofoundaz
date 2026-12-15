"use client";

import React, { useCallback, useState } from "react";
import { REQUEST_COMMENT_MAX, addRequestComment, listRequestComments, toLegalError, type RequestComment } from "@/lib/api/legal";
import { useLegalResource } from "@/hooks/useLegalResource";
import { formatTimestamp } from "@/lib/legal-format";
import { ErrorBlock, FormError, SkeletonRows, darkBtn, inputCls } from "./ui";

/**
 * One thread per request. `open` is false once the request is cancelled: the thread stays
 * readable but takes no new comments. `onPosted` lets the page refetch the request, because the
 * advisor's first comment moves it to in review and the response does not say so.
 */
export function RequestThread({
  requestId,
  open,
  onPosted,
  onGone,
}: {
  requestId: string;
  open: boolean;
  onPosted: () => Promise<void>;
  onGone: () => Promise<void>;
}) {
  const load = useCallback(async () => {
    try {
      return await listRequestComments(requestId);
    } catch (err) {
      if (toLegalError(err).notFound) {
        void onGone();
        return [] as RequestComment[];
      }
      throw err;
    }
  }, [requestId, onGone]);
  const resource = useLegalResource(load);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const post = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = body.trim();
    if (busy) return;
    if (!text) return setError("Write a comment first.");
    setBusy(true);
    setError(null);
    try {
      await addRequestComment(requestId, text);
      setBody("");
      await Promise.all([resource.reload(), onPosted()]);
    } catch (err) {
      const le = toLegalError(err, "Couldn't post that comment. Try again.");
      if (le.notFound) return void onGone();
      setError(le.message);
      // A cancel landed first: show the request as it now is.
      if (le.code === "REQUEST_CANCELLED") void onPosted();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="request-thread-title" className="bg-white rounded-modal border border-neutral-200/90 shadow-card p-5 md:p-6 space-y-4">
      <h2 id="request-thread-title" className="text-lg font-display font-bold text-neutral-900">
        Comments
      </h2>
      {resource.status === "loading" ? (
        <SkeletonRows rows={2} label="Loading comments" />
      ) : resource.status !== "ready" || resource.data === null ? (
        <ErrorBlock message={resource.error ?? "Couldn't load the comments. Try again."} onRetry={() => void resource.reload()} />
      ) : resource.data.length === 0 ? (
        <p className="text-sm text-neutral-500">No comments yet.{open ? " Start the conversation below." : ""}</p>
      ) : (
        <ul className="space-y-4" aria-label="Comments">
          {resource.data.map((c) => (
            <li key={c.id} className={`rounded-input border px-4 py-3 ${c.is_mine ? "bg-accent-100/50 border-accent-200" : "bg-neutral-50 border-neutral-200"}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs text-neutral-500">
                <span className="font-semibold text-neutral-800">{c.is_mine ? "You" : c.author.name}</span>
                <time dateTime={c.created_at}>{formatTimestamp(c.created_at)}</time>
              </div>
              {c.removed_by_moderation ? (
                <p className="mt-1 text-sm italic text-neutral-500">This comment was removed.</p>
              ) : (
                <p className="mt-1 text-sm text-neutral-800 whitespace-pre-wrap break-words">{c.body}</p>
              )}
            </li>
          ))}
        </ul>
      )}

      {open ? (
        <form onSubmit={(e) => void post(e)} className="space-y-3" noValidate>
          <FormError message={error} />
          <label htmlFor="request-comment" className="sr-only">
            Add a comment
          </label>
          <textarea
            id="request-comment"
            value={body}
            maxLength={REQUEST_COMMENT_MAX}
            onChange={(e) => setBody(e.target.value)}
            rows={3}
            placeholder="Add a comment"
            className={inputCls}
          />
          <div className="flex justify-end">
            <button type="submit" className={darkBtn} disabled={busy}>
              {busy ? "Posting" : "Post comment"}
            </button>
          </div>
        </form>
      ) : (
        <p className="text-sm text-neutral-500">This request was cancelled, so it can&apos;t take new comments.</p>
      )}
    </section>
  );
}
