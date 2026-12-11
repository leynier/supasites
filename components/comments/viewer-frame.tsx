"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { LiveReload } from "@/components/viewer/live-reload";
import type { PageUpdatedPayload } from "@/components/viewer/use-page-channel";

import { useComments } from "./comments-provider";
import { quotableAnchor } from "./thread-utils";
import type { Anchor } from "./types";

// The bridge sends up to 32 characters of context; cap what we store.
const MAX_CONTEXT = 64;
const MAX_EXACT = 5000;

function parseAnchor(data: Record<string, unknown>): Anchor | null {
  const { exact, prefix, suffix } = data;
  if (typeof exact !== "string") return null;
  if (exact.trim() === "" || exact.length > MAX_EXACT) return null;
  return {
    exact,
    prefix: typeof prefix === "string" ? prefix.slice(-MAX_CONTEXT) : "",
    suffix: typeof suffix === "string" ? suffix.slice(0, MAX_CONTEXT) : "",
  };
}

type HighlightAnchor = Anchor & { id: string };

function sameAnchor(a: Anchor | null, b: Anchor) {
  return (
    a !== null &&
    a.exact === b.exact &&
    a.prefix === b.prefix &&
    a.suffix === b.suffix
  );
}

/**
 * The sandboxed page plus the postMessage bridge (AGENTS.md "the iframe bridge").
 * Only messages from this frame whose type starts with `supasites:` are accepted.
 */
export function ViewerFrame({ src, title }: { src: string; title: string }) {
  const router = useRouter();
  const {
    slug,
    latestVersion,
    selectedVersion,
    comments,
    frameRef,
    composerRef,
    postToFrame,
    setPendingAnchor,
    setPanelOpen,
    revealThread,
  } = useComments();
  const [reload, setReload] = useState(0);
  const newestVersion = useRef(latestVersion);

  useEffect(() => {
    newestVersion.current = Math.max(newestVersion.current, latestVersion);
  }, [latestVersion]);

  const onUpdate = useCallback(
    (version: number, reason: PageUpdatedPayload["reason"]) => {
      if (!Number.isSafeInteger(version) || version < 1) return;
      const advanced = version > newestVersion.current;
      newestVersion.current = Math.max(newestVersion.current, version);
      // Refresh the toolbar's latest version while preserving an older selection.
      if (advanced) router.refresh();
      if (selectedVersion !== null) return;
      // A refreshed latestVersion remounts the frame once. Feedback has no
      // version change, so it needs its own reload key.
      if (reason === "feedback") setReload((value) => value + 1);
      if (advanced && reason !== "feedback") {
        toast.success(`Updated to v${version} by the agent`);
      }
    },
    [router, selectedVersion],
  );

  // Latest anchors for the bridge's `supasites:ready` handshake.
  const anchorsRef = useRef<HighlightAnchor[]>([]);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      const frame = frameRef.current;
      if (!frame || event.source !== frame.contentWindow) return;
      const data: unknown = event.data;
      if (typeof data !== "object" || data === null) return;
      const message = data as Record<string, unknown>;
      if (
        typeof message.type !== "string" ||
        !message.type.startsWith("supasites:")
      ) {
        return;
      }

      switch (message.type) {
        case "supasites:selection": {
          const anchor = parseAnchor(message);
          if (!anchor) return;
          setPendingAnchor((current) =>
            sameAnchor(current, anchor) ? current : anchor,
          );
          setPanelOpen(true);
          return;
        }
        case "supasites:clear": {
          // Keep the passage once the reader is writing about it.
          const composer = composerRef.current;
          const writing =
            composer !== null &&
            (composer.value.trim() !== "" ||
              document.activeElement === composer);
          if (!writing) setPendingAnchor(null);
          return;
        }
        case "supasites:anchor-click": {
          if (typeof message.id === "string") revealThread(message.id);
          return;
        }
        case "supasites:ready": {
          postToFrame({
            type: "supasites:highlight",
            anchors: anchorsRef.current,
          });
          return;
        }
      }
    }

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [
    frameRef,
    composerRef,
    postToFrame,
    setPendingAnchor,
    setPanelOpen,
    revealThread,
  ]);

  // Open, top-level, anchored comments are highlighted in the page.
  const anchors = useMemo<HighlightAnchor[]>(
    () =>
      comments.flatMap((c) => {
        const anchor = quotableAnchor(c.anchor);
        if (c.parent_id != null || c.resolved || !anchor) return [];
        return [
          {
            id: c.id,
            exact: anchor.exact,
            prefix: typeof anchor.prefix === "string" ? anchor.prefix : "",
            suffix: typeof anchor.suffix === "string" ? anchor.suffix : "",
          },
        ];
      }),
    [comments],
  );
  const anchorsKey = useMemo(() => JSON.stringify(anchors), [anchors]);

  useEffect(() => {
    anchorsRef.current = anchors;
  }, [anchors]);

  // Also covers a frame that finished loading before hydration.
  useEffect(() => {
    postToFrame({
      type: "supasites:highlight",
      anchors: JSON.parse(anchorsKey),
    });
  }, [anchorsKey, postToFrame]);

  return (
    <>
      <LiveReload slug={slug} onUpdate={onUpdate} />
      <iframe
        // A new element per version keeps iframe navigations out of history.
        key={`${src}:${selectedVersion ?? latestVersion}:${reload}`}
        ref={frameRef}
        sandbox="allow-scripts allow-forms allow-popups"
        src={src}
        title={title}
        onLoad={() => postToFrame({ type: "supasites:highlight", anchors })}
        className="min-h-0 min-w-0 w-full flex-1 border-0 bg-white md:h-full"
      />
    </>
  );
}
