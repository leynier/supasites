import type { Supabase } from "./types";

/** gte-small embeddings have 384 dimensions (matches `pages.embedding vector(384)`). */
export const EMBEDDING_DIMENSIONS = 384;
/** How much of `content_text` goes into a page embedding. */
export const EMBEDDING_CONTENT_CHARS = 4000;

/** The text a page is embedded from: its title, a blank line, then the first 4000 characters of its plain text. */
export function embeddingText(title: string, contentText: string | null | undefined): string {
  return `${title}\n\n${(contentText ?? "").slice(0, EMBEDDING_CONTENT_CHARS)}`.trim();
}

function isEmbedding(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length === EMBEDDING_DIMENSIONS &&
    value.every((n) => typeof n === "number" && Number.isFinite(n))
  );
}

/**
 * Embeds `text` with the `embed` Edge Function and stores it in pages.embedding. The caller's client is
 * used for both calls: supabase-js sends its bearer (the `global.headers.Authorization` token or the
 * session token) to the function, and RLS limits the update to the caller's own pages. Never throws:
 * a failure is logged and the page simply stays without an embedding.
 */
export async function embedPage(supabase: Supabase, pageId: string, text: string): Promise<void> {
  try {
    const input = text.trim();
    if (!input) return;
    const { data, error } = await supabase.functions.invoke<{ embedding?: unknown }>("embed", {
      body: { text: input },
    });
    if (error) {
      let detail: unknown;
      const context = (error as { context?: unknown }).context;
      if (context instanceof Response) {
        detail = { status: context.status, body: await context.text().catch(() => "") };
      }
      console.error("[lib/pages] embed page failed", { pageId, name: error.name, message: error.message, detail });
      return;
    }
    const embedding = data?.embedding;
    if (!isEmbedding(embedding)) {
      console.error("[lib/pages] embed page failed", {
        pageId,
        message: `expected ${EMBEDDING_DIMENSIONS} numbers`,
        length: Array.isArray(embedding) ? embedding.length : null,
      });
      return;
    }
    const { data: rows, error: updateError } = await supabase
      .from("pages")
      .update({ embedding: JSON.stringify(embedding) })
      .eq("id", pageId)
      .select("id");
    if (updateError) {
      console.error("[lib/pages] store page embedding failed", {
        pageId,
        code: updateError.code,
        message: updateError.message,
      });
    } else if (!rows?.length) {
      console.error("[lib/pages] store page embedding failed", { pageId, message: "no row updated" });
    }
  } catch (e) {
    console.error("[lib/pages] embed page failed", { pageId, message: e instanceof Error ? e.message : String(e) });
  }
}
