"use client";

import { useState, useTransition } from "react";
import { flushSync } from "react-dom";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Send } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

import { useComments } from "./comments-provider";
import { COMMENT_COLUMNS, MAX_COMMENT_LENGTH, type PageComment } from "./types";

function replyErrorMessage(code: string | undefined) {
  switch (code) {
    case "23514":
      return `Replies must be 1 to ${MAX_COMMENT_LENGTH} characters.`;
    case "42501":
      return "You can't reply on this page.";
    case "23503":
      return "This comment was deleted.";
    default:
      return "Could not post your reply. Try again.";
  }
}

type ThreadReplyBoxProps = {
  /** The top-level comment being answered. */
  parent: PageComment;
  /** Called after a reply is sent, on Cancel, and on Escape with an empty draft. */
  onClose: () => void;
  id?: string;
};

/** Reply form for signed-in users; renders nothing for signed-out readers. */
export function ThreadReplyBox({ parent, onClose, id }: ThreadReplyBoxProps) {
  const { pageId, currentUser, upsertComment } = useComments();
  const [body, setBody] = useState("");
  const [isPending, startTransition] = useTransition();

  if (!currentUser) return null;

  const user = currentUser;
  const fieldId = `reply-body-${parent.id}`;
  const length = body.trim().length;
  const tooLong = length > MAX_COMMENT_LENGTH;

  function submit() {
    const text = body.trim();
    if (text.length === 0 || text.length > MAX_COMMENT_LENGTH) return;
    startTransition(async () => {
      // database.types.ts may not have the wave-2 columns yet: untyped for this insert.
      const db = createClient() as unknown as SupabaseClient;
      const { data, error } = await db
        .from("comments")
        .insert({
          page_id: pageId,
          parent_id: parent.id,
          body: text,
          author_name: user.name,
          author_avatar: user.avatar,
          version: parent.version ?? null,
        })
        .select(COMMENT_COLUMNS)
        .single<PageComment>();
      if (error) {
        console.error("[comments] reply failed", error.code, error.message);
        toast.error(replyErrorMessage(error.code));
        return;
      }
      setBody("");
      // Commit now (the Realtime echo merges by id) so the reply can be scrolled to.
      flushSync(() => upsertComment(data));
      onClose();
      document
        .getElementById(`comment-${data.id}`)
        ?.scrollIntoView({ block: "nearest" });
    });
  }

  return (
    <form
      id={id}
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!isPending) submit();
      }}
    >
      <Label htmlFor={fieldId} className="sr-only">
        Reply to {parent.author_name}
      </Label>
      <Textarea
        id={fieldId}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          } else if (event.key === "Escape" && body.trim().length === 0) {
            event.preventDefault();
            onClose();
          }
        }}
        placeholder="Reply…"
        rows={2}
        maxLength={MAX_COMMENT_LENGTH}
        // readOnly (not disabled) keeps focus in the field while sending.
        readOnly={isPending}
        aria-busy={isPending}
        aria-invalid={tooLong}
        autoFocus
        className="max-h-40 min-h-[52px] resize-none"
      />
      <div className="flex items-center justify-between gap-2">
        <span
          className={cn(
            "text-xs tabular-nums text-muted-foreground",
            tooLong && "text-destructive",
          )}
        >
          {length > MAX_COMMENT_LENGTH - 200
            ? `${length}/${MAX_COMMENT_LENGTH}`
            : "Ctrl+Enter to send"}
        </span>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={onClose}
            disabled={isPending}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            size="sm"
            className="h-7 px-2.5 text-xs"
            disabled={isPending || length === 0 || tooLong}
          >
            <Send />
            {isPending ? "Sending…" : "Reply"}
          </Button>
        </div>
      </div>
    </form>
  );
}
