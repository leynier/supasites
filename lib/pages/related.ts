import { PagesError, isSlug, siteOrigin, toPagesError } from "./shared";
import type { OriginOption, RelatedPage, Supabase } from "./types";

const DEFAULT_LIMIT = 5;
const MAX_LIMIT = 20;

function clampLimit(limit: number | undefined): number {
  if (typeof limit !== "number" || !Number.isFinite(limit)) return DEFAULT_LIMIT;
  return Math.min(Math.max(Math.trunc(limit), 1), MAX_LIMIT);
}

/**
 * Pages most similar to `slug` (cosine similarity of their embeddings), among the caller's own pages and
 * public pages, best first. Empty when the page has no embedding yet; not_found when the caller cannot read it.
 */
export async function relatedPages(
  supabase: Supabase,
  slug: string,
  limit = DEFAULT_LIMIT,
  opts?: OriginOption,
): Promise<RelatedPage[]> {
  if (!isSlug(slug)) throw new PagesError("not_found", "Page not found.");
  const { data, error } = await supabase.rpc("related_pages", { p_slug: slug, match_count: clampLimit(limit) });
  if (error) throw toPagesError("relatedPages", error);

  if (!data?.length) {
    // Empty also when the page does not exist or is hidden: tell those apart.
    const { data: page, error: pageError } = await supabase.from("pages").select("id").eq("slug", slug).maybeSingle();
    if (pageError) throw toPagesError("relatedPages.page", pageError);
    if (!page) throw new PagesError("not_found", "Page not found.");
    return [];
  }

  const origin = siteOrigin(opts?.origin);
  return data.map((r) => ({
    id: r.id,
    slug: r.slug,
    title: r.title,
    url: `${origin}/p/${r.slug}`,
    similarity: Math.max(0, Math.min(1, Number(Number(r.similarity).toFixed(4)) || 0)),
  }));
}
