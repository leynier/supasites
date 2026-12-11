"use client";

import { useId } from "react";
import { Bot } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

import type { Anchor } from "./types";

/** Marks a comment or reply posted by an AI agent through the MCP server. */
export function AgentBadge({ className }: { className?: string }) {
  return (
    <Badge
      variant="outline"
      title="Posted by an AI agent"
      className={cn(
        "shrink-0 gap-1 border-primary/60 bg-primary/10 px-1.5 py-0 font-medium [&>svg]:size-3",
        className,
      )}
    >
      <Bot aria-hidden="true" className="text-primary" />
      Agent
    </Badge>
  );
}

const WHITESPACE = /\s+/g;

const quoteClassName =
  "block w-full border-l-2 border-primary pl-2.5 text-left text-xs italic text-muted-foreground";

type AnchorQuoteProps = {
  anchor: Anchor;
  onClick?: () => void;
  className?: string;
};

/** The quoted passage a comment is anchored to; a button that shows it when `onClick` is set. */
export function AnchorQuote({ anchor, onClick, className }: AnchorQuoteProps) {
  const quoteId = useId();
  const text = anchor.exact.replace(WHITESPACE, " ").trim();

  if (!onClick) {
    return (
      <blockquote className={cn(quoteClassName, className)}>
        <span className="line-clamp-3 break-words">{text}</span>
      </blockquote>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Show the quoted passage"
      aria-describedby={quoteId}
      className={cn(
        quoteClassName,
        "rounded-r-sm py-0.5 transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <span id={quoteId} className="line-clamp-3 break-words">
        {text}
      </span>
    </button>
  );
}
