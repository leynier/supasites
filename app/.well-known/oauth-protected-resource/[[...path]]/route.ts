import { generateProtectedResourceMetadata, getPublicOrigin, metadataCorsOptionsRequestHandler } from "mcp-handler";
import { MCP_SCOPES, supabaseIssuer } from "@/lib/mcp/auth";
import { siteOrigin } from "@/lib/pages";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Max-Age": "86400",
};

/**
 * RFC 9728 protected resource metadata for `/mcp`, served at both
 * `/.well-known/oauth-protected-resource` and `/.well-known/oauth-protected-resource/mcp`.
 */
export async function GET(req: Request, { params }: { params: Promise<{ path?: string[] }> }): Promise<Response> {
  const { path = [] } = await params;
  if (path.length > 1 || (path.length === 1 && path[0] !== "mcp")) {
    return new Response("Not found", { status: 404, headers: CORS_HEADERS });
  }
  const origin = siteOrigin(getPublicOrigin(req));
  const metadata = generateProtectedResourceMetadata({
    authServerUrls: [supabaseIssuer()],
    resourceUrl: `${origin}/mcp`,
    additionalMetadata: {
      scopes_supported: [...MCP_SCOPES],
      bearer_methods_supported: ["header"],
      resource_name: "SupaSites",
    },
  });
  return Response.json(metadata, {
    headers: { ...CORS_HEADERS, "Cache-Control": "public, max-age=3600" },
  });
}

export const OPTIONS = metadataCorsOptionsRequestHandler();
