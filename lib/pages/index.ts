import { assertVisibility } from "./publish";
import {
  BUCKET,
  PAGE_COLUMNS,
  PAGE_WITH_COUNT,
  PagesError,
  countOpenComments,
  embeddedCount,
  getOwnPage,
  isSlug,
  originOf,
  requireUserId,
  toPagesError,
  toSummary,
} from "./shared";
import type {
  Anchor,
  Comment,
  CommentRow,
  CommentSource,
  OriginOption,
  PageDetail,
  PageSummary,
  PageVisibility,
  Supabase,
} from "./types";

export * from "./types";
export { PagesError, siteOrigin } from "./shared";
export { contentToText, escapeHtml, htmlToText, renderMarkdownDocument } from "./render";
export { getPageContent, publishPage } from "./publish";
export { searchPages } from "./search";
export { listVersions, rollbackPage } from "./versions";
export { embedPage, embeddingText } from "./embed";

export const COMMENT_COLUMNS =
  "id, page_id, author_id, author_name, author_avatar, body, resolved, created_at, parent_id, anchor, source, version";

/** The caller's own pages, most recently updated first. */
export async function listPages(supabase: Supabase, opts?: { limit?: number } & OriginOption): Promise<PageSummary[]> {
  const uid = await requireUserId(supabase);
  const requested = Math.floor(Number(opts?.limit ?? 50));
  const limit = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), 100) : 50;
  const { data, error } = await supabase
    .from("pages")
    .select(PAGE_WITH_COUNT)
    .eq("owner_id", uid)
    .eq("comments.resolved", false)
    .is("comments.parent_id", null)
    .order("updated_at", { ascending: false })
    .limit(limit);
  if (error) throw toPagesError("list pages", error);
  const origin = originOf(opts);
  return data.map((row) => toSummary(row, embeddedCount(row.comments), origin));
}

/** A page the caller can read (RLS decides), or null. */
export async function getPage(supabase: Supabase, slug: string, opts?: OriginOption): Promise<PageDetail | null> {
  if (!isSlug(slug)) return null;
  const { data, error } = await supabase
    .from("pages")
    .select(PAGE_WITH_COUNT)
    .eq("slug", slug)
    .eq("comments.resolved", false)
    .is("comments.parent_id", null)
    .maybeSingle();
  if (error) throw toPagesError("get page", error);
  if (!data) return null;

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("user_name, avatar_url")
    .eq("id", data.owner_id)
    .maybeSingle();
  if (profileError) toPagesError("get page owner profile", profileError);

  const origin = originOf(opts);
  return {
    ...toSummary(data, embeddedCount(data.comments), origin),
    ownerId: data.owner_id,
    ownerName: profile?.user_name ?? null,
    ownerAvatar: profile?.avatar_url ?? null,
    sizeBytes: data.size_bytes,
    createdAt: data.created_at,
    rawUrl: `${origin}/raw/${data.slug}`,
  };
}

/** Changes the visibility of one of the caller's pages. */
export async function setVisibility(
  supabase: Supabase,
  slug: string,
  visibility: PageVisibility,
  opts?: OriginOption,
): Promise<PageSummary> {
  assertVisibility(visibility);
  const uid = await requireUserId(supabase);
  if (!isSlug(slug)) throw new PagesError("not_found", "Page not found.");
  const { data, error } = await supabase
    .from("pages")
    .update({ visibility })
    .eq("slug", slug)
    .eq("owner_id", uid)
    .select(PAGE_COLUMNS)
    .maybeSingle();
  if (error) throw toPagesError("set visibility", error);
  if (!data) throw new PagesError("not_found", "Page not found.");
  const commentCount = await countOpenComments(supabase, data.id);
  return toSummary(data, commentCount, originOf(opts));
}

/** Deletes one of the caller's pages and every Storage object it has. */
export async function deletePage(supabase: Supabase, slug: string): Promise<void> {
  const uid = await requireUserId(supabase);
  const page = await getOwnPage(supabase, uid, slug);
  const folder = `${page.owner_id}/${page.id}`;
  const bucket = supabase.storage.from(BUCKET);

  for (;;) {
    const { data: objects, error: listError } = await bucket.list(folder, { limit: 1000 });
    if (listError) throw toPagesError("list page objects", listError);
    const paths = (objects ?? []).filter((o) => o.name).map((o) => `${folder}/${o.name}`);
    if (paths.length === 0) break;
    const { error: removeError } = await bucket.remove(paths);
    if (removeError) throw toPagesError("remove page objects", removeError);
    if (paths.length < 1000) break;
  }

  const { data, error } = await supabase.from("pages").delete().eq("id", page.id).select("id");
  if (error) throw toPagesError("delete page", error);
  if (!data?.length) throw new PagesError("not_found", "Page not found.");
}

/** Maps a comments row (selected with COMMENT_COLUMNS) to the Comment contract type. */
export function toComment(
  row: Pick<
    CommentRow,
    | "id" | "page_id" | "author_id" | "author_name" | "author_avatar" | "body" | "resolved" | "created_at"
    | "parent_id" | "anchor" | "source" | "version"
  >,
): Comment {
  return {
    id: row.id,
    pageId: row.page_id,
    authorId: row.author_id,
    authorName: row.author_name,
    authorAvatar: row.author_avatar,
    body: row.body,
    resolved: row.resolved,
    createdAt: row.created_at,
    parentId: row.parent_id,
    anchor: (row.anchor as Anchor | null) ?? null,
    source: row.source as CommentSource,
    version: row.version,
  };
}

/** Comments of a page the caller can read, oldest first. */
export async function listComments(supabase: Supabase, slug: string): Promise<Comment[]> {
  if (!isSlug(slug)) throw new PagesError("not_found", "Page not found.");
  const { data: page, error: pageError } = await supabase.from("pages").select("id").eq("slug", slug).maybeSingle();
  if (pageError) throw toPagesError("get page for comments", pageError);
  if (!page) throw new PagesError("not_found", "Page not found.");
  const { data, error } = await supabase
    .from("comments")
    .select(COMMENT_COLUMNS)
    .eq("page_id", page.id)
    .order("created_at", { ascending: true });
  if (error) throw toPagesError("list comments", error);
  return data.map(toComment);
}
