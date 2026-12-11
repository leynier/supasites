/**
 * Connects to SupaSites the way real MCP clients do: only through the official
 * `@modelcontextprotocol/client` SDK (discovery, PKCE, token exchange and the transport are all
 * the SDK's). The browser consent step is replaced by a programmatic approval as the e2e user.
 *
 *   bun scripts/sdk-conformance.ts [base-url]      (default http://localhost:3000)
 *
 * Reuses the OAuth client cached in /tmp/supasites-e2e-client.json (shared with e2e-mcp.ts);
 * deletes its page, revokes its grant and signs out at the end.
 */
import {
  Client,
  StreamableHTTPClientTransport,
  UnauthorizedError,
  type OAuthClientMetadata,
  type OAuthClientProvider,
  type OAuthDiscoveryState,
  type StoredOAuthClientInformation,
  type StoredOAuthTokens,
} from "@modelcontextprotocol/client";
import { scriptEnv, type ScriptEnv } from "./lib/env";
import { WAVE1_TOOLS } from "./lib/mcp-rpc";
import {
  CLIENT_METADATA,
  REDIRECT_URI,
  SCOPES,
  approveAuthorization,
  authorizationIdFrom,
  randomState,
  readCachedClient,
  revokeGrant,
  signInTestUser,
  signOutTestUser,
  writeCachedClient,
  type ClientInfo,
  type TestUser,
} from "./lib/oauth";
import { check, runSteps, type BaseContext, type Step } from "./lib/runner";

/**
 * In-memory OAuthClientProvider. Client registration is persisted to the shared cache file so
 * the SDK does not re-register on every run; tokens, verifier and discovery state live in memory.
 * `redirectToAuthorization` plays the user: it checks the URL, approves as the e2e user and keeps
 * the callback parameters for `finishAuth`.
 */
class ScriptOAuthProvider implements OAuthClientProvider {
  private _tokens?: StoredOAuthTokens;
  private _verifier?: string;
  private _state?: string;
  private _discovery?: OAuthDiscoveryState;
  /** Query parameters of the redirect back to REDIRECT_URI, set by redirectToAuthorization. */
  callbackParams?: URLSearchParams;
  /** The authorization URL the SDK built, for reporting. */
  authorizationUrl?: URL;
  registered = false;
  /** True once the e2e user approved, i.e. a grant exists that must be revoked. */
  approved = false;

  constructor(
    private readonly env: ScriptEnv & { mcpUrl: string },
    private readonly signIn: () => Promise<TestUser>,
  ) {}

  get redirectUrl() {
    return REDIRECT_URI;
  }

  // No `scope` here: like real clients, the SDK must take it from the server's challenge/metadata.
  get clientMetadata(): OAuthClientMetadata {
    return { ...CLIENT_METADATA } as OAuthClientMetadata;
  }

  state() {
    this._state = randomState();
    return this._state;
  }

  clientInformation(): StoredOAuthClientInformation | undefined {
    return readCachedClient(this.env.supabaseUrl) as StoredOAuthClientInformation | undefined;
  }

  saveClientInformation(info: StoredOAuthClientInformation) {
    if (!readCachedClient(this.env.supabaseUrl)) this.registered = true;
    writeCachedClient(this.env.supabaseUrl, info as ClientInfo);
  }

  tokens() {
    return this._tokens;
  }

  saveTokens(tokens: StoredOAuthTokens) {
    this._tokens = tokens;
  }

  saveCodeVerifier(verifier: string) {
    this._verifier = verifier;
  }

  codeVerifier() {
    if (!this._verifier) throw new Error("no PKCE code verifier saved");
    return this._verifier;
  }

  saveDiscoveryState(state: OAuthDiscoveryState) {
    this._discovery = state;
  }

  discoveryState() {
    return this._discovery;
  }

  invalidateCredentials(scope: "all" | "client" | "tokens" | "verifier" | "discovery") {
    if (scope === "all" || scope === "tokens") this._tokens = undefined;
    if (scope === "all" || scope === "verifier") this._verifier = undefined;
    if (scope === "all" || scope === "discovery") this._discovery = undefined;
    // "client": keep the cached registration; the e2e script re-registers if it is really gone.
  }

  async redirectToAuthorization(url: URL) {
    this.authorizationUrl = url;
    const scope = url.searchParams.get("scope")?.split(" ") ?? [];
    for (const s of SCOPES) check(scope.includes(s), `authorization URL scope "${url.searchParams.get("scope")}" lacks ${s}`);
    check(url.searchParams.get("resource") === this.env.mcpUrl, `authorization URL resource is ${url.searchParams.get("resource")}, expected ${this.env.mcpUrl}`);
    check(url.searchParams.get("code_challenge_method") === "S256", "authorization URL does not use PKCE S256");
    check(url.searchParams.get("state") === this._state, "authorization URL state does not match provider.state()");

    const authorizationId = await authorizationIdFrom(url);
    const user = await this.signIn();
    const redirect = await approveAuthorization(user.supabase, authorizationId);
    this.approved = true;
    check(`${redirect.origin}${redirect.pathname}` === REDIRECT_URI, `redirect_url goes to ${redirect.origin}${redirect.pathname}`);
    check(!redirect.searchParams.get("error"), `redirect carries error=${redirect.searchParams.get("error")}`);
    // The SDK does not validate state; a real client compares it before finishAuth.
    check(redirect.searchParams.get("state") === this._state, "state in redirect_url does not match");
    check(redirect.searchParams.get("code"), "redirect_url has no code");
    this.callbackParams = redirect.searchParams;
  }
}

type Ctx = BaseContext &
  ScriptEnv & {
    mcpUrl: string;
    provider?: ScriptOAuthProvider;
    user?: TestUser;
    client?: Client;
    slug?: string;
  };

const need = <T>(value: T | undefined, what: string): T => {
  if (value === undefined) throw new Error(`missing ${what} from an earlier step`);
  return value;
};

const newClient = () => new Client({ name: "supasites-sdk-conformance", version: "1.0.0" });

const steps: Step<Ctx>[] = [
  {
    name: "first connect asks for authorization",
    async run(ctx) {
      const provider = new ScriptOAuthProvider(ctx, async () => {
        if (!ctx.user) {
          const user = await signInTestUser(ctx);
          ctx.user = user;
          ctx.defer("sign out", () => signOutTestUser(user));
        }
        return ctx.user;
      });
      ctx.provider = provider;
      const client = newClient();
      const transport = new StreamableHTTPClientTransport(new URL(ctx.mcpUrl), { authProvider: provider });
      try {
        await client.connect(transport);
        await client.close();
        throw new Error("connect succeeded without authorization");
      } catch (error) {
        if (!(error instanceof UnauthorizedError)) throw error;
      } finally {
        // Consent may exist as soon as the provider approved: always revoke it (after page cleanup).
        if (ctx.user && provider.approved) {
          const user = ctx.user;
          ctx.defer("revoke grant", async () => {
            const clientId = readCachedClient(ctx.supabaseUrl)?.client_id;
            if (!clientId) throw new Error("no cached client id to revoke");
            await revokeGrant(user.supabase, clientId);
          });
        }
      }
      check(provider.callbackParams, "SDK threw UnauthorizedError without calling redirectToAuthorization");
      return `${provider.registered ? "registered a new client" : "reused cached client"}; scope "${provider.authorizationUrl?.searchParams.get("scope")}"`;
    },
  },
  {
    name: "finishAuth + reconnect",
    async run(ctx) {
      const provider = need(ctx.provider, "provider");
      const authTransport = new StreamableHTTPClientTransport(new URL(ctx.mcpUrl), { authProvider: provider });
      await authTransport.finishAuth(need(provider.callbackParams, "callback params"));
      check(provider.tokens()?.access_token, "finishAuth stored no access token");

      const client = newClient();
      await client.connect(new StreamableHTTPClientTransport(new URL(ctx.mcpUrl), { authProvider: provider }));
      ctx.client = client;
      ctx.defer("close client", () => client.close());
      const server = client.getServerVersion();
      return `${server?.name ?? "?"} ${server?.version ?? ""}`;
    },
  },
  {
    name: "listTools",
    async run(ctx) {
      const { tools } = await need(ctx.client, "client").listTools();
      const names = tools.map((t) => t.name);
      const missing = WAVE1_TOOLS.filter((name) => !names.includes(name));
      check(missing.length === 0, `missing tools: ${missing.join(", ")}`);
      return names.join(", ");
    },
  },
  {
    name: "callTool publish_page",
    async run(ctx) {
      const client = need(ctx.client, "client");
      const title = `sdk ${Date.now()}`;
      const result = await client.callTool({
        name: "publish_page",
        arguments: { title, content: `# ${title}\n\nPublished by the SupaSites SDK conformance script.`, format: "markdown", visibility: "unlisted" },
      });
      check(!result.isError, `publish_page isError: ${JSON.stringify(result.content).slice(0, 300)}`);
      const page = (result.structuredContent as { page?: { slug?: string; url?: string } } | undefined)?.page;
      const slug = page?.slug;
      check(typeof slug === "string" && slug, `structuredContent.page.slug missing: ${JSON.stringify(result.structuredContent)}`);
      ctx.slug = slug;
      ctx.defer(`delete_page ${slug}`, async () => {
        const res = await client.callTool({ name: "delete_page", arguments: { slug, confirm: slug } });
        if (res.isError) throw new Error(JSON.stringify(res.content).slice(0, 300));
      });
      return page?.url;
    },
  },
];

const env = scriptEnv();
await runSteps<Ctx>(`SupaSites SDK conformance (${env.base})`, { ...env, mcpUrl: `${env.base}/mcp` }, steps);
