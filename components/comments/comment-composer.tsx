"use client";

import { useState, useTransition } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { Send, X } from "lucide-react";
import { toast } from "sonner";
import type { SupabaseClient } from "@supabase/supabase-js";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

import { AnchorQuote } from "./badges";
import { useComments } from "./comments-provider";
import {
  COMMENT_COLUMNS,
  MAX_COMMENT_LENGTH,
  type Anchor,
  type PageComment,
} from "./types";

function insertErrorMessage(code: string | undefined) {
  switch (code) {
    case "23514":
      return `Comments must be 1 to ${MAX_COMMENT_LENGTH} characters.`;
    case "23503":
      return "This page no longer exists.";
    case "42501":
      return "You can't comment on this page.";
    default:
      return "Could not post your comment. Try again.";
  }
}

function PendingSelection({
  anchor,
  onDismiss,
}: {
  anchor: Anchor;
  onDismiss: () => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">
          Comment on selection
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-6"
          aria-label="Remove the selection"
          onClick={onDismiss}
        >
          <X />
        </Button>
      </div>
      <AnchorQuote anchor={anchor} />
    </div>
  );
}

export function CommentComposer() {
  const {
    pageId,
    slug,
    currentUser,
    upsertComment,
    pendingAnchor,
    setPendingAnchor,
    setFilter,
    latestVersion,
    selectedVersion,
    composerRef,
  } = useComments();
  const [body, setBody] = useState("");
  const [isPending, startTransition] = useTransition();

  const selection = pendingAnchor ? (
    <PendingSelection
      anchor={pendingAnchor}
      onDismiss={() => setPendingAnchor(null)}
    />
  ) : null;

  if (!currentUser) {
    return (
      <div className="flex flex-col gap-2">
        {selection}
        <Button asChild variant="outline" className="w-full">
          <Link href={`/auth/login?next=${encodeURIComponent(`/p/${slug}`)}`}>
            Sign in to comment
          </Link>
        </Button>
      </div>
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
    const anchor = pendingAnchor;
    startTransition(async () => {
      // Untyped until lib/database.types.ts has the wave-2 columns.
      const db = createClient() as unknown as SupabaseClient;
      const { data, error } = await db
        .from("comments")
        .insert({
          page_id: pageId,
          body: text,
          author_name: user.name,
          author_avatar: user.avatar,
          anchor,
          version: selectedVersion ?? latestVersion,
        })
        .select(COMMENT_COLUMNS)
        .single<PageComment>();
      if (error) {
        console.error("[comments] insert failed", error.code, error.message);
        toast.error(insertErrorMessage(error.code));
        return;
      }
      setBody("");
      // Keep a newer selection the reader made while this one was sending.
      setPendingAnchor((current) => (current === anchor ? null : current));
      // Commit now so the new thread is visible and can be scrolled into view.
      flushSync(() => {
        setFilter((filter) => (filter === "resolved" ? "open" : filter));
        upsertComment(data);
      });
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
      {selection}
      <Label htmlFor="comment-body" className="sr-only">
        {pendingAnchor ? "Comment on the selected text" : "Add a comment"}
      </Label>
      <Textarea
        ref={composerRef}
        id="comment-body"
        value={body}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
        placeholder={
          pendingAnchor ? "Comment on the selection" : `Comment as ${user.name}`
        }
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
