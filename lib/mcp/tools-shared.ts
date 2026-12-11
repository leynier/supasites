import type { CallToolResult, ServerContext } from "@modelcontextprotocol/server";
import { z } from "zod";
import { PAGE_VISIBILITIES, PagesError, type Supabase } from "@/lib/pages";
import { supabaseForToken } from "@/lib/mcp/auth";

/** Maximum size of a published page source, in UTF-8 bytes. */
export const MAX_CONTENT_BYTES = 512 * 1024;

const encoder = new TextEncoder();

export const slugSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9]{8}$/, "slug must be 8 lowercase letters or digits (the last part of the page URL)")
  .describe("The page slug: 8 lowercase letters or digits, the last part of its URL (<origin>/p/<slug>).");

export const visibilitySchema = z
  .enum(PAGE_VISIBILITIES)
  .describe(
    "public: listed and searchable; unlisted: anyone with the link; private: only you. Never choose public unless the user asked for it.",
  );

export const titleSchema = z
  .string()
  .trim()
  .min(1, "title must not be empty")
  .max(200, "title must be at most 200 characters");

export const contentSchema = z
  .string()
  .min(1, "content must not be empty")
  .refine((value) => encoder.encode(value).byteLength <= MAX_CONTENT_BYTES, "content must be at most 512 KiB");

export const bodySchema = z
  .string()
  .trim()
  .min(1, "body must not be empty")
  .max(2000, "body must be at most 2000 characters");

export const querySchema = z
  .string()
  .trim()
  .min(1, "query must not be empty")
  .max(200, "query must be at most 200 characters");

export const limitSchema = z
  .number()
  .int("limit must be an integer")
  .min(1, "limit must be at least 1")
  .max(50, "limit must be at most 50");

export const versionSchema = z.number().int("version must be an integer").positive("version must be a positive integer");

export const commentIdSchema = z.uuid("comment_id must be a comment id (a UUID) from list_open_feedback");

export function text(message: string, structuredContent?: Record<string, unknown>): CallToolResult {
  return {
    content: [{ type: "text", text: message }],
    ...(structuredContent ? { structuredContent } : {}),
  };
}

export function errorResult(message: string): CallToolResult {
  return { isError: true, content: [{ type: "text", text: message }] };
}

export const NOT_SIGNED_IN = "Not signed in or the session expired. Reconnect the SupaSites MCP server to sign in again.";

/** Per-tool replacements for PagesError messages, so errors say what to do next. */
export type ErrorHints = {
  notFound?: string | ((message: string) => string);
  forbidden?: string;
};

function pagesErrorMessage(error: PagesError, hints?: ErrorHints): string | null {
  switch (error.code) {
    case "unauthenticated":
      return NOT_SIGNED_IN;
    case "not_found": {
      const hint = hints?.notFound;
      return typeof hint === "function" ? hint(error.message) : (hint ?? error.message);
    }
    case "forbidden":
      return hints?.forbidden ?? error.message;
    case "internal":
      return null;
    default:
      return error.message;
  }
}

export type UserContext = { supabase: Supabase; userId: string | null; token: string };

/**
 * Runs a tool body with a Supabase client acting as the token's user.
 * Never throws: PagesError becomes a short actionable tool error, anything else is logged and becomes a generic one.
 */
export async function withUser(
  ctx: ServerContext,
  tool: string,
  body: (supabase: Supabase, user: UserContext) => Promise<CallToolResult>,
  hints?: ErrorHints,
): Promise<CallToolResult> {
  try {
    const authInfo = ctx.http?.authInfo;
    const token = authInfo?.token;
    if (!token) return errorResult(NOT_SIGNED_IN);
    const rawUserId = authInfo?.extra?.userId;
    const userId = typeof rawUserId === "string" && rawUserId ? rawUserId : null;
    const supabase = supabaseForToken(token);
    return await body(supabase, { supabase, userId, token });
  } catch (error) {
    if (error instanceof PagesError) {
      const message = pagesErrorMessage(error, hints);
      if (message) return errorResult(message);
    }
    console.error(`[mcp] ${tool} failed:`, error);
    return errorResult(`${tool} failed unexpectedly. Try again in a moment.`);
  }
}

/** Not-found hint for tools that take the slug of one of the caller's pages. */
export function pageNotFound(slug: string): string {
  return `Page not found: ${slug}. Use list_pages to see your pages.`;
}

/** Not-found hint for tools that take a comment id. */
export function commentNotFound(commentId: string): string {
  return `Comment not found: ${commentId}. Use list_open_feedback to see the open comments on your pages.`;
}
