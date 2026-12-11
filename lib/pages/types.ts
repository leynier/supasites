import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/** Any Supabase client (server, browser or per-request MCP client); RLS applies to whoever it represents. */
export type Supabase = SupabaseClient<Database>;

export type PageRow = Database["public"]["Tables"]["pages"]["Row"];
export type CommentRow = Database["public"]["Tables"]["comments"]["Row"];

export type PageFormat = "html" | "markdown";
export type PageVisibility = "public" | "unlisted" | "private";

export const PAGE_FORMATS = ["html", "markdown"] as const satisfies readonly PageFormat[];
export const PAGE_VISIBILITIES = ["public", "unlisted", "private"] as const satisfies readonly PageVisibility[];

export type PageSummary = {
  id: string;
  slug: string;
  title: string;
  format: PageFormat;
  visibility: PageVisibility;
  version: number;
  /** `<origin>/p/<slug>` */
  url: string;
  /** Open top-level comments (replies and resolved comments are not counted). */
  commentCount: number;
  /** 0 until wave 2 adds pages.view_count. */
  viewCount: number;
  updatedAt: string;
};

/** A page plus the fields that only matter to its owner and the viewer. */
export type PageDetail = PageSummary & {
  ownerId: string;
  ownerName: string | null;
  ownerAvatar: string | null;
  sizeBytes: number;
  createdAt: string;
  /** `<origin>/raw/<slug>` */
  rawUrl: string;
};

/** What getPageContent needs to find a page's objects; a PageDetail satisfies it. */
export type PageRef = { id: string; ownerId: string; format: PageFormat; version: number; title?: string };

export type PageContent = {
  version: number;
  format: PageFormat;
  /** The stored source (HTML or Markdown). */
  content: string;
  /** Ready-to-serve HTML: HTML as is, Markdown rendered into a minimal readable document. */
  html: string;
};

export type Comment = {
  id: string;
  pageId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string | null;
  body: string;
  resolved: boolean;
  createdAt: string;
};

export type PublishInput = {
  title: string;
  content: string;
  format: PageFormat;
  /** Default `unlisted` on create; unchanged on republish when omitted. */
  visibility?: PageVisibility;
  /** One of the caller's slugs: publish a new version of that page. */
  slug?: string;
};

export type PublishResult = PageSummary & { created: boolean };

/** Options every function that builds URLs accepts; falls back to NEXT_PUBLIC_SITE_URL. */
export type OriginOption = { origin?: string };

/** Errors thrown by lib/pages carry a short user-facing message and a stable code. */
export type PagesErrorCode = "not_found" | "forbidden" | "invalid" | "unauthenticated" | "conflict" | "internal";

// Wave 1 signatures implemented in lib/pages/index.ts:
//
// publishPage(supabase: Supabase, input: PublishInput, opts?: OriginOption): Promise<PublishResult>
// listPages(supabase: Supabase, opts?: { limit?: number } & OriginOption): Promise<PageSummary[]>   // the caller's own pages, newest first
// getPage(supabase: Supabase, slug: string, opts?: OriginOption): Promise<PageDetail | null>        // null when missing or not visible
// getPageContent(supabase: Supabase, page: PageRef, version?: number): Promise<PageContent>        // version defaults to page.version
// setVisibility(supabase: Supabase, slug: string, visibility: PageVisibility, opts?: OriginOption): Promise<PageSummary>
// deletePage(supabase: Supabase, slug: string): Promise<void>                                        // also removes its Storage objects
// listComments(supabase: Supabase, slug: string): Promise<Comment[]>                                // oldest first
