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
  type PageSummary,
  type Supabase,
} from "@/lib/pages";
import { supabaseForToken } from "@/lib/mcp/auth";
import { WIDGET_URI, registerWidget } from "@/lib/mcp/widget";

export const SERVER_INFO = { name: "supasites", version: "1.0.0" } as const;

export const SERVER_INSTRUCTIONS = [
  "SupaSites publishes HTML or Markdown pages and returns a shareable link (<origin>/p/<slug>).",
  "Readers leave comments on a page; read them with list_comments and act on the feedback.",
  "To update a page, call publish_page again with its slug: that publishes a new version at the same URL.",
  "Visibility: public (listed and searchable), unlisted (default; anyone with the link), private (only the owner).",
].join(" ");

/** The app origin for links: NEXT_PUBLIC_SITE_URL, else the request's public origin. */
export function resolveOrigin(requestOrigin: string): string {
  return siteOrigin(requestOrigin);
}

const WIDGET_META = { ui: { resourceUri: WIDGET_URI } };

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
        return text(`${verb} "${page.title}" (${page.visibility}): ${page.url}`, { page });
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
        "Get one page by slug: title, format, visibility, current version, owner, URL and number of open comments. Use list_comments to read its feedback.",
      inputSchema: z.object({ slug: slugSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      _meta: WIDGET_META,
    },
    async ({ slug }, ctx) =>
      withUser(ctx, "get_page", async (supabase) => {
        const page = await getPage(supabase, slug, { origin });
        if (!page) return errorResult(`No page found with slug "${slug}".`);
        return text(summaryLine(page).slice(2), { page });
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
}
