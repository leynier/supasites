// STUB written by the orchestrator so every subagent compiles against the same exports.
// The pages-service subagent replaces these bodies; it must keep every export name and signature.
import type {
  Comment,
  OriginOption,
  PageContent,
  PageDetail,
  PageRef,
  PagesErrorCode,
  PageSummary,
  PageVisibility,
  PublishInput,
  PublishResult,
  Supabase,
} from "./types";

export * from "./types";

/** Thrown by every lib/pages function; `message` is short and safe to show to users. */
export class PagesError extends Error {
  constructor(
    public readonly code: PagesErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "PagesError";
  }
}

/** The app origin without a trailing slash: NEXT_PUBLIC_SITE_URL, else `fallback`, else http://localhost:3000. */
export function siteOrigin(fallback?: string): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || fallback || "http://localhost:3000").replace(/\/+$/, "");
}

const notImplemented = (): never => {
  throw new PagesError("internal", "Not implemented yet");
};

export async function publishPage(supabase: Supabase, input: PublishInput, opts?: OriginOption): Promise<PublishResult> {
  void supabase; void input; void opts;
  return notImplemented();
}

export async function listPages(supabase: Supabase, opts?: { limit?: number } & OriginOption): Promise<PageSummary[]> {
  void supabase; void opts;
  return notImplemented();
}

export async function getPage(supabase: Supabase, slug: string, opts?: OriginOption): Promise<PageDetail | null> {
  void supabase; void slug; void opts;
  return notImplemented();
}

export async function getPageContent(supabase: Supabase, page: PageRef, version?: number): Promise<PageContent> {
  void supabase; void page; void version;
  return notImplemented();
}

export async function setVisibility(supabase: Supabase, slug: string, visibility: PageVisibility, opts?: OriginOption): Promise<PageSummary> {
  void supabase; void slug; void visibility; void opts;
  return notImplemented();
}

export async function deletePage(supabase: Supabase, slug: string): Promise<void> {
  void supabase; void slug;
  return notImplemented();
}

export async function listComments(supabase: Supabase, slug: string): Promise<Comment[]> {
  void supabase; void slug;
  return notImplemented();
}
