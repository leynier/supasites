"use client";

import { MessageSquare } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

import { useComments } from "./comments-provider";

export function CommentsToggle() {
  const { openCount, panelOpen, togglePanel } = useComments();

  return (
    <Button
      id="comments-toggle"
      variant={panelOpen ? "secondary" : "outline"}
      size="sm"
      onClick={togglePanel}
      aria-expanded={panelOpen}
      aria-controls="comments-panel"
      aria-label={`${panelOpen ? "Hide" : "Show"} comments (${openCount} open)`}
    >
      <MessageSquare />
      <span className="hidden sm:inline">Comments</span>
      <Badge
        variant={panelOpen ? "outline" : "secondary"}
        className="px-1.5 py-0 tabular-nums"
      >
        {openCount}
      </Badge>
    </Button>
  );
}
