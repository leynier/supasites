"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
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

const MOBILE_QUERY = "(max-width: 767px)";

function subscribeToViewport(onChange: () => void) {
  const media = window.matchMedia(MOBILE_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function isMobileViewport() {
  return window.matchMedia(MOBILE_QUERY).matches;
}

function desktopSnapshot() {
  return false;
}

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
  const mobile = useSyncExternalStore(
    subscribeToViewport,
    isMobileViewport,
    desktopSnapshot,
  );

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

  const content = (
    <>
      <div
        className={cn(
          "flex h-11 shrink-0 items-center gap-2 border-b pl-3",
          mobile ? "pr-12" : "pr-1",
        )}
      >
        <h2 className="sr-only shrink-0 text-sm font-semibold sm:not-sr-only">
          Comments
        </h2>
        <ThreadFilter
          value={filter}
          onChange={setFilter}
          counts={counts}
          className="min-w-0 flex-1"
        />
        {!mobile ? (
          <Button
            variant="ghost"
            size="icon"
            className="shrink-0"
            aria-label="Hide comments"
            onClick={() => setPanelOpen(false)}
          >
            <X />
          </Button>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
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

      <div className="max-h-[calc(100%-2.75rem)] shrink-0 overflow-y-auto border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <CommentComposer />
      </div>
    </>
  );

  if (mobile) {
    return (
      <>
        {/* Reserve space so the sheet never covers the selected passage. */}
        {panelOpen ? (
          <div aria-hidden className="h-[min(48dvh,calc(100dvh-12rem))] shrink-0" />
        ) : null}
        <Sheet open={panelOpen} onOpenChange={setPanelOpen} modal={false}>
          <SheetContent
            id="comments-panel"
            side="bottom"
            className="flex h-[min(48dvh,calc(100dvh-12rem))] min-h-0 flex-col gap-0 overflow-hidden rounded-t-xl p-0"
            onOpenAutoFocus={(event) => event.preventDefault()}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              document
                .getElementById("comments-toggle")
                ?.focus({ preventScroll: true });
            }}
            onInteractOutside={(event) => event.preventDefault()}
          >
            <SheetTitle className="sr-only">Comments</SheetTitle>
            <SheetDescription className="sr-only">
              Review comments or select a passage in the page above to add feedback.
            </SheetDescription>
            {content}
          </SheetContent>
        </Sheet>
      </>
    );
  }

  return (
    <aside
      id="comments-panel"
      aria-label="Comments"
      className={cn(
        "flex h-[45%] min-h-0 w-full shrink-0 flex-col border-t bg-background md:h-auto md:w-[360px] md:border-l md:border-t-0",
        !panelOpen && "hidden",
      )}
    >
      {content}
    </aside>
  );
}
