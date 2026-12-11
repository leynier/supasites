"use client";

import { useTransition } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

import { AgentBadge } from "./badges";
import { useComments } from "./comments-provider";
import {
  COMMENT_COLUMNS,
  formatRelativeTime,
  initials,
  type CurrentUser,
  type PageComment,
} from "./types";

/** The author or the page owner may resolve or delete (RLS enforces the same rule). */
export function canManageComment(
  comment: PageComment,
  currentUser: CurrentUser | null,
  pageOwnerId: string,
) {
  return (
    currentUser !== null &&
    (currentUser.id === comment.author_id || currentUser.id === pageOwnerId)
  );
}

const NO_REPLIES: readonly PageComment[] = [];

/**
 * Resolve/reopen and delete one comment with the browser client (RLS applies).
 * Zero rows back means RLS blocked it. `replies` are dropped locally after a
 * delete, since the database cascades the delete to them.
 */
export function useCommentMutations(
  comment: PageComment,
  replies: readonly PageComment[] = NO_REPLIES,
) {
  const { upsertComment, removeComment } = useComments();
  const [isPending, startTransition] = useTransition();
  const noun = comment.parent_id == null ? "comment" : "reply";

  function toggleResolved() {
    startTransition(async () => {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("comments")
        .update({ resolved: !comment.resolved })
        .eq("id", comment.id)
        .select(COMMENT_COLUMNS)
        .maybeSingle<PageComment>();
      if (error) {
        console.error("[comments] update failed", error.code, error.message);
        toast.error(`Could not update the ${noun}. Try again.`);
        return;
      }
      if (!data) {
        toast.error(`You can't change this ${noun}.`);
        return;
      }
      upsertComment(data);
    });
  }

  function deleteComment() {
    startTransition(async () => {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("comments")
        .delete()
        .eq("id", comment.id)
        .select("id");
      if (error) {
        console.error("[comments] delete failed", error.code, error.message);
        toast.error(`Could not delete the ${noun}. Try again.`);
        return;
      }
      if (!data || data.length === 0) {
        toast.error(`You can't delete this ${noun}.`);
        return;
      }
      removeComment(comment.id);
      for (const reply of replies) removeComment(reply.id);
      toast.success(noun === "reply" ? "Reply deleted" : "Comment deleted");
    });
  }

  return { isPending, toggleResolved, deleteComment };
}

export function CommentAvatar({
  comment,
  className,
}: {
  comment: PageComment;
  className?: string;
}) {
  return (
    <Avatar className={cn("size-8", className)}>
      {comment.author_avatar ? (
        <AvatarImage src={comment.author_avatar} alt="" />
      ) : null}
      <AvatarFallback className="text-xs">
        {initials(comment.author_name)}
      </AvatarFallback>
    </Avatar>
  );
}

type CommentMetaProps = {
  comment: PageComment;
  now: number;
  /** Show the `v<version>` label when the comment has a version. */
  showVersion?: boolean;
  /** Show the "Resolved" badge when the comment is resolved. */
  showResolved?: boolean;
  className?: string;
};

/** Author name (wraps, never truncates), agent badge, relative time, version, resolved state. */
export function CommentMeta({
  comment,
  now,
  showVersion = false,
  showResolved = false,
  className,
}: CommentMetaProps) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5",
        className,
      )}
    >
      <span className="min-w-0 text-sm font-medium [overflow-wrap:anywhere]">
        {comment.author_name}
      </span>
      {comment.source === "agent" ? <AgentBadge /> : null}
      <time
        dateTime={comment.created_at}
        title={new Date(comment.created_at).toLocaleString()}
        className="text-xs text-muted-foreground"
        suppressHydrationWarning
      >
        {formatRelativeTime(comment.created_at, now)}
      </time>
      {showVersion && comment.version != null ? (
        <span
          title={`Written on version ${comment.version}`}
          className="text-xs tabular-nums text-muted-foreground"
        >
          v{comment.version}
        </span>
      ) : null}
      {showResolved && comment.resolved ? (
        <Badge variant="outline" className="px-1.5 py-0 font-normal">
          Resolved
        </Badge>
      ) : null}
    </div>
  );
}

/** The comment text with its line breaks kept; long words and URLs wrap. */
export function CommentBody({
  comment,
  className,
}: {
  comment: PageComment;
  className?: string;
}) {
  return (
    <p
      className={cn(
        "whitespace-pre-wrap text-sm [overflow-wrap:anywhere]",
        className,
      )}
    >
      {comment.body}
    </p>
  );
}

type DeleteCommentDialogProps = {
  title: string;
  description: string;
  onConfirm: () => void;
  /** The trigger button. */
  children: React.ReactNode;
};

export function DeleteCommentDialog({
  title,
  description,
  onConfirm,
  children,
}: DeleteCommentDialogProps) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            className={buttonVariants({ variant: "destructive" })}
            onClick={onConfirm}
          >
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** One reply inside a thread: avatar, name, agent badge, time, body and Delete. */
export function ThreadReplyItem({
  reply,
  now,
}: {
  reply: PageComment;
  now: number;
}) {
  const { currentUser, pageOwnerId } = useComments();
  const { isPending, deleteComment } = useCommentMutations(reply);
  const canManage = canManageComment(reply, currentUser, pageOwnerId);

  return (
    <li
      id={`comment-${reply.id}`}
      data-reply-id={reply.id}
      className="flex gap-2"
    >
      <CommentAvatar comment={reply} className="size-6" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-start gap-1">
          <CommentMeta comment={reply} now={now} className="flex-1" />
          {canManage ? (
            <DeleteCommentDialog
              title="Delete this reply?"
              description="It is removed for everyone viewing this page. This cannot be undone."
              onConfirm={deleteComment}
            >
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Delete reply from ${reply.author_name}`}
                title="Delete reply"
                disabled={isPending}
                className="-mr-1 size-6 shrink-0 text-muted-foreground [&_svg]:size-3.5"
              >
                <Trash2 />
              </Button>
            </DeleteCommentDialog>
          ) : null}
        </div>
        <CommentBody comment={reply} />
      </div>
    </li>
  );
}
