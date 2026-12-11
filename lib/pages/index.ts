import { renderMarkdownDocument } from "./render";
import {
  BUCKET,
  MAX_CONTENT_BYTES,
  MAX_TITLE_CHARS,
  PagesError,
  contentTypeFor,
  generateSlug,
  isSlug,
  objectPath,
  requireUserId,
  siteOrigin,
  toPagesError,
  utf8Bytes,
} from "./shared";
import {
  PAGE_FORMATS,
  PAGE_VISIBILITIES,
  type Anchor,
  type Comment,
  type CommentSource,
  type CommentRow,
  type OriginOption,
  type PageContent,
  type PageDetail,
  type PageFormat,
  type PageRef,
  type PageRow,
  type PageSummary,
  type PageVisibility,
  type PublishInput,
  type PublishResult,
  type Supabase,
} from "./types";

export * from "./types";
export { PagesError, siteOrigin } from "./shared";
export { escapeHtml, renderMarkdownDocument } from "./render";

const PAGE_COLUMNS = "id, owner_id, slug, title, format, visibility, version, size_bytes, created_at, updated_at";
/** Page columns plus the number of open comments (filter with `.eq("comments.resolved", false)`). */
const PAGE_WITH_COUNT = "id, owner_id, slug, title, format, visibility, version, size_bytes, created_at, updated_at, comments(count)";
export const COMMENT_COLUMNS =
  "id, page_id, author_id, author_name, author_avatar, body, resolved, created_at, parent_id, anchor, source, version";

type PageFields = Pick<
  PageRow,
  "id" | "owner_id" | "slug" | "title" | "format" | "visibility" | "version" | "size_bytes" | "created_at" | "updated_at"
>;

const originOf = (opts?: OriginOption) => siteOrigin(opts?.origin);

function toSummary(row: PageFields, commentCount: number, origin: string): PageSummary {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    format: row.format as PageFormat,
    visibility: row.visibility as PageVisibility,
    version: row.version,
    url: `${origin}/p/${row.slug}`,
    commentCount,
    viewCount: 0,
    updatedAt: row.updated_at,
  };
}

const embeddedCount = (comments: { count: number }[] | null | undefined) => comments?.[0]?.count ?? 0;

/** Open top-level comments of one page. */
async function countOpenComments(supabase: Supabase, pageId: string): Promise<number> {
  const { count, error } = await supabase
    .from("comments")
    .select("id", { count: "exact", head: true })
    .eq("page_id", pageId)
    .eq("resolved", false);
  if (error) throw toPagesError("count comments", error);
  return count ?? 0;
}

/** One of the caller's own pages by slug, or not_found. */
async function getOwnPage(supabase: Supabase, uid: string, slug: string): Promise<PageFields> {
  if (!isSlug(slug)) throw new PagesError("not_found", "Page not found.");
  const { data, error } = await supabase
    .from("pages")
    .select(PAGE_COLUMNS)
    .eq("slug", slug)
    .eq("owner_id", uid)
    .maybeSingle();
  if (error) throw toPagesError("get own page", error);
  if (!data) throw new PagesError("not_found", "Page not found.");
  return data;
}

function normalizeTitle(title: unknown): string {
  if (typeof title !== "string") throw new PagesError("invalid", "A title is required.");
  const trimmed = title.replace(/\s+/g, " ").trim();
  if (!trimmed) throw new PagesError("invalid", "A title is required.");
  return Array.from(trimmed).slice(0, MAX_TITLE_CHARS).join("").trim();
}

function assertVisibility(visibility: unknown): asserts visibility is PageVisibility {
  if (!(PAGE_VISIBILITIES as readonly unknown[]).includes(visibility)) {
    throw new PagesError("invalid", "Visibility must be public, unlisted or private.");
  }
}

async function uploadVersion(
  supabase: Supabase,
  path: string,
  bytes: Uint8Array,
  format: PageFormat,
  upsert: boolean,
): Promise<void> {
  const { error } = await supabase.storage.from(BUCKET).upload(path, bytes, {
    contentType: contentTypeFor(format),
    cacheControl: "60",
    upsert,
  });
  if (error) throw toPagesError("upload content", error);
}

/** Creates a page, or a new version of one of the caller's pages when `input.slug` is given. */
export async function publishPage(supabase: Supabase, input: PublishInput, opts?: OriginOption): Promise<PublishResult> {
  const title = normalizeTitle(input?.title);
  const format = input?.format;
  if (!(PAGE_FORMATS as readonly unknown[]).includes(format)) {
    throw new PagesError("invalid", "Format must be html or markdown.");
  }
  if (typeof input.content !== "string" || !input.content.trim()) {
    throw new PagesError("invalid", "Content cannot be empty.");
  }
  const bytes = utf8Bytes(input.content);
  if (bytes.byteLength > MAX_CONTENT_BYTES) throw new PagesError("invalid", "Content is larger than 2 MB.");
  if (input.visibility !== undefined) assertVisibility(input.visibility);

  const uid = await requireUserId(supabase);
  const origin = originOf(opts);

  if (input.slug !== undefined && input.slug !== null && input.slug !== "") {
    const page = await getOwnPage(supabase, uid, input.slug);
    if (page.format !== format) {
      throw new PagesError("invalid", `This page is ${page.format}; republish it with format "${page.format}".`);
    }
    const next = page.version + 1;
    await uploadVersion(supabase, objectPath(page.owner_id, page.id, next, format), bytes, format, true);
    const { data, error } = await supabase
      .from("pages")
      .update({
        version: next,
        title,
        size_bytes: bytes.byteLength,
        ...(input.visibility ? { visibility: input.visibility } : {}),
      })
      .eq("id", page.id)
      .eq("version", page.version)
      .select(PAGE_COLUMNS)
      .maybeSingle();
    if (error) throw toPagesError("update page version", error);
    if (!data) throw new PagesError("conflict", "The page changed while publishing; try again.");
    const commentCount = await countOpenComments(supabase, data.id);
    return { ...toSummary(data, commentCount, origin), created: false };
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const { data, error } = await supabase
      .from("pages")
      .insert({
        slug: generateSlug(),
        title,
        format,
        visibility: input.visibility ?? "unlisted",
        size_bytes: bytes.byteLength,
        version: 1,
      })
      .select(PAGE_COLUMNS)
      .single();
    if (error?.code === "23505") continue;
    if (error) throw toPagesError("insert page", error);

    try {
      await uploadVersion(supabase, objectPath(data.owner_id, data.id, 1, format), bytes, format, false);
    } catch (uploadError) {
      const { error: cleanupError } = await supabase.from("pages").delete().eq("id", data.id);
      if (cleanupError) toPagesError("clean up page after failed upload", cleanupError);
      throw uploadError;
    }
    return { ...toSummary(data, 0, origin), created: true };
  }
  throw new PagesError("conflict", "Could not allocate a page link; try again.");
}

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

/** Downloads a version (default: the current one) and returns its source plus ready-to-serve HTML. */
export async function getPageContent(supabase: Supabase, page: PageRef, version?: number): Promise<PageContent> {
  const v = version ?? page.version;
  if (!Number.isInteger(v) || v < 1 || v > page.version) {
    throw new PagesError("not_found", "That version does not exist.");
  }
  const { data, error } = await supabase.storage.from(BUCKET).download(objectPath(page.ownerId, page.id, v, page.format));
  if (error || !data) {
    const mapped = toPagesError("download content", error);
    throw mapped.code === "internal" || mapped.code === "forbidden"
      ? mapped
      : new PagesError("not_found", "That version does not exist.");
  }
  const content = await data.text();
  const html = page.format === "markdown" ? renderMarkdownDocument(content, page.title ?? "Untitled") : content;
  return { version: v, format: page.format, content, html };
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
