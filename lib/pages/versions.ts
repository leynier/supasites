// STUB written by the orchestrator; the versions subagent replaces the bodies and keeps the signatures.
import { PagesError } from "./shared";
import type { OriginOption, PageVersion, PublishResult, Supabase } from "./types";

export async function listVersions(supabase: Supabase, slug: string, opts?: OriginOption): Promise<PageVersion[]> {
  void supabase; void slug; void opts;
  throw new PagesError("internal", "Not implemented yet");
}

export async function rollbackPage(supabase: Supabase, slug: string, version: number, opts?: OriginOption): Promise<PublishResult> {
  void supabase; void slug; void version; void opts;
  throw new PagesError("internal", "Not implemented yet");
}
