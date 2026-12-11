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
  viewCount: number;
  updatedAt: string;
  /** Wave 4: when the page is deleted automatically (null or absent = never). */
  expiresAt?: string | null;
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
  /** Wave 2: the top-level comment this one replies to (one level of threading). */
  parentId: string | null;
  /** Wave 2: text quote of the selected passage (replies inherit their parent's). */
  anchor: Anchor | null;
  /** Wave 2: `agent` for replies posted through MCP. */
  source: CommentSource;
  /** Wave 2: the page version the comment was made on. */
  version: number | null;
};

/** Wave 2: a text-quote selector of a passage in the page. */
export type Anchor = { exact: string; prefix?: string; suffix?: string };

export type CommentSource = "web" | "agent";

export type PublishInput = {
  title: string;
  content: string;
  format: PageFormat;
  /** Default `unlisted` on create; unchanged on republish when omitted. */
  visibility?: PageVisibility;
  /** One of the caller's slugs: publish a new version of that page. */
  slug?: string;
  /** Wave 4: delete the page automatically after this many days (1 to 365). */
  expiresInDays?: number;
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

// ---------------------------------------------------------------------------
// Wave 2
// ---------------------------------------------------------------------------

export type PageVersionRow = Database["public"]["Tables"]["page_versions"]["Row"];

export type PageVersion = {
  version: number;
  sizeBytes: number;
  createdAt: string;
  /** True for the page's current version. */
  current: boolean;
  /** `<origin>/raw/<slug>?v=<version>` */
  rawUrl: string;
};

export type SearchResult = PageSummary & {
  /** Short excerpt with the matches wrapped in « and ». */
  snippet: string;
  rank: number;
};

/** An unresolved top-level comment on one of the caller's pages, with its replies. */
export type FeedbackItem = Comment & {
  pageSlug: string;
  pageTitle: string;
  pageUrl: string;
  /** The page's current version (compare with `version` to see if the comment predates a fix). */
  pageVersion: number;
  replies: Comment[];
};

// Wave 2 signatures. Each lives in its own file and is imported directly from it:
//
// lib/pages/versions.ts
//   listVersions(supabase: Supabase, slug: string, opts?: OriginOption): Promise<PageVersion[]>      // newest first
//   rollbackPage(supabase: Supabase, slug: string, version: number, opts?: OriginOption): Promise<PublishResult>  // publishes that version's content as a new version
// lib/pages/search.ts
//   searchPages(supabase: Supabase, query: string, opts?: { limit?: number } & OriginOption): Promise<SearchResult[]>  // own pages + public pages
// lib/pages/feedback.ts
//   listOpenFeedback(supabase: Supabase, opts?: { slug?: string } & OriginOption): Promise<FeedbackItem[]>  // oldest first
//   replyToComment(supabase: Supabase, commentId: string, body: string): Promise<Comment>           // source 'agent', same page and anchor
//   resolveComment(supabase: Supabase, commentId: string): Promise<Comment>
//
// Wave 2 changes to wave 1 functions (lib/pages/index.ts):
//   publishPage also inserts a page_versions row and sets content_text (plain text: tags stripped for HTML, Markdown as text).
//   commentCount counts open top-level comments only (resolved = false and parent_id is null).
//   viewCount comes from pages.view_count; listComments returns the new Comment fields.

// ---------------------------------------------------------------------------
// Wave 4
// ---------------------------------------------------------------------------

/** `text` = full-text (fts), `semantic` = embeddings (match_pages), `hybrid` = reciprocal rank fusion of both. */
export type SearchMode = "text" | "semantic" | "hybrid";

export type RelatedPage = {
  id: string;
  slug: string;
  title: string;
  /** `<origin>/p/<slug>` */
  url: string;
  /** Cosine similarity, 0..1. */
  similarity: number;
};

// Wave 4 signatures:
//
// lib/pages/embed.ts
//   embedPage(supabase: Supabase, pageId: string, text: string): Promise<void>   // calls the `embed` Edge Function with the caller's client and stores pages.embedding; never throws (logs)
// lib/pages/search.ts
//   searchPages(supabase: Supabase, query: string, opts?: { limit?: number; mode?: SearchMode } & OriginOption): Promise<SearchResult[]>  // default mode `hybrid`
// lib/pages/related.ts
//   relatedPages(supabase: Supabase, slug: string, limit?: number, opts?: OriginOption): Promise<RelatedPage[]>
// lib/pages/expiry.ts
//   expiresAtFrom(days: number | undefined): string | null   // validates 1..365, PagesError('invalid') otherwise
