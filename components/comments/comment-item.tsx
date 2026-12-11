"use client";

import { useTransition } from "react";
import { Check, RotateCcw, Trash2 } from "lucide-react";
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

import { useComments } from "./comments-provider";
import {
  COMMENT_COLUMNS,
  formatRelativeTime,
  initials,
  type PageComment,
} from "./types";

type CommentItemProps = {
  comment: PageComment;
  now: number;
};

export function CommentItem({ comment, now }: CommentItemProps) {
  const { currentUser, pageOwnerId, upsertComment, removeComment } =
    useComments();
  const [isPending, startTransition] = useTransition();

  const canManage =
    currentUser !== null &&
    (currentUser.id === comment.author_id || currentUser.id === pageOwnerId);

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
        toast.error("Could not update the comment. Try again.");
        return;
      }
      if (!data) {
        toast.error("You can't change this comment.");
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
        toast.error("Could not delete the comment. Try again.");
        return;
      }
      if (!data || data.length === 0) {
        toast.error("You can't delete this comment.");
        return;
      }
      removeComment(comment.id);
      toast.success("Comment deleted");
    });
  }

  return (
    <li
      id={`comment-${comment.id}`}
      className={cn("flex gap-3 px-3 py-3", comment.resolved && "opacity-60")}
    >
      <Avatar className="size-8">
        {comment.author_avatar ? (
          <AvatarImage src={comment.author_avatar} alt="" />
        ) : null}
        <AvatarFallback className="text-xs">
          {initials(comment.author_name)}
        </AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="min-w-0 break-words text-sm font-medium">
            {comment.author_name}
          </span>
          <time
            dateTime={comment.created_at}
            title={new Date(comment.created_at).toLocaleString()}
            className="text-xs text-muted-foreground"
            suppressHydrationWarning
          >
            {formatRelativeTime(comment.created_at, now)}
          </time>
          {comment.resolved ? (
            <Badge variant="outline" className="px-1.5 py-0 font-normal">
              Resolved
            </Badge>
          ) : null}
        </div>
        <p className="whitespace-pre-wrap break-words text-sm">
          {comment.body}
        </p>
        {canManage ? (
          <div className="-ml-2 flex items-center gap-1">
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
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  disabled={isPending}
                >
                  <Trash2 />
                  Delete
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete this comment?</AlertDialogTitle>
                  <AlertDialogDescription>
                    It is removed for everyone viewing this page. This cannot
                    be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    className={buttonVariants({ variant: "destructive" })}
                    onClick={deleteComment}
                  >
                    Delete
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        ) : null}
      </div>
    </li>
  );
}
