import { getPageContent, publishNewVersion } from "./publish";
import { PagesError, getOwnPage, isSlug, originOf, requireUserId, toPagesError } from "./shared";
import type { OriginOption, PageFormat, PageVersion, PublishResult, Supabase } from "./types";

/** Versions of a page the caller can read (RLS decides), newest first. */
export async function listVersions(supabase: Supabase, slug: string, opts?: OriginOption): Promise<PageVersion[]> {
  if (!isSlug(slug)) throw new PagesError("not_found", "Page not found.");
  const { data: page, error: pageError } = await supabase
    .from("pages")
    .select("id, slug, version")
    .eq("slug", slug)
    .maybeSingle();
  if (pageError) throw toPagesError("get page for versions", pageError);
  if (!page) throw new PagesError("not_found", "Page not found.");

  const { data, error } = await supabase
    .from("page_versions")
    .select("version, size_bytes, created_at")
    .eq("page_id", page.id)
    .order("version", { ascending: false });
  if (error) throw toPagesError("list versions", error);

  const origin = originOf(opts);
  return data.map((row) => ({
    version: row.version,
    sizeBytes: row.size_bytes,
    createdAt: row.created_at,
    current: row.version === page.version,
    rawUrl: `${origin}/raw/${page.slug}?v=${row.version}`,
  }));
}

/** Publishes the content of an older version of one of the caller's pages as a new version. */
export async function rollbackPage(
  supabase: Supabase,
  slug: string,
  version: number,
  opts?: OriginOption,
): Promise<PublishResult> {
  const uid = await requireUserId(supabase);
  const page = await getOwnPage(supabase, uid, slug);
  if (!Number.isInteger(version) || version < 1) throw new PagesError("invalid", "Version must be a positive integer.");
  if (version === page.version) throw new PagesError("invalid", `Version ${version} is already the current version.`);
  if (version > page.version) throw new PagesError("not_found", "That version does not exist.");

  const { data: row, error } = await supabase
    .from("page_versions")
    .select("version")
    .eq("page_id", page.id)
    .eq("version", version)
    .maybeSingle();
  if (error) throw toPagesError("get version for rollback", error);
  if (!row) throw new PagesError("not_found", "That version does not exist.");

  const format = page.format as PageFormat;
  const { content } = await getPageContent(
    supabase,
    { id: page.id, ownerId: page.owner_id, format, version: page.version, title: page.title },
    version,
  );
  return publishNewVersion(supabase, page, { title: page.title, content }, originOf(opts), "rollback");
}
