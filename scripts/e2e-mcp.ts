/**
 * End-to-end check of the OAuth + MCP chain without a browser.
 *
 *   bun scripts/e2e-mcp.ts [base-url]      (default http://localhost:3000)
 *
 *   bun scripts/e2e-mcp.ts [base-url] --access-token=<supabase PAT>   (also checks the pg_cron job)
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, E2E_EMAIL and E2E_PASSWORD
 * (from .env.local). The wave 4 cron check also needs a Supabase personal access token
 * (SUPABASE_ACCESS_TOKEN or --access-token=) for the Management API; without it that step is a SKIP. Reuses the OAuth client cached in /tmp/supasites-e2e-client.json. Always
 * deletes the pages it creates, revokes its grant and signs out. Add steps for later waves to
 * `steps` below; register cleanups with `ctx.defer()` as soon as something is created.
 */
import { argFlag, scriptEnv, type ScriptEnv } from "./lib/env";
import { McpHttp, WAVE1_TOOLS, WAVE2_TOOLS, WAVE3_TOOLS, WAVE4_TOOLS, WIDGET_URI, widgetUri, type ToolCallResult, type ToolInfo } from "./lib/mcp-rpc";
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
import { SkipStep, check, runSteps, type BaseContext, type Step } from "./lib/runner";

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
    refreshToken?: string;
    /** Access token from the refresh grant (wave 3). */
    refreshedToken?: string;
    mcp?: McpHttp;
    tools?: ToolInfo[];
    page?: { slug: string; url: string; title: string };
    createdSlugs: string[];
    // Wave 2
    pageId?: string;
    v2Word?: string;
    commentId?: string;
    commentCountBefore?: number;
    // Wave 4
    accessTokenPat?: string;
    bread?: { slug: string; publishedAt: number };
    kube?: { slug: string };
  };

/** Text of the first test page (wave 1) and the passage the feedback comment anchors to. */
const V1_SENTENCE = "Published by the SupaSites e2e script.";
const ANCHOR = { prefix: "Published by the ", exact: "SupaSites e2e script", suffix: "." };

const need = <T>(value: T | undefined, what: string): T => {
  if (value === undefined) throw new Error(`missing ${what} from an earlier step`);
  return value;
};

/** Creates a page through MCP and registers its deletion immediately. */
async function publishTestPage(ctx: Ctx, title: string, content: string, extra: Record<string, unknown> = {}) {
  const mcp = need(ctx.mcp, "MCP session");
  const result = await mcp.callTool("publish_page", { title, content, format: "markdown", visibility: "unlisted", ...extra });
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

/** Wave 4 test pages: two clearly different topics, worded so the semantic queries share none of their words. */
const BREAD_PAGE = {
  title: "Sourdough at home",
  content:
    "# Sourdough at home\n\nFeed the starter the night before. Mix 500 g of flour, 350 g of water and 10 g of salt with 100 g of active starter. Fold the dough every half hour for two hours, shape a round boule, proof it overnight in the fridge, then cook it in a preheated cast-iron pot at 250 °C until the crust is deep brown.",
};
const KUBE_PAGE = {
  title: "Kubernetes pod autoscaling",
  content:
    "# Kubernetes pod autoscaling\n\nThe HorizontalPodAutoscaler changes the replica count of a Deployment from metrics such as CPU utilization. Set resource requests on every container, install metrics-server, then declare minReplicas, maxReplicas and a target averageUtilization. The cluster autoscaler adds nodes when pending pods cannot be scheduled.",
};
/** Paraphrases with none of the page words. */
const BREAD_QUERY = "baking a loaf with wild yeast";
const KUBE_QUERY = "automatically adding more container replicas when traffic grows";

/** Reruns `fn` until it stops throwing or `timeoutMs` passes; rethrows the last error. */
async function retry<T>(fn: () => Promise<T>, timeoutMs = 10_000, intervalMs = 1_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      return await fn();
    } catch (error) {
      if (Date.now() + intervalMs > deadline) throw error;
      await sleep(intervalMs);
    }
  }
}

/** Slugs of a search_pages result, best match first. */
async function searchSlugs(ctx: Ctx, args: Record<string, unknown>): Promise<string[]> {
  const result = await need(ctx.mcp, "MCP session").callTool("search_pages", args);
  const pages = firstArray(result.structuredContent, "pages", "results") ?? [];
  return pages.map((p) => String(p.slug));
}

/** The project ref from https://<ref>.supabase.co. */
const projectRef = (supabaseUrl: string): string => new URL(supabaseUrl).hostname.split(".")[0];

const shape = (value: unknown): string => JSON.stringify(value ?? null).slice(0, 600);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj => typeof value === "object" && value !== null && !Array.isArray(value);

/** The first array in structuredContent (its key is not pinned by the contract), preferring `keys`. */
function firstArray(sc: Obj | undefined, ...keys: string[]): Obj[] | undefined {
  if (!sc) return undefined;
  for (const key of keys) if (Array.isArray(sc[key])) return sc[key] as Obj[];
  const any = Object.values(sc).find(Array.isArray);
  return any as Obj[] | undefined;
}

/** Depth-first search for an object matching `match` anywhere in `value`. */
function findObject(value: unknown, match: (o: Obj) => boolean): Obj | undefined {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findObject(item, match);
      if (found) return found;
    }
  } else if (isObj(value)) {
    if (match(value)) return value;
    for (const child of Object.values(value)) {
      const found = findObject(child, match);
      if (found) return found;
    }
  }
  return undefined;
}

/** camelCase or snake_case field. */
const field = (o: Obj | undefined, camel: string, snake: string): unknown => o?.[camel] ?? o?.[snake];

async function getPageSc(ctx: Ctx): Promise<{ page: Obj; sc: Obj }> {
  const slug = need(ctx.page, "published page").slug;
  const result = await need(ctx.mcp, "MCP session").callTool("get_page", { slug });
  const sc = result.structuredContent ?? {};
  check(isObj(sc.page), `get_page structuredContent.page missing: ${shape(sc)}`);
  return { page: sc.page, sc };
}

async function viewCount(ctx: Ctx): Promise<number> {
  const { page } = await getPageSc(ctx);
  check(typeof page.viewCount === "number", `get_page page.viewCount is not a number: ${shape(page)}`);
  return page.viewCount;
}

async function commentCount(ctx: Ctx): Promise<number> {
  const { page } = await getPageSc(ctx);
  check(typeof page.commentCount === "number", `get_page page.commentCount is not a number: ${shape(page)}`);
  return page.commentCount;
}

async function rawText(ctx: Ctx, query = ""): Promise<{ status: number; body: string }> {
  const slug = need(ctx.page, "published page").slug;
  const res = await fetch(`${ctx.base}/raw/${slug}${query}`);
  return { status: res.status, body: await res.text() };
}

async function openFeedback(ctx: Ctx): Promise<{ result: ToolCallResult; item: Obj | undefined }> {
  const result = await need(ctx.mcp, "MCP session").callTool("list_open_feedback", { slug: need(ctx.page, "published page").slug });
  const commentId = need(ctx.commentId, "comment id");
  // list_open_feedback groups comments by page: { feedback: [{ page, comments: [...] }] }.
  const groups = firstArray(result.structuredContent, "feedback", "items", "comments") ?? [];
  const items = groups.flatMap((group) => (Array.isArray(group.comments) ? (group.comments as Obj[]) : [group]));
  return { result, item: items.find((item) => item.id === commentId) };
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
          // Real clients add offline_access themselves (the server never advertises it).
          scope: [...SCOPES, "offline_access"].join(" "),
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
      ctx.refreshToken = body.refresh_token;
      const claims = decodeJwt(body.access_token);
      check(claims.client_id === clientId, `client_id claim is ${claims.client_id}, expected ${clientId}`);
      const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
      check(aud.includes("authenticated"), `aud is ${JSON.stringify(claims.aud)}, expected "authenticated"`);
      check(claims.iss === `${ctx.supabaseUrl}/auth/v1`, `iss is ${claims.iss}`);
      return `scope "${claims.scope ?? ""}", refresh token ${body.refresh_token ? "yes" : "no"}`;
    },
  },
  {
    name: "token exchange issued a refresh token",
    async run(ctx) {
      check(ctx.refreshToken, "no refresh_token in the token response although offline_access was requested");
      return "offline_access honored";
    },
  },
  {
    name: "refresh token grant",
    async run(ctx) {
      const as = need(ctx.as, "AS metadata");
      const clientId = need(ctx.client, "client").client_id;
      const oldAccess = need(ctx.accessToken, "access token");
      const oldRefresh = need(ctx.refreshToken, "refresh token");
      const { status, body } = await getJson<{ access_token?: string; refresh_token?: string; error?: string; error_description?: string }>(
        as.token_endpoint,
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
          body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: oldRefresh, client_id: clientId }),
        },
      );
      check(status === 200 && body.access_token, `refresh → ${status}: ${body.error_description ?? body.error ?? "no access_token"}`);
      check(body.access_token !== oldAccess, "refresh returned the same access token");
      check(body.refresh_token, "refresh returned no refresh_token");
      const rotated = body.refresh_token !== oldRefresh;
      const claims = decodeJwt(body.access_token);
      check(claims.client_id === clientId, `refreshed client_id claim is ${claims.client_id}, expected ${clientId}`);
      check(claims.sub === need(ctx.user, "signed-in user").userId, `refreshed sub is ${claims.sub}`);
      ctx.refreshedToken = body.access_token;
      ctx.refreshToken = body.refresh_token;
      return `new access token, refresh token ${rotated ? "rotated" : "NOT rotated"}`;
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
    name: "tampered tokens are rejected",
    async run(ctx) {
      const token = need(ctx.accessToken, "access token");
      const [header, payload, signature] = token.split(".");
      // Swap a leading signature character: the last one of an ES256 signature carries only 2 of
      // its 6 bits, so changing it can leave the decoded signature (and the token) still valid.
      const badSignature = `${header}.${payload}.${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`;
      // Re-encoded payload with another client_id under the original signature.
      const claims = { ...decodeJwt(token), client_id: "00000000-0000-0000-0000-000000000000" };
      const badPayload = `${header}.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.${signature}`;
      const unsigned = `${Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url")}.${payload}.`;
      for (const [label, bad] of [["signature", badSignature], ["payload", badPayload], ["alg none", unsigned]] as const) {
        const { status } = await new McpHttp(ctx.mcpUrl, bad).post({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "e2e", version: "1" } },
        });
        // 401 from our verifier, or 403 when an edge firewall (Vercel) blocks an obviously forged JWT first.
        check(status === 401 || status === 403, `POST /mcp with a token with a tampered ${label} → ${status}, expected 401 (or 403 from the edge firewall)`);
      }
      return "signature, payload and alg none → 401";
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

  // ---------------------------------------------------------------------------
  // Wave 2: versions, search, views, bridge and the feedback loop
  // ---------------------------------------------------------------------------
  {
    name: "tools/list has the wave 2 tools and the current widget",
    async run(ctx) {
      const { tools } = await need(ctx.mcp, "MCP session").request<{ tools: ToolInfo[] }>("tools/list");
      ctx.tools = tools;
      const names = tools.map((t) => t.name);
      const missing = WAVE2_TOOLS.filter((name) => !names.includes(name));
      check(missing.length === 0, `missing tools: ${missing.join(", ")} (got ${names.join(", ")})`);
      for (const name of ["publish_page", "get_page", "list_pages", "search_pages"]) {
        const uri = widgetUri(tools.find((t) => t.name === name)?._meta);
        check(uri === WIDGET_URI, `${name} _meta.ui.resourceUri is ${uri}, expected ${WIDGET_URI}`);
      }
      return WAVE2_TOOLS.join(", ");
    },
  },
  {
    name: "raw page injects the bridge script",
    async run(ctx) {
      const { status, body } = await rawText(ctx, "?preview=1");
      check(status === 200, `GET /raw → ${status}`);
      const tag = /<script src="([^"]*\/bridge\.js)"><\/script>/i.exec(body);
      check(tag, `no <script src=".../bridge.js"> in the raw page: …${body.slice(-300)}`);
      const closing = body.toLowerCase().lastIndexOf("</body");
      check(closing === -1 || tag.index < closing, "bridge script is not before </body>");
      return tag[1];
    },
  },
  {
    name: "views are counted, previews are not",
    async run(ctx) {
      const before = await viewCount(ctx);
      const { status } = await rawText(ctx);
      check(status === 200, `GET /raw → ${status}`);
      await sleep(1500);
      const afterView = await viewCount(ctx);
      check(afterView >= before + 1 && afterView >= 1, `viewCount ${before} → ${afterView} after GET /raw, expected +1`);
      const preview = await rawText(ctx, "?preview=1");
      check(preview.status === 200, `GET /raw?preview=1 → ${preview.status}`);
      await sleep(1500);
      const afterPreview = await viewCount(ctx);
      check(afterPreview === afterView, `viewCount ${afterView} → ${afterPreview} after GET /raw?preview=1, expected unchanged`);
      return `viewCount ${before} → ${afterView}, preview kept ${afterPreview}`;
    },
  },
  {
    name: "republish, versions, ?v=1 and rollback",
    async run(ctx) {
      const page = need(ctx.page, "published page");
      const mcp = need(ctx.mcp, "MCP session");
      ctx.v2Word = `zebra${Date.now()}`;
      const republish = await mcp.callTool("publish_page", {
        slug: page.slug,
        title: page.title,
        format: "markdown",
        content: `# ${page.title}\n\nSecond version with the word ${ctx.v2Word}.`,
      });
      const v2 = republish.structuredContent?.page as Obj | undefined;
      check(v2?.slug === page.slug && v2?.version === 2, `republish should give ${page.slug} v2: ${shape(republish.structuredContent)}`);

      const versionsResult = await mcp.callTool("list_versions", { slug: page.slug });
      const versions = firstArray(versionsResult.structuredContent, "versions") ?? [];
      check(versions.length === 2, `list_versions should return 2 versions: ${shape(versionsResult.structuredContent)}`);
      check(versions[0].version === 2 && versions[1].version === 1, `list_versions is not newest first: ${shape(versions)}`);
      check(versions[0].current === true && versions[1].current !== true, `current should be v2 only: ${shape(versions)}`);

      const current = await rawText(ctx);
      check(current.body.includes(ctx.v2Word), "GET /raw does not serve v2 after republish");
      const old = await rawText(ctx, "?v=1");
      check(old.status === 200 && old.body.includes(V1_SENTENCE) && !old.body.includes(ctx.v2Word), `GET /raw?v=1 → ${old.status}, not the v1 content`);
      const bad = await rawText(ctx, "?v=abc");
      check(bad.status === 400, `GET /raw?v=abc → ${bad.status}, expected 400`);
      const missing = await rawText(ctx, "?v=99");
      check(missing.status === 404, `GET /raw?v=99 → ${missing.status}, expected 404`);

      const rollback = await mcp.callTool("rollback_page", { slug: page.slug, version: 1 });
      const v3 = (rollback.structuredContent?.page ?? rollback.structuredContent) as Obj | undefined;
      check(v3?.version === 3, `rollback_page to v1 should create v3: ${shape(rollback.structuredContent)}`);
      const rolled = await rawText(ctx);
      check(rolled.body.includes(V1_SENTENCE) && !rolled.body.includes(ctx.v2Word), "GET /raw does not serve the v1 content after rollback");
      return "v1 → v2 → rollback → v3";
    },
  },
  {
    name: "search_pages finds the page",
    async run(ctx) {
      const page = need(ctx.page, "published page");
      // The title is `e2e <timestamp>`; the v2 word left the content with the rollback.
      const query = page.title.split(" ").pop() as string;
      const result = await need(ctx.mcp, "MCP session").callTool("search_pages", { query });
      check(JSON.stringify(result.structuredContent ?? {}).includes(page.slug), `search_pages "${query}" lacks ${page.slug}: ${shape(result.structuredContent)}`);
      return `query "${query}"`;
    },
  },
  {
    name: "feedback: a reader comment shows up for the agent",
    async run(ctx) {
      const user = need(ctx.user, "signed-in user");
      const { page, sc } = await getPageSc(ctx);
      check(typeof page.id === "string", `get_page page.id missing: ${shape(page)}`);
      ctx.pageId = page.id;
      ctx.commentCountBefore = await commentCount(ctx);
      check(Array.isArray(sc.openComments), `get_page structuredContent.openComments is not an array: ${shape(sc)}`);

      const { data, error } = await user.supabase
        .from("comments")
        .insert({ page_id: page.id, body: "e2e: please clarify this passage", author_name: "e2e", anchor: ANCHOR, version: page.version })
        .select("id")
        .single();
      check(!error && data, `insert comment failed: ${error?.code} ${error?.message}`);
      ctx.commentId = data.id as string;

      const after = await getPageSc(ctx);
      const open = after.sc.openComments;
      check(Array.isArray(open) && open.some((c) => isObj(c) && c.id === ctx.commentId), `get_page openComments lacks the comment: ${shape(open)}`);
      const count = after.page.commentCount as number;
      check(count >= 1 && count === ctx.commentCountBefore + 1, `commentCount ${ctx.commentCountBefore} → ${count}, expected +1`);

      const { result, item } = await openFeedback(ctx);
      check(item, `list_open_feedback lacks the comment: ${shape(result.structuredContent)}`);
      const anchor = item.anchor as Obj | undefined;
      const quote = anchor?.exact ?? item.quote;
      check(quote === ANCHOR.exact, `list_open_feedback item has no quote "${ANCHOR.exact}": ${shape(item)}`);
      return `comment ${ctx.commentId}`;
    },
  },
  {
    name: "feedback: reply_to_comment posts an agent reply",
    async run(ctx) {
      const commentId = need(ctx.commentId, "comment id");
      const result = await need(ctx.mcp, "MCP session").callTool("reply_to_comment", { comment_id: commentId, body: "e2e: clarified in the next version" });
      const reply = findObject(result.structuredContent, (o) => field(o, "parentId", "parent_id") === commentId);
      check(reply, `reply_to_comment structuredContent has no reply with parentId ${commentId}: ${shape(result.structuredContent)}`);
      check(reply.source === "agent", `reply source is ${reply.source}, expected agent`);

      const { result: feedback, item } = await openFeedback(ctx);
      check(item, `list_open_feedback lost the comment after the reply: ${shape(feedback.structuredContent)}`);
      check(Array.isArray(item.replies) && item.replies.length === 1, `list_open_feedback item should have 1 reply: ${shape(item)}`);

      const count = await commentCount(ctx);
      check(count === need(ctx.commentCountBefore, "count") + 1, `commentCount changed to ${count} after a reply (replies must not count)`);
      return `reply ${reply.id}`;
    },
  },
  {
    name: "feedback: resolve_comment closes it",
    async run(ctx) {
      const commentId = need(ctx.commentId, "comment id");
      const result = await need(ctx.mcp, "MCP session").callTool("resolve_comment", { comment_id: commentId });
      const page = result.structuredContent?.page as Obj | undefined;
      const before = need(ctx.commentCountBefore, "count");
      check(typeof page?.commentCount === "number", `resolve_comment structuredContent.page.commentCount missing: ${shape(result.structuredContent)}`);
      check(page.commentCount === before, `resolve_comment page.commentCount is ${page.commentCount}, expected ${before}`);

      const { result: feedback, item } = await openFeedback(ctx);
      check(!item, `list_open_feedback still lists the resolved comment: ${shape(feedback.structuredContent)}`);
      return `commentCount back to ${page.commentCount}`;
    },
  },

  // ---------------------------------------------------------------------------
  // Wave 3: identity with the refreshed token
  // ---------------------------------------------------------------------------
  {
    name: "whoami with the refreshed access token",
    async run(ctx) {
      // A new MCP session authenticated only by the token from the refresh grant.
      const mcp = new McpHttp(ctx.mcpUrl, need(ctx.refreshedToken, "refreshed access token"));
      await mcp.initialize();
      const { tools } = await mcp.request<{ tools: ToolInfo[] }>("tools/list");
      const names = tools.map((t) => t.name);
      const missing = WAVE3_TOOLS.filter((name) => !names.includes(name));
      check(missing.length === 0, `missing tools: ${missing.join(", ")}`);

      const result = await mcp.callTool("whoami", {});
      const sc = result.structuredContent ?? {};
      const user = sc.user as Obj | undefined;
      const userId = need(ctx.user, "signed-in user").userId;
      check(isObj(user) && user.id === userId, `whoami user.id is ${user?.id}, expected ${userId}: ${shape(sc)}`);
      check(typeof sc.pageCount === "number" && sc.pageCount >= 1, `whoami pageCount should be a number >= 1 (the test page exists): ${shape(sc)}`);
      return `${user.userName ?? "?"}, ${sc.pageCount} pages`;
    },
  },

  // ---------------------------------------------------------------------------
  // Wave 4: embeddings, semantic search, related pages and expiry
  // ---------------------------------------------------------------------------
  {
    name: "tools/list has the wave 4 tools and arguments",
    async run(ctx) {
      const { tools } = await need(ctx.mcp, "MCP session").request<{ tools: ToolInfo[] }>("tools/list");
      ctx.tools = tools;
      const names = tools.map((t) => t.name);
      const missing = WAVE4_TOOLS.filter((name) => !names.includes(name));
      check(missing.length === 0, `missing tools: ${missing.join(", ")} (got ${names.join(", ")})`);
      const props = (name: string) => Object.keys(((tools.find((t) => t.name === name)?.inputSchema as Obj | undefined)?.properties as Obj | undefined) ?? {});
      check(props("search_pages").includes("mode"), `search_pages has no mode argument: ${props("search_pages").join(", ")}`);
      check(props("publish_page").includes("expires_in_days"), `publish_page has no expires_in_days argument: ${props("publish_page").join(", ")}`);
      check(props("related_pages").includes("slug"), `related_pages has no slug argument: ${props("related_pages").join(", ")}`);
      return `${WAVE4_TOOLS.join(", ")}; search_pages.mode, publish_page.expires_in_days`;
    },
  },
  {
    name: "publish two pages on different topics, one expiring in 1 day",
    async run(ctx) {
      const stamp = Date.now();
      const publishedAt = Date.now();
      const bread = await publishTestPage(ctx, `${BREAD_PAGE.title} ${stamp}`, BREAD_PAGE.content, { expires_in_days: 1 });
      ctx.bread = { slug: bread.slug, publishedAt };
      const kube = await publishTestPage(ctx, `${KUBE_PAGE.title} ${stamp}`, KUBE_PAGE.content);
      ctx.kube = { slug: kube.slug };
      const expiresAt = (bread.result.structuredContent?.page as Obj | undefined)?.expiresAt;
      check(typeof expiresAt === "string", `publish_page with expires_in_days should return page.expiresAt: ${shape(bread.result.structuredContent)}`);
      // Rejected either as a tool error (isError) or as a JSON-RPC invalid-params error.
      let invalid: ToolCallResult | undefined;
      try {
        invalid = await need(ctx.mcp, "MCP session").request<ToolCallResult>("tools/call", {
          name: "publish_page",
          arguments: { title: "e2e invalid expiry", content: "x", format: "markdown", expires_in_days: 0 },
        });
      } catch (error) {
        check(/JSON-RPC error/.test(String(error)), `publish_page with expires_in_days: 0 failed oddly: ${error}`);
      }
      if (invalid && !invalid.isError) {
        // Registered for deletion anyway so a wrongly accepted page does not linger.
        const slug = (invalid.structuredContent?.page as Obj | undefined)?.slug;
        if (typeof slug === "string") ctx.defer(`delete_page ${slug}`, () => need(ctx.mcp, "MCP session").callTool("delete_page", { slug, confirm: slug }));
      }
      check(!invalid || invalid.isError, "publish_page with expires_in_days: 0 should be rejected");
      return `bread ${bread.slug} (expires ${expiresAt}), kubernetes ${kube.slug}; expires_in_days 0 rejected`;
    },
  },
  {
    name: "get_page shows expiresAt about 1 day ahead",
    async run(ctx) {
      const mcp = need(ctx.mcp, "MCP session");
      const bread = need(ctx.bread, "bread page");
      const result = await mcp.callTool("get_page", { slug: bread.slug });
      const page = result.structuredContent?.page as Obj | undefined;
      const expiresAt = page?.expiresAt;
      check(typeof expiresAt === "string", `get_page page.expiresAt missing: ${shape(page)}`);
      const expected = bread.publishedAt + 86_400_000;
      const drift = Date.parse(expiresAt) - expected;
      check(Math.abs(drift) <= 5 * 60_000, `expiresAt ${expiresAt} is ${Math.round(drift / 1000)} s from now + 1 day (allowed ±5 min)`);

      const kube = await mcp.callTool("get_page", { slug: need(ctx.kube, "kubernetes page").slug });
      const kubeExpires = (kube.structuredContent?.page as Obj | undefined)?.expiresAt;
      check(kubeExpires === null || kubeExpires === undefined, `page without expires_in_days should never expire, got expiresAt ${kubeExpires}`);
      return `${expiresAt} (drift ${Math.round(drift / 1000)} s); the other page never expires`;
    },
  },
  {
    name: "semantic search ranks the matching page first",
    async run(ctx) {
      const bread = need(ctx.bread, "bread page").slug;
      const kube = need(ctx.kube, "kubernetes page").slug;
      const [breadHits, kubeHits] = await retry(async () => {
        const b = await searchSlugs(ctx, { query: BREAD_QUERY, mode: "semantic" });
        check(b[0] === bread, `search_pages "${BREAD_QUERY}" (semantic) should rank ${bread} first, got [${b.join(", ")}]`);
        const k = await searchSlugs(ctx, { query: KUBE_QUERY, mode: "semantic" });
        check(k[0] === kube, `search_pages "${KUBE_QUERY}" (semantic) should rank ${kube} first, got [${k.join(", ")}]`);
        return [b, k];
      });
      const breadKubeRank = breadHits.indexOf(kube);
      check(breadKubeRank === -1 || breadKubeRank > 0, "the kubernetes page outranked the bread page");
      return `"${BREAD_QUERY}" → ${breadHits[0]}, "${KUBE_QUERY}" → ${kubeHits[0]}`;
    },
  },
  {
    name: "text mode misses the paraphrase, hybrid (default) finds it",
    async run(ctx) {
      const bread = need(ctx.bread, "bread page").slug;
      const text = await searchSlugs(ctx, { query: BREAD_QUERY, mode: "text" });
      check(!text.includes(bread), `text search for "${BREAD_QUERY}" should not match ${bread} (no shared words), got [${text.join(", ")}]`);
      const hybrid = await retry(async () => {
        const slugs = await searchSlugs(ctx, { query: BREAD_QUERY });
        check(slugs.includes(bread), `hybrid search for "${BREAD_QUERY}" lacks ${bread}: [${slugs.join(", ")}]`);
        return slugs;
      });
      return `text ${text.length} hits without it, hybrid rank ${hybrid.indexOf(bread) + 1}`;
    },
  },
  {
    name: "related_pages links the two pages",
    async run(ctx) {
      const mcp = need(ctx.mcp, "MCP session");
      const bread = need(ctx.bread, "bread page").slug;
      const kube = need(ctx.kube, "kubernetes page").slug;
      const lookup = async (slug: string, other: string) => {
        const result = await mcp.callTool("related_pages", { slug, limit: 20 });
        const sc = result.structuredContent ?? {};
        check(sc.slug === slug, `related_pages structuredContent.slug is ${sc.slug}, expected ${slug}`);
        const related = Array.isArray(sc.related) ? (sc.related as Obj[]) : undefined;
        check(related, `related_pages structuredContent.related is not an array: ${shape(sc)}`);
        check(!related.some((r) => r.slug === slug), `related_pages ${slug} lists the page itself`);
        const hit = related.find((r) => r.slug === other);
        check(hit, `related_pages ${slug} lacks ${other}: ${shape(related)}`);
        check(typeof hit.similarity === "number" && Number.isFinite(hit.similarity), `similarity is not a number: ${shape(hit)}`);
        check(typeof hit.url === "string" && hit.url.endsWith(`/p/${other}`), `related url should end with /p/${other}: ${hit.url}`);
        check(typeof hit.id === "string" && typeof hit.title === "string", `related item lacks id or title: ${shape(hit)}`);
        return hit.similarity as number;
      };
      const [a, b] = await retry(async () => [await lookup(bread, kube), await lookup(kube, bread)]);
      return `bread → kubernetes ${a.toFixed(3)}, kubernetes → bread ${b.toFixed(3)}`;
    },
  },
  {
    name: "pg_cron job supasites-expire exists",
    async run(ctx) {
      const token = ctx.accessTokenPat;
      if (!token) throw new SkipStep("set SUPABASE_ACCESS_TOKEN or pass --access-token=<personal access token> to query cron.job");
      const ref = projectRef(ctx.supabaseUrl);
      const { status, body } = await getJson<Array<{ jobname?: string; schedule?: string; active?: boolean }> | { message?: string }>(
        `https://api.supabase.com/v1/projects/${ref}/database/query`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ query: "select jobname, schedule, active from cron.job where jobname = 'supasites-expire'" }),
        },
      );
      check(status === 200 || status === 201, `Management API database/query → ${status}: ${shape(body)}`);
      check(Array.isArray(body) && body.length === 1, `cron.job has no supasites-expire job: ${shape(body)}`);
      const job = body[0];
      check(job.active !== false, "supasites-expire is not active");
      check(job.schedule === "*/5 * * * *", `supasites-expire schedule is ${job.schedule}, expected */5 * * * *`);
      return `${job.jobname} "${job.schedule}" active`;
    },
  },
];

const env = scriptEnv();
await runSteps<Ctx>(`SupaSites e2e (${env.base})`, { ...env, mcpUrl: `${env.base}/mcp`, createdSlugs: [], accessTokenPat: argFlag("access-token") ?? process.env.SUPABASE_ACCESS_TOKEN }, steps);
