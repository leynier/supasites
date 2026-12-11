"use client";

import { useEffect, useRef, useState } from "react";
import type { RealtimePresenceState } from "@supabase/supabase-js";

import { createClient } from "@/lib/supabase/client";

/** The signed-in reader, as the viewer page passes it (null for anonymous readers). */
export type PageChannelUser = {
  id: string;
  name: string;
  avatar: string | null;
};

/** What every reader tracks on `page:<slug>`. */
export type PresenceMeta = {
  id: string;
  name: string;
  avatar: string | null;
  guest: boolean;
  joinedAt: string;
};

/** One reader, deduped by presence key (a user with two tabs counts once). */
export type PageViewer = PresenceMeta & {
  /** Presence key: the user id, or a per-mount guest id. */
  key: string;
  isSelf: boolean;
};

/** Broadcast `page-updated` payload (AGENTS.md, Realtime channel `page:<slug>`). */
export type PageUpdatedPayload = {
  version: number;
  reason: "publish" | "rollback" | "feedback";
};

export type PageChannelStatus = "connecting" | "live" | "error";

export type PageChannelOptions = {
  /** Called when the server broadcasts `page-updated` (wave 3). */
  onPageUpdated?: (payload: PageUpdatedPayload) => void;
};

const MAX_NAME_CHARS = 64;

type PageUpdatedListener = (payload: PageUpdatedPayload) => void;

/** Listeners for `page-updated`, by slug, fed by the one channel usePageChannel owns. */
const pageUpdatedListeners = new Map<string, Set<PageUpdatedListener>>();

/**
 * Listen to Broadcast `page-updated` on `page:<slug>` WITHOUT opening a second
 * channel: the viewer's usePageChannel (mounted by PresenceAvatars) forwards
 * every event here. Returns an unsubscribe function.
 */
export function subscribePageUpdated(slug: string, listener: PageUpdatedListener) {
  let listeners = pageUpdatedListeners.get(slug);
  if (!listeners) {
    listeners = new Set();
    pageUpdatedListeners.set(slug, listeners);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) pageUpdatedListeners.delete(slug);
  };
}

/**
 * Owns the ONE Realtime channel `page:<slug>` of the viewer: Presence now,
 * Broadcast `page-updated` too. Add every other listener for this topic here;
 * a second channel with the same topic in the same client conflicts with it.
 * Mount it once per viewer.
 */
export function usePageChannel(
  slug: string,
  currentUser: PageChannelUser | null,
  options: PageChannelOptions = {},
) {
  const [viewers, setViewers] = useState<PageViewer[]>([]);
  const [status, setStatus] = useState<PageChannelStatus>("connecting");
  // Generated in the effect (client only) and kept across Strict Mode remounts.
  const guestIdRef = useRef<string | null>(null);
  const userId = currentUser?.id ?? null;

  // Latest props for the channel callbacks, without resubscribing. Declared
  // before the channel effect so it is current when that one runs.
  const latest = useRef({ currentUser, options });
  useEffect(() => {
    latest.current = { currentUser, options };
  });

  useEffect(() => {
    const supabase = createClient();
    const topic = `page:${slug}`;
    guestIdRef.current ??= crypto.randomUUID();
    const key = userId ?? guestIdRef.current;
    const joinedAt = new Date().toISOString();
    let active = true;

    // supabase.channel() returns an existing channel for the same topic, even
    // one still leaving after a fast remount (React Strict Mode). Removing a
    // channel that is leaving or not joined yet closes it synchronously, so
    // the call below gets a fresh one.
    for (const stale of supabase.getChannels()) {
      if (stale.topic === `realtime:${topic}`) void supabase.removeChannel(stale);
    }

    const channel = supabase.channel(topic, {
      config: { presence: { key } },
    });

    channel
      .on("presence", { event: "sync" }, () => {
        if (!active) return;
        setViewers(toViewers(channel.presenceState<PresenceMeta>(), key));
      })
      // More broadcast events of `page:<slug>` go here, on this same channel.
      .on("broadcast", { event: "page-updated" }, ({ payload }) => {
        if (active && isPageUpdated(payload)) {
          latest.current.options.onPageUpdated?.(payload);
          for (const listener of pageUpdatedListeners.get(slug) ?? []) {
            try {
              listener(payload);
            } catch (error) {
              console.error("[page-channel] page-updated listener", error);
            }
          }
        }
      })
      .subscribe((state, error) => {
        if (!active) return;
        if (state === "SUBSCRIBED") {
          setStatus("live");
          // Track again after every (re)join: presence lives with the join.
          const user = latest.current.currentUser;
          const meta: PresenceMeta = user
            ? { id: user.id, name: user.name, avatar: user.avatar, guest: false, joinedAt }
            : { id: key, name: "Guest", avatar: null, guest: true, joinedAt };
          void channel.track(meta).then((result) => {
            if (result !== "ok") console.error("[presence] track", result);
          });
        } else if (state === "CHANNEL_ERROR" || state === "TIMED_OUT") {
          setStatus("error");
          console.error("[presence] realtime", state, error);
        }
      });

    return () => {
      active = false;
      setViewers([]);
      setStatus("connecting");
      void supabase.removeChannel(channel);
    };
  }, [slug, userId]);

  return { viewers, status };
}

function asText(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** Presence payloads come from other clients: keep only well-formed fields. */
function toViewers(
  state: RealtimePresenceState<PresenceMeta>,
  selfKey: string,
): PageViewer[] {
  const viewers: PageViewer[] = [];
  for (const [key, metas] of Object.entries(state)) {
    // One entry per tab under the same key; the first one is enough.
    const meta = metas[0];
    if (!meta) continue;
    const guest = meta.guest !== false;
    const avatar = asText(meta.avatar, 2048);
    viewers.push({
      key,
      id: asText(meta.id, 128) || key,
      name: guest ? "Guest" : asText(meta.name, MAX_NAME_CHARS) || "Someone",
      avatar: !guest && avatar.startsWith("https://") ? avatar : null,
      guest,
      joinedAt: asText(meta.joinedAt, 40),
      isSelf: key === selfKey,
    });
  }
  // You first, then signed-in readers, then guests; oldest first within each.
  return viewers.sort(
    (a, b) =>
      Number(b.isSelf) - Number(a.isSelf) ||
      Number(a.guest) - Number(b.guest) ||
      a.joinedAt.localeCompare(b.joinedAt),
  );
}

function isPageUpdated(payload: unknown): payload is PageUpdatedPayload {
  if (typeof payload !== "object" || payload === null) return false;
  const { version, reason } = payload as Record<string, unknown>;
  return (
    typeof version === "number" &&
    Number.isInteger(version) &&
    (reason === "publish" || reason === "rollback" || reason === "feedback")
  );
}
