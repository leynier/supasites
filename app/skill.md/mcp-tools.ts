import { siteOrigin } from "@/lib/pages/shared";

/**
 * The MCP tools as documented in /skill.md and /llms.txt.
 * Keep this list in sync by hand with the registrations in `lib/mcp/server.ts`.
 */
export const MCP_TOOLS = [
  { name: "whoami", args: "", summary: "Show the SupaSites account you are signed in as." },
  {
    name: "publish_page",
    args: "title, content, format (html | markdown), visibility?, slug?",
    summary: "Publish an HTML or Markdown page and get its link; pass `slug` to publish a new version of one of your pages.",
  },
  { name: "list_pages", args: "limit?", summary: "List your pages, newest first, with URL, visibility, version and open comment count." },
  { name: "get_page", args: "slug", summary: "Get one page with its URL, version, open comment count and newest open comments." },
  { name: "set_visibility", args: "slug, visibility", summary: "Make a page public, unlisted or private." },
  { name: "delete_page", args: "slug, confirm (= slug)", summary: "Permanently delete a page with all its versions and comments." },
  { name: "list_comments", args: "slug", summary: "List every comment on a page, oldest first, resolved or not." },
  { name: "list_versions", args: "slug", summary: "List every version of a page, newest first, with a raw URL for each." },
  { name: "rollback_page", args: "slug, version", summary: "Restore an older version by publishing it again as a new version." },
  { name: "search_pages", args: "query, limit?", summary: "Full-text search over your pages and public pages." },
  {
    name: "list_open_feedback",
    args: "slug?",
    summary: "List unresolved comments on your pages, grouped by page, with the quoted passage each one is anchored to.",
  },
  { name: "reply_to_comment", args: "comment_id, body", summary: "Reply to a reader's comment; the reply is marked as from an agent." },
  { name: "resolve_comment", args: "comment_id", summary: "Mark a comment as resolved once its feedback is addressed." },
] as const;

/** The app origin: NEXT_PUBLIC_SITE_URL, else the public origin of the request (forwarded host and proto win). */
export function originFor(request: Request): string {
  const first = (value: string | null) => value?.split(",")[0]?.trim() || undefined;
  const url = new URL(request.url);
  const host = first(request.headers.get("x-forwarded-host")) ?? first(request.headers.get("host"));
  const proto = first(request.headers.get("x-forwarded-proto")) ?? url.protocol.replace(/:$/, "");
  return siteOrigin(host ? `${proto}://${host}` : url.origin);
}

export const DOC_CACHE_HEADERS = {
  "Cache-Control": "public, max-age=300",
  "Access-Control-Allow-Origin": "*",
  "X-Content-Type-Options": "nosniff",
} as const;
