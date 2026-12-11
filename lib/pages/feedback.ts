// STUB written by the orchestrator; the feedback subagent replaces the bodies and keeps the signatures.
import { PagesError } from "./shared";
import type { Comment, FeedbackItem, OriginOption, Supabase } from "./types";

export async function listOpenFeedback(supabase: Supabase, opts?: { slug?: string } & OriginOption): Promise<FeedbackItem[]> {
  void supabase; void opts;
  throw new PagesError("internal", "Not implemented yet");
}

export async function replyToComment(supabase: Supabase, commentId: string, body: string): Promise<Comment> {
  void supabase; void commentId; void body;
  throw new PagesError("internal", "Not implemented yet");
}

export async function resolveComment(supabase: Supabase, commentId: string): Promise<Comment> {
  void supabase; void commentId;
  throw new PagesError("internal", "Not implemented yet");
}
