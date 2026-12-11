/**
 * Builds a local preview of the MCP Apps card widget inside a fake host page.
 *
 *   bun scripts/widget-preview.ts                 # --local: widgetHtml() from lib/mcp/widget-html.ts
 *   bun scripts/widget-preview.ts --local [origin]
 *   bun scripts/widget-preview.ts <base-url>      # resources/read of the widget from <base>/mcp (OAuth as the e2e user)
 *
 * Writes /tmp/supasites-widget-preview.html (scripts/widget-preview.html with the widget HTML
 * embedded) and prints its path. Open it in a browser: the host side answers ui/initialize,
 * sends sample tool results, answers resolve_comment and search_pages, and logs every message.
 * The remote mode revokes its OAuth grant and signs out before exiting.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv, requireEnv } from "./lib/env";
import { McpHttp } from "./lib/mcp-rpc";
import {
  REDIRECT_URI,
  SCOPES,
  approveAuthorization,
  authorizationIdFrom,
  createPkce,
  fetchAsMetadata,
  forgetCachedClient,
  getJson,
  randomState,
  readCachedClient,
  registerClient,
  revokeGrant,
  signInTestUser,
  signOutTestUser,
  writeCachedClient,
} from "./lib/oauth";
import { WIDGET_URI } from "../lib/mcp/widget";
import { widgetHtml } from "../lib/mcp/widget-html";

const HERE = dirname(fileURLToPath(import.meta.url));
const TEMPLATE = join(HERE, "widget-preview.html");
const OUT = "/tmp/supasites-widget-preview.html";
const PLACEHOLDER = "window.PREVIEW = null; // PREVIEW_DATA";
// A non-resolving origin: the card's live preview must fall back to the plain card after 3 s.
const DEFAULT_LOCAL_ORIGIN = "https://supasites-preview.invalid";

type Preview = { html: string; origin: string; source: string };

async function fetchRemote(base: string): Promise<Preview> {
  loadEnv();
  const supabaseUrl = requireEnv("NEXT_PUBLIC_SUPABASE_URL").replace(/\/+$/, "");
  const publishableKey = requireEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  const email = requireEnv("E2E_EMAIL");
  const password = requireEnv("E2E_PASSWORD");
  const mcpUrl = `${base}/mcp`;

  const as = await fetchAsMetadata(supabaseUrl);
  let client = readCachedClient(supabaseUrl);
  const fromCache = Boolean(client);
  if (!client) {
    client = await registerClient(as);
    writeCachedClient(supabaseUrl, client);
  }
  const pkce = await createPkce();
  const state = randomState();
  const authorizeUrl = (clientId: string) => {
    const url = new URL(as.authorization_endpoint);
    url.search = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: REDIRECT_URI,
      code_challenge: pkce.challenge,
      code_challenge_method: "S256",
      state,
      scope: SCOPES.join(" "),
      resource: mcpUrl,
    }).toString();
    return url;
  };
  let authorizationId: string;
  try {
    authorizationId = await authorizationIdFrom(authorizeUrl(client.client_id));
  } catch (error) {
    if (!fromCache) throw error;
    forgetCachedClient(supabaseUrl);
    client = await registerClient(as);
    writeCachedClient(supabaseUrl, client);
    authorizationId = await authorizationIdFrom(authorizeUrl(client.client_id));
  }

  const user = await signInTestUser({ supabaseUrl, publishableKey, email, password });
  let consented = false;
  try {
    const redirect = await approveAuthorization(user.supabase, authorizationId);
    consented = true;
    const code = redirect.searchParams.get("code");
    if (!code || redirect.searchParams.get("state") !== state) throw new Error(`bad consent redirect: ${redirect.href}`);
    const { status, body } = await getJson<{ access_token?: string; error?: string; error_description?: string }>(as.token_endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: REDIRECT_URI,
        client_id: client.client_id,
        code_verifier: pkce.verifier,
      }),
    });
    if (status !== 200 || !body.access_token) throw new Error(`token → ${status}: ${body.error_description ?? body.error ?? ""}`);

    const mcp = new McpHttp(mcpUrl, body.access_token);
    await mcp.initialize();
    // The deployed server may be a widget version behind or ahead of this checkout: use whichever card it lists.
    const listed = await mcp.request<{ resources?: Array<{ uri?: string }> }>("resources/list");
    const uri = listed.resources?.map((r) => r.uri).find((u) => typeof u === "string" && u.startsWith("ui://supasites/card")) ?? WIDGET_URI;
    const read = await mcp.request<{ contents?: Array<{ uri?: string; text?: string }> }>("resources/read", { uri });
    const html = read.contents?.find((c) => typeof c.text === "string")?.text;
    if (!html) throw new Error(`resources/read ${uri} returned no text`);
    return { html, origin: base, source: `resources/read ${uri} from ${mcpUrl}` };
  } finally {
    if (consented) await revokeGrant(user.supabase, client.client_id).catch((e) => console.warn(`revoke grant failed: ${e}`));
    await signOutTestUser(user).catch((e) => console.warn(`sign out failed: ${e}`));
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const local = args.includes("--local");
  const base = args.find((a) => !a.startsWith("--"))?.replace(/\/+$/, "");

  let preview: Preview;
  if (local || !base) {
    const origin = base ?? DEFAULT_LOCAL_ORIGIN;
    preview = { html: widgetHtml(origin), origin, source: `widgetHtml() local (${WIDGET_URI})` };
  } else {
    preview = await fetchRemote(base);
  }

  const template = readFileSync(TEMPLATE, "utf8");
  if (!template.includes(PLACEHOLDER)) throw new Error(`${TEMPLATE} has no ${PLACEHOLDER} line`);
  // "<" escaped so "</script>" inside the widget HTML cannot close the host's script tag.
  const json = JSON.stringify(preview).replace(/</g, "\\u003c");
  writeFileSync(OUT, template.replace(PLACEHOLDER, () => `window.PREVIEW = ${json};`));
  console.log(`${preview.source}\n${OUT}\nOpen file://${OUT} (query: ?theme=dark&view=list|search|private|empty|error&narrow=1&styles=0)`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
