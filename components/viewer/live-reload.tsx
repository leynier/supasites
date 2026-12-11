"use client";
// STUB from the orchestrator: subagent 2 (notifications) replaces this file. Keep the export and props.
import type { PageUpdatedPayload } from "./use-page-channel";

export type LiveReloadProps = {
  slug: string;
  /** Called on Broadcast `page-updated` with the new version (and why it changed). */
  onUpdate: (version: number, reason: PageUpdatedPayload["reason"]) => void;
};

export function LiveReload(_props: LiveReloadProps) {
  return null;
}
