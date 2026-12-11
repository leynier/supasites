import { COMMENT_COLUMNS, toComment } from "./index";
import { broadcastPageUpdated } from "./live";
import { PagesError, isSlug, requireUserId, siteOrigin, toPagesError } from "./shared";
import type { Comment, FeedbackItem, OriginOption, Supabase } from "./types";

/** Top-level comments returned by listOpenFeedback, at most. */
const MAX_FEEDBACK_ITEMS = 100;
const MAX_BODY_CHARS = 2000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function requireCommentId(commentId: unknown): string {
  if (typeof commentId !== "string" || !UUID_RE.test(commentId.trim())) {
    throw new PagesError("not_found", "Comment not found.");
  }
  return commentId.trim().toLowerCase();
}

/** Tells viewers of the comment's page that its feedback changed. Never throws. */
async function broadcastFeedback(supabase: Supabase, pageId: string): Promise<void> {
  const { data: page, error } = await supabase.from("pages").select("slug, version").eq("id", pageId).maybeSingle();
  if (error || !page) {
    if (error) console.error(`[pages] get page for feedback broadcast failed: ${error.code} ${error.message}`);
    return;
  }
  await broadcastPageUpdated(supabase, page.slug, page.version, "feedback");
}

function normalizeBody(body: unknown): string {
  if (typeof body !== "string") throw new PagesError("invalid", "A reply needs some text.");
  const trimmed = body.trim();
  if (!trimmed) throw new PagesError("invalid", "A reply needs some text.");
  if (trimmed.length > MAX_BODY_CHARS) {
    throw new PagesError("invalid", `A reply can have at most ${MAX_BODY_CHARS} characters.`);
  }
  return trimmed;
}

/**
 * Unresolved top-level comments on the caller's pages (or on one of them with `slug`), oldest first,
 * each with its replies (oldest first). At most 100 comments; two queries (three with an unknown slug).
 */
export async function listOpenFeedback(supabase: Supabase, opts?: { slug?: string } & OriginOption): Promise<FeedbackItem[]> {
  const uid = await requireUserId(supabase);
  const origin = siteOrigin(opts?.origin);
  const slug = opts?.slug;
  if (slug !== undefined && !isSlug(slug)) throw new PagesError("not_found", "Page not found.");

  // 1. Open top-level comments with their page, filtered on the page owner (RLS alone would also show
  //    comments on other people's public pages).
  let query = supabase
    .from("comments")
    .select(`${COMMENT_COLUMNS}, page:pages!inner(slug, title, version, owner_id)`)
    .eq("resolved", false)
    .is("parent_id", null)
    .eq("page.owner_id", uid);
  if (slug !== undefined) query = query.eq("page.slug", slug);
  const { data: topLevel, error } = await query
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(MAX_FEEDBACK_ITEMS);
  if (error) throw toPagesError("list open feedback", error);

  if (!topLevel.length) {
    if (slug !== undefined) {
      const { data: page, error: pageError } = await supabase
        .from("pages")
        .select("id")
        .eq("slug", slug)
        .eq("owner_id", uid)
        .maybeSingle();
      if (pageError) throw toPagesError("get page for feedback", pageError);
      if (!page) throw new PagesError("not_found", "Page not found.");
    }
    return [];
  }

  // 2. Replies to those comments.
  const { data: replies, error: repliesError } = await supabase
    .from("comments")
    .select(COMMENT_COLUMNS)
    .in(
      "parent_id",
      topLevel.map((c) => c.id),
    )
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
  if (repliesError) throw toPagesError("list feedback replies", repliesError);

  const repliesByParent = new Map<string, Comment[]>();
  for (const row of replies) {
    const reply = toComment(row);
    if (!reply.parentId) continue;
    const list = repliesByParent.get(reply.parentId);
    if (list) list.push(reply);
    else repliesByParent.set(reply.parentId, [reply]);
  }

  return topLevel.map(({ page, ...row }) => {
    const comment = toComment(row);
    return {
      ...comment,
      pageSlug: page.slug,
      pageTitle: page.title,
      pageUrl: `${origin}/p/${page.slug}`,
      pageVersion: page.version,
      replies: repliesByParent.get(comment.id) ?? [],
    };
  });
}

/**
 * Replies to a comment as the caller with `source: 'agent'`. A reply to a reply goes to its top-level
 * comment. The database trigger sets the author name (with " (agent)"), the anchor and the version.
 */
export async function replyToComment(supabase: Supabase, commentId: string, body: string): Promise<Comment> {
  const id = requireCommentId(commentId);
  const text = normalizeBody(body);
  await requireUserId(supabase);

  const { data: parent, error: parentError } = await supabase
    .from("comments")
    .select("id, page_id, parent_id")
    .eq("id", id)
    .maybeSingle();
  if (parentError) throw toPagesError("get comment for reply", parentError);
  if (!parent) throw new PagesError("not_found", "Comment not found.");

  const { data, error } = await supabase
    .from("comments")
    .insert({
      page_id: parent.page_id,
      parent_id: parent.parent_id ?? parent.id,
      body: text,
      source: "agent",
      // Placeholder: the trigger replaces it with the caller's profile name plus " (agent)".
      author_name: "agent",
    })
    .select(COMMENT_COLUMNS)
    .single();
  if (error) throw toPagesError("reply to comment", error);
  await broadcastFeedback(supabase, data.page_id);
  return toComment(data);
}

/** Marks a comment resolved. Only its author or the page owner can do it. */
export async function resolveComment(supabase: Supabase, commentId: string): Promise<Comment> {
  const id = requireCommentId(commentId);
  await requireUserId(supabase);

  const { data, error } = await supabase
    .from("comments")
    .update({ resolved: true })
    .eq("id", id)
    .select(COMMENT_COLUMNS);
  if (error) throw toPagesError("resolve comment", error);
  if (data.length) {
    await broadcastFeedback(supabase, data[0].page_id);
    return toComment(data[0]);
  }

  // Zero rows: RLS hid the row from the update. Tell "not yours" apart from "does not exist".
  const { data: visible, error: readError } = await supabase.from("comments").select("id").eq("id", id).maybeSingle();
  if (readError) throw toPagesError("get comment for resolve", readError);
  if (visible) throw new PagesError("forbidden", "Only the comment author or the page owner can resolve it.");
  throw new PagesError("not_found", "Comment not found.");
}
