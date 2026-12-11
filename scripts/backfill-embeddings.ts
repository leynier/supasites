/**
 * Embeds the e2e test user's pages that have no embedding yet (pages published before wave 4).
 *
 *   bun scripts/backfill-embeddings.ts
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, E2E_EMAIL and E2E_PASSWORD
 * (from .env.local). Signs in with the publishable key, so RLS limits it to that user's pages and the
 * `embed` Edge Function receives the user's token. Always signs out.
 */
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { embedPage, embeddingText } from "@/lib/pages/embed";
import { loadEnv, requireEnv } from "./lib/env";

async function main() {
  loadEnv();
  const supabase = createClient<Database>(
    requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requireEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } },
  );
  const { data: auth, error: signInError } = await supabase.auth.signInWithPassword({
    email: requireEnv("E2E_EMAIL"),
    password: requireEnv("E2E_PASSWORD"),
  });
  if (signInError || !auth.user) throw new Error(`Sign-in failed: ${signInError?.message ?? "no user"}`);

  try {
    const { data: pages, error } = await supabase
      .from("pages")
      .select("id, title, content_text")
      .eq("owner_id", auth.user.id)
      .is("embedding", null)
      .order("created_at", { ascending: true });
    if (error) throw new Error(`Listing pages failed: ${error.code} ${error.message}`);

    let embedded = 0;
    for (const page of pages) {
      await embedPage(supabase, page.id, embeddingText(page.title, page.content_text));
      const { data: row } = await supabase.from("pages").select("embedding").eq("id", page.id).maybeSingle();
      if (row?.embedding) embedded++;
    }
    console.log(`Embedded ${embedded} of ${pages.length} page(s) without an embedding.`);
    if (embedded < pages.length) process.exitCode = 1;
  } finally {
    await supabase.auth.signOut();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
