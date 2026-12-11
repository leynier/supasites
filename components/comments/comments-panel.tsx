"use client";

import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { CommentComposer } from "./comment-composer";
import { CommentItem } from "./comment-item";
import { useComments } from "./comments-provider";
import type { PageComment } from "./types";

// Re-render relative times periodically.
function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function CommentsPanel() {
  const { comments, openCount, panelOpen, setPanelOpen } = useComments();
  const now = useNow(30_000);

  const { open, resolved } = useMemo(() => {
    const open: PageComment[] = [];
    const resolved: PageComment[] = [];
    for (const comment of comments) {
      (comment.resolved ? resolved : open).push(comment);
    }
    return { open, resolved };
  }, [comments]);

  return (
    <aside
      id="comments-panel"
      aria-label="Comments"
      className={cn(
        "flex h-[45%] shrink-0 flex-col border-t bg-background md:h-auto md:w-[360px] md:border-l md:border-t-0",
        !panelOpen && "hidden",
      )}
    >
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b pl-3 pr-1">
        <h2 className="text-sm font-semibold">
          Comments{" "}
          <span className="font-normal text-muted-foreground">
            {openCount} open
          </span>
        </h2>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Hide comments"
          onClick={() => setPanelOpen(false)}
        >
          <X />
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {comments.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-muted-foreground">
            No comments yet. Be the first to leave feedback.
          </p>
        ) : (
          <>
            {open.length > 0 ? (
              <ul className="flex flex-col divide-y">
                {open.map((comment) => (
                  <CommentItem key={comment.id} comment={comment} now={now} />
                ))}
              </ul>
            ) : (
              <p className="px-6 py-6 text-center text-sm text-muted-foreground">
                All comments are resolved.
              </p>
            )}
            {resolved.length > 0 ? (
              <section aria-label="Resolved comments">
                <h3 className="border-y bg-muted/50 px-3 py-1.5 text-xs font-medium text-muted-foreground">
                  Resolved ({resolved.length})
                </h3>
                <ul className="flex flex-col divide-y">
                  {resolved.map((comment) => (
                    <CommentItem key={comment.id} comment={comment} now={now} />
                  ))}
                </ul>
              </section>
            ) : null}
          </>
        )}
      </div>

      <div className="shrink-0 border-t p-3">
        <CommentComposer />
      </div>
    </aside>
  );
}
