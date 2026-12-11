import { getPage, getPageContent, PagesError } from "@/lib/pages";
import { createClient } from "@/lib/supabase/server";
import type { NextRequest } from "next/server";

/**
 * GET /raw/<slug>[?v=<n>][&preview=1]
 *
 * Serves a page's ready-to-render HTML (Markdown is already rendered by lib/pages) for the
 * viewer iframe and the MCP widget preview. Reads run as the visitor (cookie session or anon),
 * so RLS decides whether the page is visible. The CSP `sandbox` keeps the content in an opaque
 * origin even when opened directly. No X-Frame-Options: the viewer and MCP hosts frame it.
 */

const BASE_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy": "sandbox allow-scripts allow-forms allow-popups",
  "X-Robots-Tag": "noindex",
  "Cache-Control": "private, no-store",
} as const;

function htmlResponse(body: string, status = 200): Response {
  return new Response(body, { status, headers: BASE_HEADERS });
}

function errorPage(status: number, message: string): Response {
  return htmlResponse(
    `<!doctype html><html><head><meta charset="utf-8"><title>${message}</title></head>` +
      `<body style="font-family:system-ui,sans-serif;padding:2rem;color:#555"><p>${message}</p></body></html>`,
    status,
  );
}

/** `?v=` must be a positive integer when present; returns undefined when absent, null when invalid. */
function parseVersion(raw: string | null): number | undefined | null {
  if (raw === null || raw === "") return undefined;
  if (!/^[1-9]\d{0,8}$/.test(raw)) return null;
  return Number(raw);
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const version = parseVersion(request.nextUrl.searchParams.get("v"));
  if (version === null) return errorPage(400, "Bad request: v must be a positive integer");
  // `?preview=1` (used by the MCP widget) is served exactly like a normal request for now.

  try {
    const supabase = await createClient();
    const page = await getPage(supabase, slug);
    if (!page) return errorPage(404, "Not found");

    const content = await getPageContent(supabase, page, version);
    const html = content.html;

    // Wave 2: inject `<script src="<origin>/bridge.js"></script>` before `</body>`
    // (siteOrigin(request.nextUrl.origin)) and call the `record_view` RPC for non-private pages
    // (skip it for `?preview=1` and older versions if desired).

    return htmlResponse(html);
  } catch (error) {
    if (error instanceof PagesError) {
      if (error.code === "not_found") return errorPage(404, "Not found");
      if (error.code === "invalid") return errorPage(400, "Bad request");
    }
    console.error("[raw] failed to serve page", slug, error);
    return errorPage(500, "Something went wrong");
  }
}
