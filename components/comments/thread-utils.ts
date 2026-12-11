// Pure thread helpers. No "use client": server code may import them from here
// (`thread.tsx` re-exports them for client components).
import { byCreatedAt, type Anchor, type PageComment } from "./types";

export type Thread = { comment: PageComment; replies: PageComment[] };

export type ThreadFilterValue = "open" | "resolved" | "all";

export const THREAD_FILTER_VALUES: readonly ThreadFilterValue[] = [
  "open",
  "resolved",
  "all",
];

export function isThreadFilterValue(value: string): value is ThreadFilterValue {
  return (THREAD_FILTER_VALUES as readonly string[]).includes(value);
}

// Guards against reply cycles or absurdly deep chains in bad data.
const MAX_REPLY_DEPTH = 32;

/** The id of the top-level comment a comment belongs to, or null when its chain is broken. */
function rootIdOf(comment: PageComment, byId: Map<string, PageComment>) {
  let current = comment;
  for (let depth = 0; depth < MAX_REPLY_DEPTH; depth++) {
    // `== null` also treats rows without the wave-2 column (undefined) as top-level.
    if (current.parent_id == null) return current.id;
    const parent = byId.get(current.parent_id);
    if (!parent) return null;
    current = parent;
  }
  return null;
}

/**
 * Top-level comments (`parent_id` null) oldest first, each with its replies oldest first.
 *
 * - A reply to a reply (e.g. an agent answering a reply over MCP) is flattened into
 *   the thread of its top-level comment.
 * - A reply whose parent (or any ancestor) is not in `comments` is dropped: its
 *   thread was deleted (the cascade removes it shortly) or is not loaded.
 */
export function groupThreads(comments: PageComment[]): Thread[] {
  const byId = new Map<string, PageComment>();
  for (const comment of comments) byId.set(comment.id, comment);

  const roots: PageComment[] = [];
  const repliesByRoot = new Map<string, PageComment[]>();
  for (const comment of comments) {
    if (comment.parent_id == null) {
      roots.push(comment);
      continue;
    }
    const rootId = rootIdOf(comment, byId);
    if (rootId === null) continue;
    const replies = repliesByRoot.get(rootId);
    if (replies) replies.push(comment);
    else repliesByRoot.set(rootId, [comment]);
  }

  roots.sort(byCreatedAt);
  return roots.map((comment) => ({
    comment,
    replies: (repliesByRoot.get(comment.id) ?? []).sort(byCreatedAt),
  }));
}

/** Threads matching the filter: by the `resolved` flag of the top-level comment. */
export function filterThreads(
  threads: Thread[],
  filter: ThreadFilterValue,
): Thread[] {
  if (filter === "all") return threads;
  const resolved = filter === "resolved";
  return threads.filter((thread) => thread.comment.resolved === resolved);
}

/** Open and resolved thread counts (the AGENTS.md counting rule: replies never count). */
export function countThreads(threads: Thread[]) {
  let open = 0;
  let resolved = 0;
  for (const thread of threads) {
    if (thread.comment.resolved) resolved++;
    else open++;
  }
  return { open, resolved };
}

/** The anchor when it has a quotable passage, else null (tolerates malformed jsonb). */
export function quotableAnchor(anchor: Anchor | null | undefined) {
  if (!anchor || typeof anchor.exact !== "string") return null;
  return anchor.exact.trim().length > 0 ? anchor : null;
}
