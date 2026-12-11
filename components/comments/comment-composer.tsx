"use client";

import { useState, useTransition } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { Send } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

import { useComments } from "./comments-provider";
import { COMMENT_COLUMNS, MAX_COMMENT_LENGTH, type PageComment } from "./types";

function insertErrorMessage(code: string | undefined) {
  switch (code) {
    case "23514":
      return `Comments must be 1 to ${MAX_COMMENT_LENGTH} characters.`;
    case "42501":
      return "You can't comment on this page.";
    default:
      return "Could not post your comment. Try again.";
  }
}

export function CommentComposer() {
  const { pageId, slug, currentUser, upsertComment } = useComments();
  const [body, setBody] = useState("");
  const [isPending, startTransition] = useTransition();

  if (!currentUser) {
    return (
      <Button asChild variant="outline" className="w-full">
        <Link href={`/auth/login?next=${encodeURIComponent(`/p/${slug}`)}`}>
          Sign in to comment
        </Link>
      </Button>
    );
  }

  const user = currentUser;
  const length = body.trim().length;
  const tooLong = length > MAX_COMMENT_LENGTH;

  function submit() {
    const text = body.trim();
    if (text.length === 0) {
      toast.error("Write a comment first.");
      return;
    }
    if (text.length > MAX_COMMENT_LENGTH) {
      toast.error(`Comments can be at most ${MAX_COMMENT_LENGTH} characters.`);
      return;
    }
    startTransition(async () => {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("comments")
        .insert({
          page_id: pageId,
          body: text,
          author_name: user.name,
          author_avatar: user.avatar,
        })
        .select(COMMENT_COLUMNS)
        .single<PageComment>();
      if (error) {
        console.error("[comments] insert failed", error.code, error.message);
        toast.error(insertErrorMessage(error.code));
        return;
      }
      setBody("");
      // Commit now so the new comment can be scrolled into view.
      flushSync(() => upsertComment(data));
      document
        .getElementById(`comment-${data.id}`)
        ?.scrollIntoView({ block: "nearest" });
    });
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!isPending) submit();
      }}
    >
      <Label htmlFor="comment-body" className="sr-only">
        Add a comment
      </Label>
      <Textarea
        id="comment-body"
        value={body}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
        placeholder={`Comment as ${user.name}`}
        rows={3}
        maxLength={MAX_COMMENT_LENGTH}
        disabled={isPending}
        aria-invalid={tooLong}
        className="max-h-40 resize-none"
      />
      <div className="flex items-center justify-between gap-2">
        <span
          className={cn(
            "text-xs text-muted-foreground tabular-nums",
            tooLong && "text-destructive",
          )}
        >
          {length > MAX_COMMENT_LENGTH - 200
            ? `${length}/${MAX_COMMENT_LENGTH}`
            : "Ctrl+Enter to send"}
        </span>
        <Button
          type="submit"
          size="sm"
          disabled={isPending || length === 0 || tooLong}
        >
          <Send />
          {isPending ? "Sending…" : "Comment"}
        </Button>
      </div>
    </form>
  );
}
