import { PagesError, siteOrigin, toPagesError } from "./shared";
import type { OriginOption, PageFormat, PageVisibility, SearchMode, SearchResult, Supabase } from "./types";

const MAX_QUERY_CHARS = 200;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;
/** gte-small embeddings (matches `pages.embedding vector(384)`). */
const EMBEDDING_DIMENSIONS = 384;
/** Reciprocal rank fusion constant. */
const RRF_K = 60;
/** Semantic hits below this cosine similarity are noise (gte-small scores unrelated texts around 0.7). */
export const MIN_SIMILARITY = 0.78;
const SNIPPET_CHARS = 160;

const SEARCH_MODES = ["text", "semantic", "hybrid"] as const satisfies readonly SearchMode[];

function clampLimit(limit: number | undefined): number {
  if (typeof limit !== "number" || !Number.isFinite(limit)) return DEFAULT_LIMIT;
  return Math.min(Math.max(Math.trunc(limit), 1), MAX_LIMIT);
}

type SearchContext = { supabase: Supabase; q: string; limit: number; origin: string };

/** Full-text search (`search_pages` RPC); the snippet wraps matches in « and ». */
async function textSearch({ supabase, q, limit, origin }: SearchContext): Promise<SearchResult[]> {
  const { data: hits, error } = await supabase.rpc("search_pages", { q, match_limit: limit });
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

/** Embeds the query with the `embed` Edge Function using the caller's client (it needs a user JWT). */
async function embedQuery(supabase: Supabase, q: string): Promise<number[]> {
  const { data, error } = await supabase.functions.invoke<{ embedding?: unknown }>("embed", { body: { text: q } });
  if (error) {
    const context = (error as { context?: unknown }).context;
    const status = context instanceof Response ? context.status : undefined;
    throw new Error(`embed function failed${status ? ` (${status})` : ""}: ${error.message}`);
  }
  const embedding = data?.embedding;
  if (
    !Array.isArray(embedding) ||
    embedding.length !== EMBEDDING_DIMENSIONS ||
    !embedding.every((n) => typeof n === "number" && Number.isFinite(n))
  ) {
    throw new Error(`embed function returned ${Array.isArray(embedding) ? embedding.length : "no"} numbers`);
  }
  return embedding as number[];
}

type SemanticHit = { id: string; similarity: number };

/**
 * Nearest pages to the query among the caller's own pages and public pages, best first, above MIN_SIMILARITY.
 * Returns null (logged) on any failure, so callers degrade to full-text search.
 */
async function semanticHits(supabase: Supabase, q: string, limit: number): Promise<SemanticHit[] | null> {
  try {
    const embedding = await embedQuery(supabase, q);
    const { data, error } = await supabase.rpc("match_pages", {
      query_embedding: JSON.stringify(embedding),
      match_count: limit,
    });
    if (error) {
      console.error("[lib/pages] searchPages.match_pages failed", { code: error.code, message: error.message });
      return null;
    }
    return (data ?? [])
      .map((h) => ({ id: h.id, similarity: Number(h.similarity) || 0 }))
      .filter((h) => h.similarity >= MIN_SIMILARITY);
  } catch (e) {
    console.error("[lib/pages] semantic search unavailable, using full-text search", {
      message: e instanceof Error ? e.message : String(e),
    });
    return null;
  }
}

function excerpt(text: string | null): string {
  const flat = (text ?? "").replace(/\s+/g, " ").trim();
  return flat.length > SNIPPET_CHARS ? `${flat.slice(0, SNIPPET_CHARS - 1)}…` : flat;
}

/** Full rows plus open top-level comment counts for semantic hits, in hit order; rank = similarity. */
async function hydrate(supabase: Supabase, hits: SemanticHit[], origin: string): Promise<SearchResult[]> {
  if (!hits.length) return [];
  const { data, error } = await supabase
    .from("pages")
    .select(
      "id, slug, title, format, visibility, version, view_count, updated_at, expires_at, content_text, comments(count)",
    )
    .in(
      "id",
      hits.map((h) => h.id),
    )
    .eq("comments.resolved", false)
    .is("comments.parent_id", null);
  if (error) throw toPagesError("searchPages.semanticRows", error);

  const rows = new Map(data.map((r) => [r.id, r]));
  const results: SearchResult[] = [];
  for (const hit of hits) {
    const row = rows.get(hit.id);
    if (!row) continue;
    results.push({
      id: row.id,
      slug: row.slug,
      title: row.title,
      format: row.format as PageFormat,
      visibility: row.visibility as PageVisibility,
      version: row.version,
      url: `${origin}/p/${row.slug}`,
      commentCount: row.comments?.[0]?.count ?? 0,
      viewCount: row.view_count ?? 0,
      updatedAt: row.updated_at,
      expiresAt: row.expires_at,
      snippet: excerpt(row.content_text),
      rank: hit.similarity,
    });
  }
  return results;
}

/** Reciprocal rank fusion of the full-text and semantic rankings; rank = fused score. */
function fuse(text: SearchResult[], semantic: SearchResult[], limit: number): SearchResult[] {
  const merged = new Map<string, { result: SearchResult; score: number }>();
  const add = (list: SearchResult[]) =>
    list.forEach((result, i) => {
      const score = 1 / (RRF_K + i + 1);
      const seen = merged.get(result.id);
      if (seen) seen.score += score;
      else merged.set(result.id, { result, score });
    });
  // Full text first, so a page found by both keeps its « » snippet.
  add(text);
  add(semantic);
  return [...merged.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ result, score }) => ({ ...result, rank: Number(score.toFixed(6)) }));
}

/**
 * Searches the caller's own pages plus public pages, best match first.
 * - `text`: full text with `websearch_to_tsquery` syntax (quoted phrases, `or`, `-word`); the snippet wraps matches in « and ».
 * - `semantic`: by meaning (embeddings); the snippet is the start of the page text and rank is the similarity.
 * - `hybrid` (default): both, merged with reciprocal rank fusion.
 * Semantic search needs a signed-in caller; any semantic failure degrades to full-text results.
 */
export async function searchPages(
  supabase: Supabase,
  query: string,
  opts?: { limit?: number; mode?: SearchMode } & OriginOption,
): Promise<SearchResult[]> {
  const q = (typeof query === "string" ? query : "").trim();
  if (!q) return [];
  if (q.length > MAX_QUERY_CHARS) {
    throw new PagesError("invalid", `The search query must be at most ${MAX_QUERY_CHARS} characters.`);
  }
  const mode = opts?.mode ?? "hybrid";
  if (!(SEARCH_MODES as readonly string[]).includes(mode)) {
    throw new PagesError("invalid", "Search mode must be text, semantic or hybrid.");
  }
  const ctx: SearchContext = { supabase, q, limit: clampLimit(opts?.limit), origin: siteOrigin(opts?.origin) };

  if (mode === "text") return textSearch(ctx);

  if (mode === "semantic") {
    const hits = await semanticHits(supabase, q, ctx.limit);
    return hits ? hydrate(supabase, hits, ctx.origin) : textSearch(ctx);
  }

  const [text, hits] = await Promise.all([textSearch(ctx), semanticHits(supabase, q, ctx.limit)]);
  if (!hits?.length) return text;
  const known = new Set(text.map((r) => r.id));
  let extra: SearchResult[];
  try {
    extra = await hydrate(
      supabase,
      hits.filter((h) => !known.has(h.id)),
      ctx.origin,
    );
  } catch (e) {
    console.error("[lib/pages] semantic search rows unavailable, using full-text search", e);
    return text;
  }
  const byId = new Map([...text, ...extra].map((r) => [r.id, r]));
  const semantic = hits.map((h) => byId.get(h.id)).filter((r): r is SearchResult => !!r);
  return fuse(text, semantic, ctx.limit);
}
