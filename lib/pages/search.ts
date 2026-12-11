import { PagesError, siteOrigin, toPagesError } from "./shared";
import type { OriginOption, PageFormat, PageVisibility, SearchResult, Supabase } from "./types";

const MAX_QUERY_CHARS = 200;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

function clampLimit(limit: number | undefined): number {
  if (typeof limit !== "number" || !Number.isFinite(limit)) return DEFAULT_LIMIT;
  return Math.min(Math.max(Math.trunc(limit), 1), MAX_LIMIT);
}

/**
 * Full-text search over the caller's own pages plus public pages, best match first.
 * Uses `websearch_to_tsquery` syntax (quoted phrases, `or`, `-word`); the snippet wraps matches in « and ».
 */
export async function searchPages(
  supabase: Supabase,
  query: string,
  opts?: { limit?: number } & OriginOption,
): Promise<SearchResult[]> {
  const q = (typeof query === "string" ? query : "").trim();
  if (!q) return [];
  if (q.length > MAX_QUERY_CHARS) {
    throw new PagesError("invalid", `The search query must be at most ${MAX_QUERY_CHARS} characters.`);
  }

  const { data: hits, error } = await supabase.rpc("search_pages", { q, match_limit: clampLimit(opts?.limit) });
  if (error) throw toPagesError("searchPages", error);
  if (!hits?.length) return [];

  const ids = hits.map((h) => h.id);
  const { data: open, error: countError } = await supabase
    .from("comments")
    .select("page_id")
    .in("page_id", ids)
    .eq("resolved", false)
    .is("parent_id", null);
  if (countError) throw toPagesError("searchPages.commentCount", countError);

  const counts = new Map<string, number>();
  for (const c of open ?? []) counts.set(c.page_id, (counts.get(c.page_id) ?? 0) + 1);

  const origin = siteOrigin(opts?.origin);
  return hits.map((h) => ({
    id: h.id,
    slug: h.slug,
    title: h.title,
    format: h.format as PageFormat,
    visibility: h.visibility as PageVisibility,
    version: h.version,
    url: `${origin}/p/${h.slug}`,
    commentCount: counts.get(h.id) ?? 0,
    viewCount: h.view_count ?? 0,
    updatedAt: h.updated_at,
    snippet: h.snippet ?? "",
    rank: Number(h.rank) || 0,
  }));
}
