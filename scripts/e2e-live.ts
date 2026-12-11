/**
 * End-to-end check of the live page updates: the server broadcasts `page-updated` on the public
 * Realtime channel `page:<slug>` after every publish, rollback, agent reply and resolve.
 *
 *   bun scripts/e2e-live.ts [base-url]      (default http://localhost:3000)
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, E2E_EMAIL and E2E_PASSWORD
 * (from .env.local). Gets an OAuth token for the MCP server with the client cached in
 * /tmp/supasites-e2e-client.json, listens as an anonymous viewer, and always deletes its page,
 * unsubscribes, revokes its grant and signs out.
 */
import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { scriptEnv, type ScriptEnv } from "./lib/env";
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
  type AsMetadata,
  type ClientInfo,
  type TestUser,
} from "./lib/oauth";
import { check, runSteps, type BaseContext, type Step } from "./lib/runner";

const EVENT = "page-updated";
const EVENT_TIMEOUT_MS = 5000;

type PageUpdated = { version?: unknown; reason?: unknown };
type Received = { at: number; payload: PageUpdated };

type Ctx = BaseContext &
  ScriptEnv & {
    mcpUrl: string;
    as?: AsMetadata;
    client?: ClientInfo;
    user?: TestUser;
    accessToken?: string;
    mcp?: McpHttp;
    page?: { id: string; slug: string };
    viewer?: SupabaseClient;
    channel?: RealtimeChannel;
    received: Received[];
    commentId?: string;
  };

const need = <T>(value: T | undefined, what: string): T => {
  if (value === undefined) throw new Error(`missing ${what} from an earlier step`);
  return value;
};

const shape = (value: unknown): string => JSON.stringify(value ?? null).slice(0, 400);

/** Runs `action`, then waits for the next `page-updated` event and checks its payload. */
async function expectEvent(ctx: Ctx, expected: { version: number; reason: string }, action: () => Promise<unknown>): Promise<string> {
  const before = ctx.received.length;
  const started = performance.now();
  await action();
  const acted = performance.now();
  while (ctx.received.length === before && performance.now() - acted < EVENT_TIMEOUT_MS) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  const event = ctx.received[before];
  check(event, `no ${EVENT} event within ${EVENT_TIMEOUT_MS / 1000} s after the call`);
  check(
    event.payload.version === expected.version && event.payload.reason === expected.reason,
    `${EVENT} payload is ${shape(event.payload)}, expected ${shape(expected)}`,
  );
  return `${shape(event.payload)} ${Math.round(event.at - acted)} ms after the call returned (${Math.round(event.at - started)} ms after it started)`;
}

/** Version and slug of a page in a tool result (`structuredContent.page` or the result itself). */
function pageOf(sc: Record<string, unknown> | undefined): { id?: unknown; slug?: unknown; version?: unknown } | undefined {
  return (sc?.page ?? sc) as { id?: unknown; slug?: unknown; version?: unknown } | undefined;
}

const steps: Step<Ctx>[] = [
  {
    name: "oauth: client, sign-in, consent and token",
    async run(ctx) {
      const as = await fetchAsMetadata(ctx.supabaseUrl);
      ctx.as = as;
      let client = readCachedClient(ctx.supabaseUrl);
      const fromCache = Boolean(client);
      if (!client) {
        client = await registerClient(as);
        writeCachedClient(ctx.supabaseUrl, client);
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
          scope: [...SCOPES, "offline_access"].join(" "),
          resource: ctx.mcpUrl,
        }).toString();
        return url;
      };
      let authorizationId: string;
      try {
        authorizationId = await authorizationIdFrom(authorizeUrl(client.client_id));
      } catch (error) {
        // A cached client may have been deleted on the server: register a fresh one once.
        if (!fromCache) throw error;
        forgetCachedClient(ctx.supabaseUrl);
        client = await registerClient(as);
        writeCachedClient(ctx.supabaseUrl, client);
        authorizationId = await authorizationIdFrom(authorizeUrl(client.client_id));
      }
      ctx.client = client;

      const user = await signInTestUser(ctx);
      ctx.user = user;
      ctx.defer("sign out", () => signOutTestUser(user));

      const clientId = client.client_id;
      const redirect = await approveAuthorization(user.supabase, authorizationId);
      ctx.defer(`revoke grant ${clientId}`, () => revokeGrant(user.supabase, clientId));
      check(redirect.searchParams.get("state") === state, "state in redirect_url does not match");
      const code = redirect.searchParams.get("code");
      check(code, `redirect_url has no code: ${redirect.searchParams.get("error_description") ?? redirect.searchParams.get("error")}`);

      const { status, body } = await getJson<{ access_token?: string; error?: string; error_description?: string }>(as.token_endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code,
          redirect_uri: REDIRECT_URI,
          client_id: clientId,
          code_verifier: pkce.verifier,
        }),
      });
      check(status === 200 && body.access_token, `token → ${status}: ${body.error_description ?? body.error ?? shape(body)}`);
      ctx.accessToken = body.access_token;
      return `client ${clientId}${fromCache ? " (cached)" : ""}, user ${user.userId}`;
    },
  },
  {
    name: "mcp initialize",
    async run(ctx) {
      ctx.mcp = new McpHttp(ctx.mcpUrl, need(ctx.accessToken, "access token"));
      const init = await ctx.mcp.initialize();
      return `${init.serverInfo?.name ?? "?"}, protocol ${init.protocolVersion}`;
    },
  },
  {
    name: "publish_page creates a page",
    async run(ctx) {
      const mcp = need(ctx.mcp, "MCP session");
      const result = await mcp.callTool("publish_page", {
        title: `e2e live ${Date.now()}`,
        content: "# Live updates\n\nVersion 1, published by the SupaSites live e2e script.",
        format: "markdown",
        visibility: "unlisted",
      });
      const page = pageOf(result.structuredContent);
      check(typeof page?.slug === "string" && typeof page.id === "string", `publish_page has no page slug and id: ${shape(result.structuredContent)}`);
      const slug = page.slug;
      ctx.page = { id: page.id as string, slug };
      ctx.defer(`delete_page ${slug}`, async () => {
        await mcp.callTool("delete_page", { slug, confirm: slug });
      });
      check(page.version === 1, `new page version is ${shape(page.version)}, expected 1`);
      return `slug ${slug}`;
    },
  },
  {
    name: "anonymous viewer subscribes to page:<slug>",
    async run(ctx) {
      const slug = need(ctx.page, "published page").slug;
      const viewer = createClient(ctx.supabaseUrl, ctx.publishableKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      ctx.viewer = viewer;
      const channel = viewer.channel(`page:${slug}`).on("broadcast", { event: EVENT }, (message) => {
        ctx.received.push({ at: performance.now(), payload: (message.payload ?? {}) as PageUpdated });
      });
      ctx.channel = channel;
      ctx.defer(`unsubscribe page:${slug}`, () => viewer.removeChannel(channel));
      const started = performance.now();
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`not SUBSCRIBED within ${EVENT_TIMEOUT_MS / 1000} s`)), EVENT_TIMEOUT_MS);
        channel.subscribe((status, error) => {
          if (status === "SUBSCRIBED") {
            clearTimeout(timer);
            resolve();
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            clearTimeout(timer);
            reject(new Error(`subscribe → ${status}${error ? `: ${error.message}` : ""}`));
          }
        });
      });
      return `SUBSCRIBED in ${Math.round(performance.now() - started)} ms (publishable key, no session)`;
    },
  },
  {
    name: "republish broadcasts { version: 2, reason: 'publish' }",
    async run(ctx) {
      const slug = need(ctx.page, "published page").slug;
      return expectEvent(ctx, { version: 2, reason: "publish" }, async () => {
        const result = await need(ctx.mcp, "MCP session").callTool("publish_page", {
          slug,
          title: "e2e live v2",
          content: "# Live updates\n\nVersion 2, republished by the SupaSites live e2e script.",
          format: "markdown",
        });
        const page = pageOf(result.structuredContent);
        check(page?.version === 2, `republish version is ${shape(page?.version)}, expected 2`);
      });
    },
  },
  {
    name: "rollback_page broadcasts { version: 3, reason: 'rollback' }",
    async run(ctx) {
      const slug = need(ctx.page, "published page").slug;
      return expectEvent(ctx, { version: 3, reason: "rollback" }, async () => {
        const result = await need(ctx.mcp, "MCP session").callTool("rollback_page", { slug, version: 1 });
        const page = pageOf(result.structuredContent);
        check(page?.version === 3, `rollback version is ${shape(page?.version)}, expected 3`);
      });
    },
  },
  {
    name: "reply_to_comment broadcasts { version: 3, reason: 'feedback' }",
    async run(ctx) {
      const page = need(ctx.page, "published page");
      const user = need(ctx.user, "signed-in user");
      const { data, error } = await user.supabase
        .from("comments")
        .insert({ page_id: page.id, body: "e2e live: please clarify", author_name: "e2e", version: 3 })
        .select("id")
        .single();
      check(!error && data, `insert comment failed: ${error?.code} ${error?.message}`);
      ctx.commentId = data.id as string;
      return expectEvent(ctx, { version: 3, reason: "feedback" }, () =>
        need(ctx.mcp, "MCP session").callTool("reply_to_comment", { comment_id: ctx.commentId, body: "e2e live: done" }),
      );
    },
  },
  {
    name: "resolve_comment broadcasts { version: 3, reason: 'feedback' }",
    async run(ctx) {
      return expectEvent(ctx, { version: 3, reason: "feedback" }, () =>
        need(ctx.mcp, "MCP session").callTool("resolve_comment", { comment_id: need(ctx.commentId, "comment id") }),
      );
    },
  },
];

const env = scriptEnv();
await runSteps<Ctx>(`SupaSites live e2e (${env.base})`, { ...env, mcpUrl: `${env.base}/mcp`, received: [] }, steps);
