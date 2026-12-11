"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import { flushSync } from "react-dom";

import { createClient } from "@/lib/supabase/client";

import type { ThreadFilterValue } from "./thread";
import {
  byCreatedAt,
  type Anchor,
  type CurrentUser,
  type PageComment,
} from "./types";

/** Messages the viewer sends to the bridge inside the iframe (AGENTS.md). */
export type BridgeMessage =
  | { type: "supasites:highlight"; anchors: (Anchor & { id: string })[] }
  | { type: "supasites:focus"; id: string };

type CommentsContextValue = {
  pageId: string;
  slug: string;
  pageOwnerId: string;
  currentUser: CurrentUser | null;
  comments: PageComment[];
  /** Open top-level comments (replies and resolved ones are not counted). */
  openCount: number;
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;
  togglePanel: () => void;
  upsertComment: (comment: PageComment) => void;
  removeComment: (id: string) => void;
  /** The page's current version. */
  latestVersion: number;
  /** The older version shown in the iframe, or null for the latest. */
  selectedVersion: number | null;
  /** The passage selected in the iframe that the next comment anchors to. */
  pendingAnchor: Anchor | null;
  setPendingAnchor: Dispatch<SetStateAction<Anchor | null>>;
  filter: ThreadFilterValue;
  setFilter: Dispatch<SetStateAction<ThreadFilterValue>>;
  /** The thread (top-level comment id) the reader last picked. */
  activeId: string | null;
  /** A thread was clicked in the panel: mark it active and focus its passage. */
  selectThread: (comment: PageComment) => void;
  /** A highlight was clicked in the iframe: open the panel and show the thread. */
  revealThread: (id: string) => void;
  frameRef: RefObject<HTMLIFrameElement | null>;
  composerRef: RefObject<HTMLTextAreaElement | null>;
  postToFrame: (message: BridgeMessage) => void;
};

const CommentsContext = createContext<CommentsContextValue | null>(null);

export function useComments() {
  const value = useContext(CommentsContext);
  if (!value) {
    throw new Error("useComments must be used inside <CommentsProvider>");
  }
  return value;
}

type CommentsProviderProps = {
  pageId: string;
  slug: string;
  pageOwnerId: string;
  initialComments: PageComment[];
  currentUser: CurrentUser | null;
  latestVersion: number;
  selectedVersion: number | null;
  children: React.ReactNode;
};

const MAX_REPLY_DEPTH = 32;

function isHidden(comment: PageComment, filter: ThreadFilterValue) {
  if (filter === "open") return comment.resolved;
  if (filter === "resolved") return !comment.resolved;
  return false;
}

export function CommentsProvider({
  pageId,
  slug,
  pageOwnerId,
  initialComments,
  currentUser,
  latestVersion,
  selectedVersion,
  children,
}: CommentsProviderProps) {
  const [comments, setComments] = useState(initialComments);
  const [panelOpen, setPanelOpen] = useState(true);
  const [pendingAnchor, setPendingAnchor] = useState<Anchor | null>(null);
  const [filter, setFilter] = useState<ThreadFilterValue>("open");
  const [activeId, setActiveId] = useState<string | null>(null);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  // Merge by id so our own insert and its realtime echo never duplicate.
  const upsertComment = useCallback((comment: PageComment) => {
    setComments((current) => {
      const index = current.findIndex((c) => c.id === comment.id);
      if (index === -1) return [...current, comment].sort(byCreatedAt);
      const next = current.slice();
      next[index] = { ...current[index], ...comment };
      return next;
    });
  }, []);

  // Replies go with their parent (the database cascades the delete).
  const removeComment = useCallback((id: string) => {
    setComments((current) =>
      current.some((c) => c.id === id || c.parent_id === id)
        ? current.filter((c) => c.id !== id && c.parent_id !== id)
        : current,
    );
  }, []);

  const togglePanel = useCallback(() => setPanelOpen((open) => !open), []);

  // The frame is sandboxed without allow-same-origin, so its origin is opaque.
  const postToFrame = useCallback((message: BridgeMessage) => {
    frameRef.current?.contentWindow?.postMessage(message, "*");
  }, []);

  // The top-level comment of a thread (replies to replies included).
  const findRoot = useCallback(
    (id: string) => {
      let current = comments.find((c) => c.id === id);
      for (let depth = 0; current && depth < MAX_REPLY_DEPTH; depth++) {
        if (current.parent_id == null) return current;
        const parentId = current.parent_id;
        current = comments.find((c) => c.id === parentId);
      }
      return null;
    },
    [comments],
  );

  const selectThread = useCallback(
    (comment: PageComment) => {
      const root = findRoot(comment.id) ?? comment;
      setActiveId(root.id);
      if (root.anchor) postToFrame({ type: "supasites:focus", id: root.id });
    },
    [findRoot, postToFrame],
  );

  const revealThread = useCallback(
    (id: string) => {
      const root = findRoot(id);
      if (!root) return;
      // Commit now so the thread exists in the DOM before scrolling to it.
      flushSync(() => {
        setPanelOpen(true);
        setActiveId(root.id);
        if (isHidden(root, filter)) setFilter("all");
      });
      const reduceMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      document.getElementById(`comment-${root.id}`)?.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "nearest",
      });
    },
    [findRoot, filter],
  );

  useEffect(() => {
    const supabase = createClient();
    const rowFilter = `page_id=eq.${pageId}`;
    // `page:<slug>` is reserved for presence/broadcast. A per-mount suffix
    // avoids reusing a channel that is still leaving (React Strict Mode).
    const topic = `comments:${pageId}:${Math.random().toString(36).slice(2, 10)}`;

    const channel = supabase
      .channel(topic)
      .on<PageComment>(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "comments", filter: rowFilter },
        (payload) => upsertComment(payload.new),
      )
      .on<PageComment>(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "comments", filter: rowFilter },
        (payload) => upsertComment(payload.new),
      )
      // DELETE events cannot be filtered; drop the row only if we have it.
      .on<PageComment>(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "comments" },
        (payload) => {
          const id = payload.old.id;
          if (id) removeComment(id);
        },
      )
      .subscribe((status, error) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("[comments] realtime", status, error);
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [pageId, upsertComment, removeComment]);

  const openCount = useMemo(
    () =>
      comments.reduce(
        (count, c) => (c.parent_id == null && !c.resolved ? count + 1 : count),
        0,
      ),
    [comments],
  );

  const value = useMemo<CommentsContextValue>(
    () => ({
      pageId,
      slug,
      pageOwnerId,
      currentUser,
      comments,
      openCount,
      panelOpen,
      setPanelOpen,
      togglePanel,
      upsertComment,
      removeComment,
      latestVersion,
      selectedVersion,
      pendingAnchor,
      setPendingAnchor,
      filter,
      setFilter,
      activeId,
      selectThread,
      revealThread,
      frameRef,
      composerRef,
      postToFrame,
    }),
    [
      pageId,
      slug,
      pageOwnerId,
      currentUser,
      comments,
      openCount,
      panelOpen,
      togglePanel,
      upsertComment,
      removeComment,
      latestVersion,
      selectedVersion,
      pendingAnchor,
      filter,
      activeId,
      selectThread,
      revealThread,
      postToFrame,
    ],
  );

  return <CommentsContext value={value}>{children}</CommentsContext>;
}
