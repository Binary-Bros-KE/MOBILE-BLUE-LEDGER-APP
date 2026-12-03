"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AtSign, Loader2, MessageSquare, Send, X } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { Colleague, OrderComment } from "@/lib/types";

function when(iso: string): string {
  return new Date(iso).toLocaleString("en-KE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

/**
 * Comments on a Customer Order Request (SERVER order-request-comment-service.ts): anyone who can open
 * the order talks it through here. "@" tags any colleague, who is told and can then open this order.
 * Comments stay as written (no edit or delete), so the thread is a record.
 */
export function OrderCommentsSection({ orderId }: { orderId: string }) {
  const [comments, setComments] = useState<OrderComment[] | null>(null);
  const [colleagues, setColleagues] = useState<Colleague[] | null>(null);
  const [body, setBody] = useState("");
  const [tagged, setTagged] = useState<Colleague[]>([]);
  const [picking, setPicking] = useState(false);
  const [search, setSearch] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const commentId = useRef(crypto.randomUUID());

  useEffect(() => {
    api
      .listOrderComments(orderId)
      .then(setComments)
      .catch(() => setComments([]));
  }, [orderId]);

  const choices = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (colleagues ?? []).filter((c) => !tagged.some((t) => t.id === c.id) && (!term || c.name.toLowerCase().includes(term)));
  }, [colleagues, tagged, search]);

  function openPicker(): void {
    setPicking(true);
    if (!colleagues) {
      api
        .listColleagues()
        .then(setColleagues)
        .catch(() => setColleagues([]));
    }
  }

  async function send(): Promise<void> {
    if (!body.trim()) return setError("Write a comment.");
    setSending(true);
    setError(null);
    try {
      setComments(await api.addOrderComment(orderId, { id: commentId.current, body: body.trim(), mentionedIds: tagged.map((t) => t.id) }));
      commentId.current = crypto.randomUUID();
      setBody("");
      setTagged([]);
      setPicking(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not send your comment.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-2 rounded-lg border border-navy/10 p-3">
      <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-navy/60 uppercase">
        <MessageSquare className="size-3.5" aria-hidden="true" />
        Comments{comments && comments.length > 0 ? ` (${comments.length})` : ""}
      </p>

      {comments === null && <p className="text-xs text-navy/40">Loading…</p>}
      {comments?.length === 0 && <p className="text-xs text-navy/40">No comments yet. Ask a question or tag a colleague to help.</p>}
      <div className="space-y-2">
        {comments?.map((comment) => (
          <div key={comment.id} className="rounded-lg bg-cream-dark/60 px-3 py-2">
            <p className="text-[11px] font-bold text-navy">
              {comment.authorName} <span className="font-semibold text-navy/40">· {when(comment.createdAt)}</span>
            </p>
            <p className="whitespace-pre-wrap text-sm text-navy" data-no-relabel>
              {comment.body}
            </p>
            {comment.mentioned.length > 0 && (
              <p className="mt-1 text-[11px] font-semibold text-blue">{comment.mentioned.map((m) => `@${m.name}`).join(" ")}</p>
            )}
          </div>
        ))}
      </div>

      {tagged.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {tagged.map((person) => (
            <span key={person.id} className="flex items-center gap-1 rounded-full bg-blue/10 px-2 py-0.5 text-[11px] font-bold text-blue">
              @{person.name}
              <button type="button" aria-label={`Remove ${person.name}`} onClick={() => setTagged((prev) => prev.filter((p) => p.id !== person.id))}>
                <X className="size-3" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}

      {picking && (
        <div className="rounded-lg border border-navy/15 bg-white">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Find a colleague…"
            className="w-full border-b border-navy/10 px-3 py-2 text-sm text-navy focus:outline-none"
          />
          <div className="max-h-40 overflow-y-auto">
            {colleagues === null && <p className="px-3 py-2 text-xs text-navy/40">Loading…</p>}
            {choices.map((person) => (
              <button
                key={person.id}
                type="button"
                onClick={() => {
                  setTagged((prev) => [...prev, person]);
                  setSearch("");
                }}
                className="block w-full px-3 py-2 text-left text-sm text-navy hover:bg-cream-dark"
              >
                {person.name} {person.roleName && <span className="text-xs text-navy/40">· {person.roleName}</span>}
              </button>
            ))}
          </div>
        </div>
      )}

      {error && <p className="rounded border border-red/30 bg-red/10 px-3 py-2 text-xs font-semibold text-red">{error}</p>}
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={2}
        placeholder="Write a comment…"
        className="w-full rounded-lg border border-navy/15 px-3 py-2 text-sm text-navy focus:border-blue focus:outline-none"
      />
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => (picking ? setPicking(false) : openPicker())}
          className="flex items-center justify-center gap-1.5 rounded-lg border border-navy/15 px-3 py-2 text-xs font-bold text-navy"
        >
          <AtSign className="size-3.5" aria-hidden="true" />
          Tag
        </button>
        <button
          type="button"
          disabled={sending || !body.trim()}
          onClick={() => void send()}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue py-2 text-xs font-bold text-white disabled:opacity-50"
        >
          {sending ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Send className="size-3.5" aria-hidden="true" />}
          Send
        </button>
      </div>
    </div>
  );
}
