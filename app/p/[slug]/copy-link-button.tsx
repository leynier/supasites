"use client";

import { Link2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

export function CopyLinkButton({ slug }: { slug: string }) {
  async function copy() {
    const url = `${window.location.origin}/p/${slug}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied", { description: url });
    } catch {
      toast.error("Could not copy the link.");
    }
  }

  return (
    <Button variant="ghost" size="sm" onClick={copy} aria-label="Copy link">
      <Link2 />
      <span className="hidden sm:inline">Copy link</span>
    </Button>
  );
}
