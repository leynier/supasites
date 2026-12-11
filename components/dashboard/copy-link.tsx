"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

const noopSubscribe = () => () => {};

function useOrigin() {
  return useSyncExternalStore(
    noopSubscribe,
    () => window.location.origin,
    () => "",
  );
}

export function CopyLink({ slug }: { slug: string }) {
  const origin = useOrigin();
  const [copied, setCopied] = useState(false);
  const path = `/p/${slug}`;

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    const url = window.location.origin + path;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success("Link copied", { description: url });
    } catch {
      toast.error("Could not copy the link", { description: url });
    }
  }

  return (
    <div className="flex min-w-0 items-center gap-1 rounded-md border bg-muted/40 pl-3">
      <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">
        {origin + path}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="shrink-0"
        onClick={copy}
        aria-label="Copy link"
        title="Copy link"
      >
        {copied ? <Check /> : <Copy />}
      </Button>
    </div>
  );
}
