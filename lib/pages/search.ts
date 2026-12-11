// STUB written by the orchestrator; the search subagent replaces the body and keeps the signature.
import { PagesError } from "./shared";
import type { OriginOption, SearchResult, Supabase } from "./types";

export async function searchPages(supabase: Supabase, query: string, opts?: { limit?: number } & OriginOption): Promise<SearchResult[]> {
  void supabase; void query; void opts;
  throw new PagesError("internal", "Not implemented yet");
}
