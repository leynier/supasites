import { createMcpHandler, getPublicOrigin, withMcpAuth } from "mcp-handler";
import { MCP_SCOPES, verifyToken } from "@/lib/mcp/auth";
import { SERVER_INFO, SERVER_INSTRUCTIONS, registerSupaSites, resolveOrigin } from "@/lib/mcp/server";

const RESOURCE_METADATA_PATH = "/.well-known/oauth-protected-resource/mcp";
const SCOPE = MCP_SCOPES.join(" ");

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id, Mcp-Protocol-Version",
  "Access-Control-Max-Age": "86400",
};

type Handler = (req: Request) => Promise<Response>;

/** One authenticated handler per app origin (in production there is exactly one). */
const handlers = new Map<string, Handler>();

function handlerFor(origin: string): Handler {
  let handler = handlers.get(origin);
  if (!handler) {
    const mcp = createMcpHandler((server) => registerSupaSites(server, origin), {
      serverInfo: SERVER_INFO,
      instructions: SERVER_INSTRUCTIONS,
    });
    handler = withMcpAuth(mcp, verifyToken, {
      required: true,
      resourceMetadataPath: RESOURCE_METADATA_PATH,
      resourceUrl: origin,
    });
    handlers.set(origin, handler);
  }
  return handler;
}

/** Adds CORS headers and, on 401/403, the `scope` the client must request. */
function finalize(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) headers.set(key, value);
  const challenge = headers.get("WWW-Authenticate");
  if ((res.status === 401 || res.status === 403) && challenge && !/\bscope="/.test(challenge)) {
    headers.set("WWW-Authenticate", `${challenge}, scope="${SCOPE}"`);
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

async function handle(req: Request): Promise<Response> {
  const origin = resolveOrigin(getPublicOrigin(req));
  return finalize(await handlerFor(origin)(req));
}

export { handle as GET, handle as POST, handle as DELETE };

export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
