"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import { createClient } from "@/lib/supabase/client";

import { byCreatedAt, type CurrentUser, type PageComment } from "./types";

type CommentsContextValue = {
  pageId: string;
  slug: string;
  pageOwnerId: string;
  currentUser: CurrentUser | null;
  comments: PageComment[];
  openCount: number;
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;
  togglePanel: () => void;
  upsertComment: (comment: PageComment) => void;
  removeComment: (id: string) => void;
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
  children: React.ReactNode;
};

export function CommentsProvider({
  pageId,
  slug,
  pageOwnerId,
  initialComments,
  currentUser,
  children,
}: CommentsProviderProps) {
  const [comments, setComments] = useState(initialComments);
  const [panelOpen, setPanelOpen] = useState(true);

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

  const removeComment = useCallback((id: string) => {
    setComments((current) =>
      current.some((c) => c.id === id)
        ? current.filter((c) => c.id !== id)
        : current,
    );
  }, []);

  const togglePanel = useCallback(() => setPanelOpen((open) => !open), []);

  useEffect(() => {
    const supabase = createClient();
    const filter = `page_id=eq.${pageId}`;
    // `page:<slug>` is reserved for presence/broadcast. A per-mount suffix
    // avoids reusing a channel that is still leaving (React Strict Mode).
    const topic = `comments:${pageId}:${Math.random().toString(36).slice(2, 10)}`;

    const channel = supabase
      .channel(topic)
      .on<PageComment>(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "comments", filter },
        (payload) => upsertComment(payload.new),
      )
      .on<PageComment>(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "comments", filter },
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
    () => comments.reduce((count, c) => (c.resolved ? count : count + 1), 0),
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
    ],
  );

  return <CommentsContext value={value}>{children}</CommentsContext>;
}
