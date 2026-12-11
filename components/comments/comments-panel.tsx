"use client";

import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { CommentComposer } from "./comment-composer";
import { useComments } from "./comments-provider";
import { CommentThread, groupThreads, ThreadFilter } from "./thread";

// Re-render relative times periodically.
function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

const EMPTY_FILTERED = {
  open: "No open comments. Select text in the page to comment on it.",
  resolved: "No resolved comments yet.",
  all: "No comments yet.",
} as const;

export function CommentsPanel() {
  const {
    comments,
    openCount,
    panelOpen,
    setPanelOpen,
    filter,
    setFilter,
    activeId,
    selectThread,
  } = useComments();
  const now = useNow(30_000);

  const threads = useMemo(() => groupThreads(comments), [comments]);
  const counts = useMemo(
    () => ({ open: openCount, resolved: threads.length - openCount }),
    [openCount, threads.length],
  );
  const visible = useMemo(
    () =>
      filter === "all"
        ? threads
        : threads.filter((t) => t.comment.resolved === (filter === "resolved")),
    [threads, filter],
  );

  return (
    <aside
      id="comments-panel"
      aria-label="Comments"
      className={cn(
        "flex h-[45%] shrink-0 flex-col border-t bg-background md:h-auto md:w-[360px] md:border-l md:border-t-0",
        !panelOpen && "hidden",
      )}
    >
      <div className="flex h-11 shrink-0 items-center gap-2 border-b pl-3 pr-1">
        <h2 className="sr-only shrink-0 text-sm font-semibold sm:not-sr-only">
          Comments
        </h2>
        <ThreadFilter
          value={filter}
          onChange={setFilter}
          counts={counts}
          className="min-w-0 flex-1"
        />
        <Button
          variant="ghost"
          size="icon"
          className="shrink-0"
          aria-label="Hide comments"
          onClick={() => setPanelOpen(false)}
        >
          <X />
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {threads.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-muted-foreground">
            No comments yet. Select text in the page to comment on it, or leave
            a note below.
          </p>
        ) : visible.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-muted-foreground">
            {EMPTY_FILTERED[filter]}
          </p>
        ) : (
          <div className="flex flex-col divide-y">
            {visible.map((thread) => (
              <CommentThread
                key={thread.comment.id}
                thread={thread}
                now={now}
                active={thread.comment.id === activeId}
                onSelect={selectThread}
              />
            ))}
          </div>
        )}
      </div>

      <div className="shrink-0 border-t p-3">
        <CommentComposer />
      </div>
    </aside>
  );
}
