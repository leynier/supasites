/**
 * End-to-end check of the OAuth + MCP chain without a browser.
 *
 *   bun scripts/e2e-mcp.ts [base-url]      (default http://localhost:3000)
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, E2E_EMAIL and E2E_PASSWORD
 * (from .env.local). Reuses the OAuth client cached in /tmp/supasites-e2e-client.json. Always
 * deletes the pages it creates, revokes its grant and signs out. Add steps for later waves to
 * `steps` below; register cleanups with `ctx.defer()` as soon as something is created.
 */
import { scriptEnv, type ScriptEnv } from "./lib/env";
import { McpHttp, WAVE1_TOOLS, widgetUri, type ToolInfo } from "./lib/mcp-rpc";
import {
  SCOPES,
  REDIRECT_URI,
  approveAuthorization,
  authorizationIdFrom,
  createPkce,
  decodeJwt,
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
  type AsMetadata,
  type ClientInfo,
  type TestUser,
} from "./lib/oauth";
import { check, runSteps, type BaseContext, type Step } from "./lib/runner";

type Ctx = BaseContext &
  ScriptEnv & {
    mcpUrl: string;
    as?: AsMetadata;
    client?: ClientInfo;
    clientFromCache?: boolean;
    pkce?: { verifier: string; challenge: string };
    state?: string;
    authorizationId?: string;
    user?: TestUser;
    code?: string;
    accessToken?: string;
    mcp?: McpHttp;
    tools?: ToolInfo[];
    page?: { slug: string; url: string; title: string };
    createdSlugs: string[];
  };

const need = <T>(value: T | undefined, what: string): T => {
  if (value === undefined) throw new Error(`missing ${what} from an earlier step`);
  return value;
};

/** Creates a page through MCP and registers its deletion immediately. */
async function publishTestPage(ctx: Ctx, title: string, content: string) {
  const mcp = need(ctx.mcp, "MCP session");
  const result = await mcp.callTool("publish_page", { title, content, format: "markdown", visibility: "unlisted" });
  const page = result.structuredContent?.page as { slug?: string; url?: string } | undefined;
  const slug = page?.slug;
  check(typeof slug === "string" && slug, `publish_page structuredContent.page.slug missing: ${JSON.stringify(result.structuredContent)}`);
  ctx.createdSlugs.push(slug);
  ctx.defer(`delete_page ${slug}`, async () => {
    await mcp.callTool("delete_page", { slug, confirm: slug });
  });
  check(typeof page?.url === "string" && page.url.endsWith(`/p/${slug}`), `publish_page page.url should end with /p/${slug}, got ${page?.url}`);
  return { slug, url: page.url as string, result };
}

const steps: Step<Ctx>[] = [
  {
    name: "protected resource metadata",
    async run(ctx) {
      const { status, body } = await getJson<{ resource?: string; authorization_servers?: string[]; scopes_supported?: string[] }>(
        `${ctx.base}/.well-known/oauth-protected-resource/mcp`,
      );
      check(status === 200, `GET /.well-known/oauth-protected-resource/mcp → ${status}`);
      check(
        body.resource === ctx.mcpUrl,
        `resource is ${body.resource}, expected ${ctx.mcpUrl}. The server builds it from NEXT_PUBLIC_SITE_URL: unset it (or set it to ${ctx.base}) when testing this origin, or MCP clients will refuse the resource`,
      );
      const expectedAs = `${ctx.supabaseUrl}/auth/v1`;
      check(body.authorization_servers?.[0] === expectedAs, `authorization_servers[0] is ${body.authorization_servers?.[0]}, expected ${expectedAs}`);
      const scopes = body.scopes_supported ?? [];
      for (const scope of SCOPES) check(scopes.includes(scope), `scopes_supported lacks ${scope}: ${JSON.stringify(scopes)}`);
      check(!scopes.includes("offline_access"), "scopes_supported must not list offline_access");
      return `resource ${body.resource}`;
    },
  },
  {
    name: "unauthenticated /mcp is challenged",
    async run(ctx) {
      const res = await fetch(ctx.mcpUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "e2e", version: "1" } } }),
      });
      await res.body?.cancel();
      check(res.status === 401, `POST /mcp without a token → ${res.status}, expected 401`);
      const challenge = res.headers.get("www-authenticate") ?? "";
      check(/resource_metadata="?[^",]+/.test(challenge), `WWW-Authenticate lacks resource_metadata: ${challenge}`);
      check(/scope="?[^"]+/.test(challenge), `WWW-Authenticate lacks scope: ${challenge}`);
      return challenge;
    },
  },
  {
    name: "authorization server metadata",
    async run(ctx) {
      ctx.as = await fetchAsMetadata(ctx.supabaseUrl);
      check(ctx.as.issuer === `${ctx.supabaseUrl}/auth/v1`, `issuer is ${ctx.as.issuer}`);
      check(ctx.as.registration_endpoint, "no registration_endpoint (enable dynamic client registration)");
      check(ctx.as.code_challenge_methods_supported?.includes("S256") ?? true, "S256 PKCE not supported");
      return ctx.as.authorization_endpoint;
    },
  },
  {
    name: "dynamic client registration",
    async run(ctx) {
      const cached = readCachedClient(ctx.supabaseUrl);
      if (cached) {
        ctx.client = cached;
        ctx.clientFromCache = true;
        return `reused cached client ${cached.client_id}`;
      }
      ctx.client = await registerClient(need(ctx.as, "AS metadata"));
      writeCachedClient(ctx.supabaseUrl, ctx.client);
      return `registered client ${ctx.client.client_id}`;
    },
  },
  {
    name: "authorize with PKCE",
    async run(ctx) {
      const as = need(ctx.as, "AS metadata");
      const authorizeUrl = () => {
        const url = new URL(as.authorization_endpoint);
        url.search = new URLSearchParams({
          response_type: "code",
          client_id: need(ctx.client, "client").client_id,
          redirect_uri: REDIRECT_URI,
          code_challenge: need(ctx.pkce, "PKCE").challenge,
          code_challenge_method: "S256",
          state: need(ctx.state, "state"),
          scope: SCOPES.join(" "),
          resource: ctx.mcpUrl,
        }).toString();
        return url;
      };
      ctx.pkce = await createPkce();
      ctx.state = randomState();
      try {
        ctx.authorizationId = await authorizationIdFrom(authorizeUrl());
      } catch (error) {
        // A cached client may have been deleted on the server: register a fresh one once.
        if (!ctx.clientFromCache) throw error;
        forgetCachedClient(ctx.supabaseUrl);
        ctx.client = await registerClient(as);
        ctx.clientFromCache = false;
        writeCachedClient(ctx.supabaseUrl, ctx.client);
        ctx.authorizationId = await authorizationIdFrom(authorizeUrl());
      }
      return `authorization_id ${ctx.authorizationId}`;
    },
  },
  {
    name: "password sign-in",
    async run(ctx) {
      const user = await signInTestUser(ctx);
      ctx.user = user;
      ctx.defer("sign out", () => signOutTestUser(user));
      return `user ${user.userId}`;
    },
  },
  {
    name: "approve authorization",
    async run(ctx) {
      const user = need(ctx.user, "signed-in user");
      const clientId = need(ctx.client, "client").client_id;
      const redirect = await approveAuthorization(user.supabase, need(ctx.authorizationId, "authorization id"));
      // Consent exists from here on: always revoke it (runs after page deletions).
      ctx.defer(`revoke grant ${clientId}`, () => revokeGrant(user.supabase, clientId));
      check(`${redirect.origin}${redirect.pathname}` === REDIRECT_URI, `redirect_url goes to ${redirect.origin}${redirect.pathname}`);
      const error = redirect.searchParams.get("error");
      check(!error, `redirect carries error=${error}: ${redirect.searchParams.get("error_description")}`);
      check(redirect.searchParams.get("state") === ctx.state, "state in redirect_url does not match");
      const code = redirect.searchParams.get("code");
      check(code, "redirect_url has no code");
      ctx.code = code;
      return "code received, state matches";
    },
  },
  {
    name: "token exchange",
    async run(ctx) {
      const as = need(ctx.as, "AS metadata");
      const clientId = need(ctx.client, "client").client_id;
      const { status, body } = await getJson<{ access_token?: string; token_type?: string; refresh_token?: string; error?: string; error_description?: string }>(
        as.token_endpoint,
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
          body: new URLSearchParams({
            grant_type: "authorization_code",
            code: need(ctx.code, "code"),
            redirect_uri: REDIRECT_URI,
            client_id: clientId,
            code_verifier: need(ctx.pkce, "PKCE").verifier,
          }),
        },
      );
      check(status === 200 && body.access_token, `token → ${status}: ${body.error_description ?? body.error ?? JSON.stringify(body)}`);
      ctx.accessToken = body.access_token;
      const claims = decodeJwt(body.access_token);
      check(claims.client_id === clientId, `client_id claim is ${claims.client_id}, expected ${clientId}`);
      const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
      check(aud.includes("authenticated"), `aud is ${JSON.stringify(claims.aud)}, expected "authenticated"`);
      check(claims.iss === `${ctx.supabaseUrl}/auth/v1`, `iss is ${claims.iss}`);
      return `scope "${claims.scope ?? ""}", refresh token ${body.refresh_token ? "yes" : "no"}`;
    },
  },
  {
    name: "browser session token is rejected",
    async run(ctx) {
      const mcp = new McpHttp(ctx.mcpUrl, need(ctx.user, "signed-in user").accessToken);
      const { status } = await mcp.post({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "e2e", version: "1" } },
      });
      check(status === 401, `POST /mcp with a password-session token → ${status}, expected 401`);
    },
  },
  {
    name: "mcp initialize",
    async run(ctx) {
      ctx.mcp = new McpHttp(ctx.mcpUrl, need(ctx.accessToken, "access token"));
      const init = await ctx.mcp.initialize();
      return `${init.serverInfo?.name ?? "?"} ${init.serverInfo?.version ?? ""}, protocol ${init.protocolVersion}${ctx.mcp.sessionId ? ", session" : ", stateless"}`;
    },
  },
  {
    name: "tools/list has the wave 1 tools",
    async run(ctx) {
      const { tools } = await need(ctx.mcp, "MCP session").request<{ tools: ToolInfo[] }>("tools/list");
      ctx.tools = tools;
      const names = tools.map((t) => t.name);
      const missing = WAVE1_TOOLS.filter((name) => !names.includes(name));
      check(missing.length === 0, `missing tools: ${missing.join(", ")} (got ${names.join(", ")})`);
      return names.join(", ");
    },
  },
  {
    name: "publish_page",
    async run(ctx) {
      const title = `e2e ${Date.now()}`;
      const { slug, url } = await publishTestPage(ctx, title, `# ${title}\n\nPublished by the SupaSites e2e script.`);
      ctx.page = { slug, url, title };
      return url;
    },
  },
  {
    name: "list_pages contains it",
    async run(ctx) {
      const page = need(ctx.page, "published page");
      const result = await need(ctx.mcp, "MCP session").callTool("list_pages", {});
      check(JSON.stringify(result.structuredContent ?? {}).includes(page.slug), `list_pages structuredContent lacks ${page.slug}`);
    },
  },
  {
    name: "widget resource",
    async run(ctx) {
      const publish = need(ctx.tools, "tools").find((t) => t.name === "publish_page");
      const uri = widgetUri(publish?._meta);
      check(uri, `publish_page has no _meta.ui.resourceUri: ${JSON.stringify(publish?._meta)}`);
      const { contents } = await need(ctx.mcp, "MCP session").request<{ contents: Array<{ uri: string; mimeType?: string; text?: string }> }>(
        "resources/read",
        { uri },
      );
      const html = contents?.[0];
      check(html?.text && /<html|<!doctype/i.test(html.text), `resources/read ${uri} returned no HTML`);
      check(html.mimeType?.startsWith("text/html"), `widget mimeType is ${html.mimeType}`);
      return `${uri} (${html.mimeType}, ${html.text.length} chars)`;
    },
  },
  {
    name: "raw page",
    async run(ctx) {
      const page = need(ctx.page, "published page");
      const res = await fetch(`${ctx.base}/raw/${page.slug}`);
      const body = await res.text();
      check(res.status === 200, `GET /raw/${page.slug} → ${res.status}`);
      check(res.headers.get("content-type")?.startsWith("text/html"), `content-type is ${res.headers.get("content-type")}`);
      check(res.headers.get("content-security-policy")?.includes("sandbox"), `CSP is ${res.headers.get("content-security-policy")}`);
      check(!res.headers.get("x-frame-options"), "X-Frame-Options must not be set");
      check(body.includes(page.title), "body does not contain the title");
      const missing = await fetch(`${ctx.base}/raw/zzzzzzzz`);
      await missing.body?.cancel();
      check(missing.status === 404, `GET /raw/zzzzzzzz → ${missing.status}, expected 404`);
    },
  },
];

const env = scriptEnv();
await runSteps<Ctx>(`SupaSites e2e (${env.base})`, { ...env, mcpUrl: `${env.base}/mcp`, createdSlugs: [] }, steps);
