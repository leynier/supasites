import { embedPage, embeddingText } from "./embed";
import { expiresAtFrom } from "./expiry";
import { broadcastPageUpdated, type PageUpdateReason } from "./live";
import { contentToText, renderMarkdownDocument } from "./render";
import {
  BUCKET,
  MAX_CONTENT_BYTES,
  MAX_TITLE_CHARS,
  PAGE_COLUMNS,
  PagesError,
  contentTypeFor,
  countOpenComments,
  generateSlug,
  getOwnPage,
  objectPath,
  originOf,
  requireUserId,
  toPagesError,
  toSummary,
  utf8Bytes,
  type PageFields,
} from "./shared";
import {
  PAGE_FORMATS,
  PAGE_VISIBILITIES,
  type OriginOption,
  type PageContent,
  type PageFormat,
  type PageRef,
  type PageVisibility,
  type PublishInput,
  type PublishResult,
  type Supabase,
} from "./types";

export function normalizeTitle(title: unknown): string {
  if (typeof title !== "string") throw new PagesError("invalid", "A title is required.");
  const trimmed = title.replace(/\s+/g, " ").trim();
  if (!trimmed) throw new PagesError("invalid", "A title is required.");
  return Array.from(trimmed).slice(0, MAX_TITLE_CHARS).join("").trim();
}

export function assertVisibility(visibility: unknown): asserts visibility is PageVisibility {
  if (!(PAGE_VISIBILITIES as readonly unknown[]).includes(visibility)) {
    throw new PagesError("invalid", "Visibility must be public, unlisted or private.");
  }
}

function assertContentSize(bytes: Uint8Array) {
  if (bytes.byteLength > MAX_CONTENT_BYTES) throw new PagesError("invalid", "Content is larger than 2 MB.");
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

async function insertVersionRow(
  supabase: Supabase,
  pageId: string,
  version: number,
  storagePath: string,
  sizeBytes: number,
) {
  return supabase
    .from("page_versions")
    .insert({ page_id: pageId, version, storage_path: storagePath, size_bytes: sizeBytes });
}

/**
 * Publishes `content` as version `page.version + 1` of one of the caller's pages: uploads the object, moves
 * the page to the new version (optimistic check on `page.version`), records the version row and refreshes
 * the page embedding. `expiresAt` replaces the expiry when given (undefined keeps it).
 * Shared by publishPage (republish) and rollbackPage.
 */
export async function publishNewVersion(
  supabase: Supabase,
  page: PageFields,
  input: { title: string; content: string; visibility?: PageVisibility; expiresAt?: string | null },
  origin: string,
  reason: PageUpdateReason = "publish",
): Promise<PublishResult> {
  const format = page.format as PageFormat;
  const bytes = utf8Bytes(input.content);
  assertContentSize(bytes);
  const next = page.version + 1;
  const path = objectPath(page.owner_id, page.id, next, format);
  const contentText = contentToText(input.content, format);

  await uploadVersion(supabase, path, bytes, format, true);
  const { data, error } = await supabase
    .from("pages")
    .update({
      version: next,
      title: input.title,
      size_bytes: bytes.byteLength,
      content_text: contentText,
      ...(input.visibility ? { visibility: input.visibility } : {}),
      ...(input.expiresAt !== undefined ? { expires_at: input.expiresAt } : {}),
    })
    .eq("id", page.id)
    .eq("version", page.version)
    .select(PAGE_COLUMNS)
    .maybeSingle();
  if (error) throw toPagesError("update page version", error);
  if (!data) throw new PagesError("conflict", "The page changed while publishing; try again.");

  // The page is already live at the new version; a missing history row only hides it from listVersions.
  const { error: versionError } = await insertVersionRow(supabase, page.id, next, path, bytes.byteLength);
  if (versionError && versionError.code !== "23505") toPagesError("insert page version", versionError);

  const commentCount = await countOpenComments(supabase, data.id);
  await broadcastPageUpdated(supabase, data.slug, data.version, reason);
  // Awaited so semantic search finds the new content when the caller returns; never throws.
  await embedPage(supabase, data.id, embeddingText(data.title, contentText));
  return { ...toSummary(data, commentCount, origin), created: false };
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
  assertContentSize(bytes);
  if (input.visibility !== undefined) assertVisibility(input.visibility);
  const expiresInDays = input.expiresInDays ?? undefined;
  const expiresAt = expiresAtFrom(expiresInDays);

  const uid = await requireUserId(supabase);
  const origin = originOf(opts);

  if (input.slug !== undefined && input.slug !== null && input.slug !== "") {
    const page = await getOwnPage(supabase, uid, input.slug);
    if (page.format !== format) {
      throw new PagesError("invalid", `This page is ${page.format}; republish it with format "${page.format}".`);
    }
    return publishNewVersion(
      supabase,
      page,
      {
        title,
        content: input.content,
        visibility: input.visibility,
        ...(expiresInDays !== undefined ? { expiresAt } : {}),
      },
      origin,
    );
  }

  const contentText = contentToText(input.content, format);
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data, error } = await supabase
      .from("pages")
      .insert({
        slug: generateSlug(),
        title,
        format,
        visibility: input.visibility ?? "unlisted",
        size_bytes: bytes.byteLength,
        content_text: contentText,
        version: 1,
        expires_at: expiresAt,
      })
      .select(PAGE_COLUMNS)
      .single();
    if (error?.code === "23505") continue;
    if (error) throw toPagesError("insert page", error);

    const path = objectPath(data.owner_id, data.id, 1, format);
    let uploaded = false;
    try {
      await uploadVersion(supabase, path, bytes, format, false);
      uploaded = true;
      const { error: versionError } = await insertVersionRow(supabase, data.id, 1, path, bytes.byteLength);
      if (versionError) throw toPagesError("insert page version", versionError);
    } catch (publishError) {
      if (uploaded) {
        const { error: removeError } = await supabase.storage.from(BUCKET).remove([path]);
        if (removeError) toPagesError("remove object after failed publish", removeError);
      }
      const { error: cleanupError } = await supabase.from("pages").delete().eq("id", data.id);
      if (cleanupError) toPagesError("clean up page after failed publish", cleanupError);
      throw publishError;
    }
    await broadcastPageUpdated(supabase, data.slug, data.version, "publish");
    await embedPage(supabase, data.id, embeddingText(data.title, contentText));
    return { ...toSummary(data, 0, origin), created: true };
  }
  throw new PagesError("conflict", "Could not allocate a page link; try again.");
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
