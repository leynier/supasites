"use client";
import { useEffect, useRef } from "react";
import { subscribePageUpdated, type PageUpdatedPayload } from "./use-page-channel";

export type LiveReloadProps = {
  slug: string;
  /** Called on Broadcast `page-updated` with the new version (and why it changed). */
  onUpdate: (version: number, reason: PageUpdatedPayload["reason"]) => void;
};

/** PresenceAvatars owns the channel; this listener never creates another one. */
export function LiveReload({ slug, onUpdate }: LiveReloadProps) {
  const callback = useRef(onUpdate);

  useEffect(() => {
    callback.current = onUpdate;
  }, [onUpdate]);

  useEffect(
    () => subscribePageUpdated(slug, ({ version, reason }) => {
      if (Number.isSafeInteger(version) && version > 0) {
        callback.current(version, reason);
      }
    }),
    [slug],
  );

  return null;
}
