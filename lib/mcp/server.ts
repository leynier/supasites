import type { CallToolResult, McpServer, ServerContext } from "@modelcontextprotocol/server";
import { registerAppTool } from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";
import {
  PAGE_FORMATS,
  PAGE_VISIBILITIES,
  PagesError,
  deletePage,
  getPage,
  listComments,
  listPages,
  publishPage,
  setVisibility,
  siteOrigin,
  type Anchor,
  type Comment,
  type FeedbackItem,
  type PageSummary,
  type Supabase,
} from "@/lib/pages";
import { listVersions, rollbackPage } from "@/lib/pages/versions";
import { searchPages } from "@/lib/pages/search";
import { listOpenFeedback, replyToComment, resolveComment } from "@/lib/pages/feedback";
import { supabaseForToken } from "@/lib/mcp/auth";
import { WIDGET_URI, registerWidget } from "@/lib/mcp/widget";

export const SERVER_INFO = { name: "supasites", version: "1.0.0" } as const;

export const SERVER_INSTRUCTIONS = [
  "SupaSites publishes HTML or Markdown pages and returns a shareable link (<origin>/p/<slug>).",
  "Readers leave comments on a page, often anchored to a quoted passage; read the open ones with list_open_feedback, fix the page, republish it, then reply_to_comment and resolve_comment.",
  "To update a page, call publish_page again with its slug: that publishes a new version at the same URL. list_versions and rollback_page restore an older version.",
  "search_pages finds your pages and public pages by text.",
  "Visibility: public (listed and searchable), unlisted (default; anyone with the link), private (only the owner).",
].join(" ");

/** The app origin for links: NEXT_PUBLIC_SITE_URL, else the request's public origin. */
export function resolveOrigin(requestOrigin: string): string {
  return siteOrigin(requestOrigin);
}

const WIDGET_META = { ui: { resourceUri: WIDGET_URI } };
/** Tools the card widget calls itself (callServerTool) while staying visible to the model. */
const APP_CALLABLE = { visibility: ["model", "app"] as ("model" | "app")[] };

const slugSchema = z.string().trim().min(1).max(64).describe("The page slug, the last part of its URL (<origin>/p/<slug>).");
const visibilitySchema = z
  .enum(PAGE_VISIBILITIES)
  .describe("public: listed and searchable; unlisted: anyone with the link; private: only you.");

function text(message: string, structuredContent?: Record<string, unknown>): CallToolResult {
  return {
    content: [{ type: "text", text: message }],
    ...(structuredContent ? { structuredContent } : {}),
  };
}

function errorResult(message: string): CallToolResult {
  return { isError: true, content: [{ type: "text", text: message }] };
}

/** Runs a tool body with a Supabase client acting as the token's user, mapping errors to tool errors. */
async function withUser(
  ctx: ServerContext,
  tool: string,
  body: (supabase: Supabase) => Promise<CallToolResult>,
): Promise<CallToolResult> {
  const token = ctx.http?.authInfo?.token;
  if (!token) return errorResult("Not signed in. Reconnect the SupaSites MCP server to sign in again.");
  try {
    return await body(supabaseForToken(token));
  } catch (error) {
    if (error instanceof PagesError) return errorResult(error.message);
    console.error(`[mcp] ${tool} failed:`, error);
    return errorResult(`${tool} failed unexpectedly. Try again in a moment.`);
  }
}

type OpenComment = { id: string; body: string; authorName: string; anchor: Anchor | null; createdAt: string };

/** The 3 newest open top-level comments of a page, for the card widget. */
async function openCommentsOf(supabase: Supabase, slug: string): Promise<OpenComment[]> {
  const comments = await listComments(supabase, slug);
  return comments
    .filter((c) => !c.resolved && !c.parentId)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 3)
    .map(({ id, body, authorName, anchor, createdAt }) => ({ id, body, authorName, anchor, createdAt }));
}

function oneLine(value: string, max = 240): string {
  const flat = value.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

type FeedbackReply = Pick<Comment, "id" | "body" | "authorName" | "source" | "createdAt">;
type FeedbackGroup = {
  page: { slug: string; title: string; url: string; version: number };
  comments: (OpenComment & { version: number | null; replies: FeedbackReply[] })[];
};

/** Groups the flat feedback list by page, keeping the order in which pages first appear. */
function groupFeedback(items: FeedbackItem[]): FeedbackGroup[] {
  const groups = new Map<string, FeedbackGroup>();
  for (const item of items) {
    let group = groups.get(item.pageSlug);
    if (!group) {
      group = {
        page: { slug: item.pageSlug, title: item.pageTitle, url: item.pageUrl, version: item.pageVersion },
        comments: [],
      };
      groups.set(item.pageSlug, group);
    }
    group.comments.push({
      id: item.id,
      body: item.body,
      authorName: item.authorName,
      anchor: item.anchor,
      version: item.version,
      createdAt: item.createdAt,
      replies: item.replies.map(({ id, body, authorName, source, createdAt }) => ({
        id,
        body,
        authorName,
        source,
        createdAt,
      })),
    });
  }
  return [...groups.values()];
}

function feedbackText(groups: FeedbackGroup[]): string {
  const total = groups.reduce((n, g) => n + g.comments.length, 0);
  const lines = [
    `${total} open comment${total === 1 ? "" : "s"} on ${groups.length} page${groups.length === 1 ? "" : "s"}.`,
    "Fix each page, republish it with publish_page and the same slug, then answer with reply_to_comment and close with resolve_comment.",
  ];
  for (const { page, comments } of groups) {
    lines.push("", `## "${page.title}" (slug ${page.slug}, current v${page.version}) ${page.url}`);
    for (const c of comments) {
      const older = c.version !== null && c.version < page.version ? ` (made on v${c.version}, may already be fixed)` : "";
      lines.push(`- Comment ${c.id} by ${c.authorName}${older}:`);
      if (c.anchor?.exact) lines.push(`  > "${oneLine(c.anchor.exact, 300)}"`);
      lines.push(`  ${oneLine(c.body, 2000)}`);
      for (const r of c.replies) {
        lines.push(`  - Reply by ${r.authorName}${r.source === "agent" ? " (agent)" : ""}: ${oneLine(r.body)}`);
      }
    }
  }
  return lines.join("\n");
}

function summaryLine(page: PageSummary): string {
  const comments = page.commentCount === 1 ? "1 open comment" : `${page.commentCount} open comments`;
  return `- "${page.title}" (${page.slug}, ${page.format}, ${page.visibility}, v${page.version}, ${comments}) ${page.url}`;
}

/** Registers the SupaSites widget and every tool on `server`. `requestOrigin` is the request's public origin. */
export function registerSupaSites(server: McpServer, requestOrigin: string): void {
  const origin = resolveOrigin(requestOrigin);
  registerWidget(server, origin);

  registerAppTool(
    server,
    "publish_page",
    {
      title: "Publish page",
      description:
        "Publish an HTML or Markdown page and get a shareable link. Pass `slug` of one of your pages to publish a new version of it at the same URL (the previous versions are kept). HTML is served as is in a sandbox (scripts allowed); Markdown is rendered to a readable page. Returns the page with its URL; share that URL with the user.",
      inputSchema: z.object({
        title: z.string().trim().min(1).max(200).describe("Page title shown in the viewer and lists."),
        content: z.string().min(1).describe("The full page source: a complete HTML document or Markdown text."),
        format: z.enum(PAGE_FORMATS).describe("`html` or `markdown`."),
        visibility: visibilitySchema
          .optional()
          .describe("Default `unlisted` for a new page; unchanged on republish when omitted."),
        slug: slugSchema.optional().describe("Republish: the slug of one of your pages. Omit to create a new page."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      _meta: WIDGET_META,
    },
    async (args, ctx) =>
      withUser(ctx, "publish_page", async (supabase) => {
        const page = await publishPage(supabase, args, { origin });
        const verb = page.created ? "Published" : `Published version ${page.version} of`;
        const openComments = page.created ? [] : await openCommentsOf(supabase, page.slug);
        return text(`${verb} "${page.title}" (${page.visibility}): ${page.url}`, { page, openComments });
      }),
  );

  registerAppTool(
    server,
    "list_pages",
    {
      title: "List my pages",
      description:
        "List your published pages, newest first, with their URL, visibility, current version and number of open comments.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(100).optional().describe("Maximum pages to return (default 20)."),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      _meta: WIDGET_META,
    },
    async ({ limit }, ctx) =>
      withUser(ctx, "list_pages", async (supabase) => {
        const pages = await listPages(supabase, { limit: limit ?? 20, origin });
        const message = pages.length
          ? `${pages.length} page${pages.length === 1 ? "" : "s"}:\n${pages.map(summaryLine).join("\n")}`
          : "You have no pages yet. Publish one with publish_page.";
        return text(message, { pages });
      }),
  );

  registerAppTool(
    server,
    "get_page",
    {
      title: "Get page",
      description:
        "Get one page by slug: title, format, visibility, current version, owner, URL, number of open comments and the 3 newest open comments. Use list_open_feedback to read all of its open feedback.",
      inputSchema: z.object({ slug: slugSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      _meta: WIDGET_META,
    },
    async ({ slug }, ctx) =>
      withUser(ctx, "get_page", async (supabase) => {
        const page = await getPage(supabase, slug, { origin });
        if (!page) return errorResult(`No page found with slug "${slug}".`);
        const openComments = await openCommentsOf(supabase, page.slug);
        return text(summaryLine(page).slice(2), { page, openComments });
      }),
  );

  server.registerTool(
    "set_visibility",
    {
      title: "Set page visibility",
      description:
        "Change who can open one of your pages: `public` (listed and searchable), `unlisted` (anyone with the link) or `private` (only you).",
      inputSchema: z.object({ slug: slugSchema, visibility: visibilitySchema }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ slug, visibility }, ctx) =>
      withUser(ctx, "set_visibility", async (supabase) => {
        const page = await setVisibility(supabase, slug, visibility, { origin });
        return text(`"${page.title}" is now ${page.visibility}: ${page.url}`, { page });
      }),
  );

  server.registerTool(
    "delete_page",
    {
      title: "Delete page",
      description:
        "Permanently delete one of your pages with all its versions and comments. This cannot be undone. Ask the user first, then pass `confirm` equal to the slug.",
      inputSchema: z.object({
        slug: slugSchema,
        confirm: z.string().describe("Must equal `slug` exactly, as a safeguard against accidental deletes."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ slug, confirm }, ctx) => {
      if (confirm.trim() !== slug) {
        return errorResult(`Not deleted: confirm must equal the slug "${slug}".`);
      }
      return withUser(ctx, "delete_page", async (supabase) => {
        await deletePage(supabase, slug);
        return text(`Deleted page ${slug}.`, { deleted: true, slug });
      });
    },
  );

  server.registerTool(
    "list_comments",
    {
      title: "List comments",
      description:
        "List the comments readers left on a page, oldest first, with author, body and whether each one is resolved. Use the feedback to improve the page, then republish it with publish_page and the same slug.",
      inputSchema: z.object({ slug: slugSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ slug }, ctx) =>
      withUser(ctx, "list_comments", async (supabase) => {
        const comments = await listComments(supabase, slug);
        const message = comments.length
          ? `${comments.length} comment${comments.length === 1 ? "" : "s"} on ${slug}:\n${comments
              .map((c) => `- [${c.id}]${c.resolved ? " (resolved)" : ""} ${c.authorName}: ${c.body}`)
              .join("\n")}`
          : `No comments on ${slug} yet.`;
        return text(message, { comments });
      }),
  );
  // ---------------------------------------------------------------------------
  // Wave 2: versions, search and feedback
  // ---------------------------------------------------------------------------

  server.registerTool(
    "list_versions",
    {
      title: "List page versions",
      description:
        "List every published version of one of your pages, newest first, with its size, date, whether it is the current one and a raw URL to read it. Use rollback_page to restore one.",
      inputSchema: z.object({ slug: slugSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ slug }, ctx) =>
      withUser(ctx, "list_versions", async (supabase) => {
        const versions = await listVersions(supabase, slug, { origin });
        const message = versions.length
          ? `${versions.length} version${versions.length === 1 ? "" : "s"} of ${slug}:\n${versions
              .map((v) => `- v${v.version}${v.current ? " (current)" : ""}, ${v.sizeBytes} bytes, ${v.createdAt} ${v.rawUrl}`)
              .join("\n")}`
          : `No versions found for ${slug}.`;
        return text(message, { slug, versions });
      }),
  );

  server.registerTool(
    "rollback_page",
    {
      title: "Roll back page",
      description:
        "Restore an older version of one of your pages by publishing its content again as a new version at the same URL. Nothing is lost: every version is kept. Get version numbers with list_versions.",
      inputSchema: z.object({
        slug: slugSchema,
        version: z.number().int().min(1).describe("The version number to restore (from list_versions)."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ slug, version }, ctx) =>
      withUser(ctx, "rollback_page", async (supabase) => {
        const page = await rollbackPage(supabase, slug, version, { origin });
        return text(`Restored v${version} of "${page.title}" as v${page.version}: ${page.url}`, { page });
      }),
  );

  registerAppTool(
    server,
    "search_pages",
    {
      title: "Search pages",
      description:
        "Full-text search over your pages and public pages, best match first. Supports quoted phrases, `or` and `-word`. Each result has its URL and a snippet with the matches wrapped in « and ».",
      inputSchema: z.object({
        query: z.string().trim().min(1).max(200).describe("Words or a quoted phrase to search for."),
        limit: z.number().int().min(1).max(50).optional().describe("Maximum results (default 10)."),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      _meta: { ui: { ...WIDGET_META.ui, ...APP_CALLABLE }, "openai/widgetAccessible": true },
    },
    async ({ query, limit }, ctx) =>
      withUser(ctx, "search_pages", async (supabase) => {
        const pages = await searchPages(supabase, query, { limit, origin });
        const message = pages.length
          ? `${pages.length} result${pages.length === 1 ? "" : "s"} for "${query}":\n${pages
              .map((p) => `${summaryLine(p)}\n  ${oneLine(p.snippet)}`)
              .join("\n")}`
          : `No pages match "${query}".`;
        return text(message, { query, pages });
      }),
  );

  server.registerTool(
    "list_open_feedback",
    {
      title: "List open feedback",
      description:
        "List the unresolved comments readers left on your pages (or on one page with `slug`), grouped by page, with the quoted passage each comment is anchored to, its id, its replies and whether it was made on an older version. Use it to fix the pages, republish them with publish_page, then reply_to_comment and resolve_comment.",
      inputSchema: z.object({
        slug: slugSchema.optional().describe("Only this page's feedback. Omit for all your pages."),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ slug }, ctx) =>
      withUser(ctx, "list_open_feedback", async (supabase) => {
        const feedback = groupFeedback(await listOpenFeedback(supabase, { slug, origin }));
        const message = feedback.length
          ? feedbackText(feedback)
          : slug
            ? `No open feedback on ${slug}.`
            : "No open feedback on your pages.";
        return text(message, { feedback });
      }),
  );

  server.registerTool(
    "reply_to_comment",
    {
      title: "Reply to comment",
      description:
        "Reply to a reader's comment on one of your pages; the reply shows in the page's comment thread marked as from an agent. Say what you changed, e.g. after republishing the page.",
      inputSchema: z.object({
        comment_id: z.guid().describe("The id of the comment to answer (from list_open_feedback)."),
        body: z.string().trim().min(1).max(2000).describe("The reply text (1 to 2000 characters)."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ comment_id, body }, ctx) =>
      withUser(ctx, "reply_to_comment", async (supabase) => {
        const comment = await replyToComment(supabase, comment_id, body);
        return text(`Replied to comment ${comment_id} (reply ${comment.id}).`, { comment });
      }),
  );

  registerAppTool(
    server,
    "resolve_comment",
    {
      title: "Resolve comment",
      description:
        "Mark a comment on one of your pages as resolved, once its feedback is addressed. Resolving an already resolved comment does nothing. Returns the comment and the page with its updated counts.",
      inputSchema: z.object({
        comment_id: z.guid().describe("The id of the comment to resolve (from list_open_feedback)."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      _meta: { ui: APP_CALLABLE, "openai/widgetAccessible": true },
    },
    async ({ comment_id }, ctx) =>
      withUser(ctx, "resolve_comment", async (supabase) => {
        const comment = await resolveComment(supabase, comment_id);
        const { data: row, error } = await supabase.from("pages").select("slug").eq("id", comment.pageId).maybeSingle();
        if (error) console.error("[mcp] resolve_comment page lookup failed:", error.code, error.message);
        const page = row ? await getPage(supabase, row.slug, { origin }) : null;
        const counts = page
          ? ` "${page.title}" now has ${page.commentCount} open comment${page.commentCount === 1 ? "" : "s"}.`
          : "";
        return text(`Resolved comment ${comment_id}.${counts}`, { comment, page });
      }),
  );
}
