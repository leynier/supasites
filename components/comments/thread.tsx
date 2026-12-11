"use client";

import { useRef, useState } from "react";
import { Check, Reply, RotateCcw, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

import { AnchorQuote } from "./badges";
import { useComments } from "./comments-provider";
import {
  canManageComment,
  CommentAvatar,
  CommentBody,
  CommentMeta,
  DeleteCommentDialog,
  ThreadReplyItem,
  useCommentMutations,
} from "./thread-comment";
import { ThreadReplyBox } from "./thread-reply-box";
import {
  isThreadFilterValue,
  quotableAnchor,
  type Thread,
  type ThreadFilterValue,
} from "./thread-utils";
import type { PageComment } from "./types";

// Pure helpers live in thread-utils.ts so server code can import them from there.
export {
  countThreads,
  filterThreads,
  groupThreads,
  THREAD_FILTER_VALUES,
} from "./thread-utils";
export type { Thread, ThreadFilterValue } from "./thread-utils";

type ThreadFilterProps = {
  value: ThreadFilterValue;
  onChange: (value: ThreadFilterValue) => void;
  counts: { open: number; resolved: number };
  className?: string;
};

/** Segmented control: Open (n) / Resolved (n) / All. */
export function ThreadFilter({
  value,
  onChange,
  counts,
  className,
}: ThreadFilterProps) {
  return (
    <Tabs
      value={value}
      onValueChange={(next) => {
        if (isThreadFilterValue(next)) onChange(next);
      }}
      className={className}
    >
      <TabsList aria-label="Filter comments" className="h-8 w-full">
        <TabsTrigger value="open" className="flex-1 gap-1 px-2 text-xs">
          Open <span className="tabular-nums">({counts.open})</span>
        </TabsTrigger>
        <TabsTrigger value="resolved" className="flex-1 gap-1 px-2 text-xs">
          Resolved <span className="tabular-nums">({counts.resolved})</span>
        </TabsTrigger>
        <TabsTrigger value="all" className="flex-1 px-2 text-xs">
          All
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );
}

// Clicks on these (inside the card) never select the thread.
const INTERACTIVE_SELECTOR =
  "a, button, input, textarea, select, label, form, [role='button']";

type CommentThreadProps = {
  thread: Thread;
  now: number;
  /** Highlights the thread (e.g. its passage was clicked in the page). */
  active?: boolean;
  /** Called with the top-level comment when the card or its quote is clicked. */
  onSelect?: (comment: PageComment) => void;
  className?: string;
};

/** A top-level comment with its replies, actions and reply box. */
export function CommentThread({
  thread,
  now,
  active = false,
  onSelect,
  className,
}: CommentThreadProps) {
  const { comment, replies } = thread;
  const { currentUser, pageOwnerId } = useComments();
  const { isPending, toggleResolved, deleteComment } = useCommentMutations(
    comment,
    replies,
  );
  const [replying, setReplying] = useState(false);
  const replyButtonRef = useRef<HTMLButtonElement>(null);

  const canManage = canManageComment(comment, currentUser, pageOwnerId);
  const anchor = quotableAnchor(comment.anchor);
  const replyBoxId = `reply-box-${comment.id}`;

  function handleCardClick(event: React.MouseEvent<HTMLElement>) {
    if (!onSelect) return;
    const target = event.target;
    // React bubbles clicks from portals (the delete dialog): ignore those.
    if (!(target instanceof Element) || !event.currentTarget.contains(target)) {
      return;
    }
    const interactive = target.closest(INTERACTIVE_SELECTOR);
    if (interactive && event.currentTarget.contains(interactive)) return;
    // The reader is selecting text in the card, not selecting the thread.
    if (window.getSelection()?.isCollapsed === false) return;
    onSelect(comment);
  }

  function closeReply() {
    setReplying(false);
    replyButtonRef.current?.focus({ preventScroll: true });
  }

  const replyCount = replies.length;

  return (
    <article
      id={`comment-${comment.id}`}
      data-comment-id={comment.id}
      data-active={active ? "" : undefined}
      data-resolved={comment.resolved ? "" : undefined}
      aria-current={active ? "true" : undefined}
      aria-label={`Comment from ${comment.author_name}`}
      onClick={onSelect ? handleCardClick : undefined}
      className={cn(
        "flex gap-3 px-3 py-3 transition-colors",
        onSelect && "cursor-pointer hover:bg-muted/40",
        comment.resolved && "bg-muted/30",
        active && "bg-primary/5 ring-2 ring-inset ring-primary hover:bg-primary/5",
        className,
      )}
    >
      <CommentAvatar comment={comment} className="size-8" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <CommentMeta comment={comment} now={now} showVersion showResolved />
        {anchor ? (
          <AnchorQuote
            anchor={anchor}
            onClick={onSelect ? () => onSelect(comment) : undefined}
          />
        ) : null}
        <CommentBody
          comment={comment}
          className={cn(comment.resolved && "text-muted-foreground")}
        />

        {currentUser ? (
          <div className="-ml-2 flex flex-wrap items-center gap-1">
            <Button
              ref={replyButtonRef}
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              aria-expanded={replying}
              aria-controls={replying ? replyBoxId : undefined}
              onClick={() => setReplying((open) => !open)}
            >
              <Reply />
              Reply
            </Button>
            {canManage ? (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={toggleResolved}
                  disabled={isPending}
                >
                  {comment.resolved ? <RotateCcw /> : <Check />}
                  {comment.resolved ? "Reopen" : "Resolve"}
                </Button>
                <DeleteCommentDialog
                  title="Delete this comment?"
                  description={
                    replyCount > 0
                      ? `It is removed for everyone viewing this page, with its ${replyCount} ${replyCount === 1 ? "reply" : "replies"}. This cannot be undone.`
                      : "It is removed for everyone viewing this page. This cannot be undone."
                  }
                  onConfirm={deleteComment}
                >
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    disabled={isPending}
                  >
                    <Trash2 />
                    Delete
                  </Button>
                </DeleteCommentDialog>
              </>
            ) : null}
          </div>
        ) : null}

        {replyCount > 0 ? (
          <ol
            aria-label={`${replyCount} ${replyCount === 1 ? "reply" : "replies"}`}
            className="mt-1 flex flex-col gap-3 border-l-2 pl-3"
          >
            {replies.map((reply) => (
              <ThreadReplyItem key={reply.id} reply={reply} now={now} />
            ))}
          </ol>
        ) : null}

        {replying ? (
          <ThreadReplyBox
            id={replyBoxId}
            parent={comment}
            onClose={closeReply}
          />
        ) : null}
      </div>
    </article>
  );
}
