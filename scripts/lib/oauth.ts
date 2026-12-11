import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

export const REDIRECT_URI = "http://localhost:8976/callback";
export const SCOPES = ["openid", "email", "profile"] as const;
const CLIENT_CACHE_FILE = "/tmp/supasites-e2e-client.json";

/** Metadata the scripts register with (both scripts share the same client). */
export const CLIENT_METADATA = {
  client_name: "SupaSites e2e",
  redirect_uris: [REDIRECT_URI],
  grant_types: ["authorization_code", "refresh_token"],
  response_types: ["code"],
  token_endpoint_auth_method: "none",
};

export type ClientInfo = { client_id: string; [key: string]: unknown };

export type AsMetadata = {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  registration_endpoint?: string;
  jwks_uri?: string;
  scopes_supported?: string[];
  code_challenge_methods_supported?: string[];
};

// ---------------------------------------------------------------- client cache

type CacheFile = Record<string, ClientInfo>;

function readCache(): CacheFile {
  if (!existsSync(CLIENT_CACHE_FILE)) return {};
  try {
    const parsed = JSON.parse(readFileSync(CLIENT_CACHE_FILE, "utf8"));
    return parsed && typeof parsed === "object" ? (parsed as CacheFile) : {};
  } catch {
    return {};
  }
}

/** The OAuth client registered earlier for this Supabase project, if cached. */
export function readCachedClient(supabaseUrl: string): ClientInfo | undefined {
  const entry = readCache()[supabaseUrl];
  return entry && typeof entry.client_id === "string" ? entry : undefined;
}

export function writeCachedClient(supabaseUrl: string, info: ClientInfo): void {
  const cache = readCache();
  cache[supabaseUrl] = info;
  writeFileSync(CLIENT_CACHE_FILE, JSON.stringify(cache, null, 2), { mode: 0o600 });
}

export function forgetCachedClient(supabaseUrl: string): void {
  const cache = readCache();
  delete cache[supabaseUrl];
  writeFileSync(CLIENT_CACHE_FILE, JSON.stringify(cache, null, 2), { mode: 0o600 });
}

// ---------------------------------------------------------------- discovery and registration

export async function getJson<T = unknown>(url: string, init?: RequestInit): Promise<{ status: number; headers: Headers; body: T }> {
  const res = await fetch(url, init);
  const text = await res.text();
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    throw new Error(`${init?.method ?? "GET"} ${url} → ${res.status}, not JSON: ${text.slice(0, 200)}`);
  }
  return { status: res.status, headers: res.headers, body: body as T };
}

/** RFC 8414 metadata of the Supabase Auth OAuth server (falls back to OpenID discovery). */
export async function fetchAsMetadata(supabaseUrl: string): Promise<AsMetadata> {
  const issuer = `${supabaseUrl}/auth/v1`;
  for (const path of ["/.well-known/oauth-authorization-server", "/.well-known/openid-configuration"]) {
    const res = await fetch(issuer + path);
    if (res.ok) return (await res.json()) as AsMetadata;
  }
  throw new Error(`No authorization server metadata at ${issuer}/.well-known/*`);
}

/** Dynamic client registration (RFC 7591). Hosted Supabase allows ~10 per IP per hour: cache the result. */
export async function registerClient(metadata: AsMetadata): Promise<ClientInfo> {
  if (!metadata.registration_endpoint) throw new Error("AS metadata has no registration_endpoint");
  const { status, body } = await getJson<ClientInfo & { error?: string; error_description?: string; msg?: string }>(
    metadata.registration_endpoint,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(CLIENT_METADATA) },
  );
  if (status !== 201 && status !== 200) {
    throw new Error(`registration → ${status}: ${body?.error_description ?? body?.error ?? body?.msg ?? JSON.stringify(body)}`);
  }
  if (!body?.client_id) throw new Error("registration response has no client_id");
  return body;
}

// ---------------------------------------------------------------- PKCE and authorize

const base64url = (bytes: Uint8Array): string => Buffer.from(bytes).toString("base64url");

export async function createPkce(): Promise<{ verifier: string; challenge: string }> {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return { verifier, challenge: base64url(new Uint8Array(digest)) };
}

export const randomState = (): string => base64url(crypto.getRandomValues(new Uint8Array(16)));

/**
 * Requests `authorizeUrl` without following redirects and returns the `authorization_id` from
 * the redirect to the app's `/oauth/consent`. The consent page is not loaded: the Site URL may
 * point to production while testing locally, and approval is done through supabase-js instead.
 */
export async function authorizationIdFrom(authorizeUrl: string | URL): Promise<string> {
  const res = await fetch(authorizeUrl, { redirect: "manual" });
  const location = res.headers.get("location");
  if (res.status < 300 || res.status >= 400 || !location) {
    const text = await res.text().catch(() => "");
    throw new Error(`authorize → ${res.status} (expected a redirect to /oauth/consent): ${text.slice(0, 300)}`);
  }
  const target = new URL(location, authorizeUrl);
  const error = target.searchParams.get("error");
  if (error) throw new Error(`authorize redirected with error=${error}: ${target.searchParams.get("error_description") ?? ""}`);
  if (!target.pathname.endsWith("/oauth/consent")) throw new Error(`authorize redirected to ${target.origin}${target.pathname}, not /oauth/consent`);
  const id = target.searchParams.get("authorization_id");
  if (!id) throw new Error(`consent redirect has no authorization_id: ${location}`);
  return id;
}

// ---------------------------------------------------------------- test user and consent

export type TestUser = { supabase: SupabaseClient; accessToken: string; userId: string };

/** Password sign-in of the admin-created e2e user, in memory only. */
export async function signInTestUser(opts: { supabaseUrl: string; publishableKey: string; email: string; password: string }): Promise<TestUser> {
  const supabase = createClient(opts.supabaseUrl, opts.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await supabase.auth.signInWithPassword({ email: opts.email, password: opts.password });
  if (error || !data.session) throw new Error(`signInWithPassword: ${error?.message ?? "no session"}`);
  return { supabase, accessToken: data.session.access_token, userId: data.session.user.id };
}

/** Ends only this script's session (never `global`, which would sign the user out everywhere). */
export async function signOutTestUser(user: TestUser): Promise<void> {
  const { error } = await user.supabase.auth.signOut({ scope: "local" });
  if (error) throw new Error(`signOut: ${error.message}`);
}

/**
 * What the consent page does: binds the authorization to the signed-in user with
 * getAuthorizationDetails, then approves it. Returns the client redirect URL (code + state).
 */
export async function approveAuthorization(supabase: SupabaseClient, authorizationId: string): Promise<URL> {
  const details = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
  if (details.error) throw new Error(`getAuthorizationDetails: ${details.error.message}`);
  // Already consented: Supabase answers with the redirect right away.
  if ("redirect_url" in details.data && !("authorization_id" in details.data)) return new URL(details.data.redirect_url);

  const approved = await supabase.auth.oauth.approveAuthorization(authorizationId, { skipBrowserRedirect: true });
  if (approved.error) throw new Error(`approveAuthorization: ${approved.error.message}`);
  if (!approved.data?.redirect_url) throw new Error("approveAuthorization returned no redirect_url");
  return new URL(approved.data.redirect_url);
}

/** Revokes the user's grant for the client: consent, sessions and refresh tokens of that client. */
export async function revokeGrant(supabase: SupabaseClient, clientId: string): Promise<void> {
  const { error } = await supabase.auth.oauth.revokeGrant({ clientId });
  if (error) throw new Error(`revokeGrant: ${error.message}`);
}

/** Decodes a JWT payload without verifying it. */
export function decodeJwt(token: string): Record<string, unknown> {
  const [, payload] = token.split(".");
  if (!payload) throw new Error("not a JWT");
  return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Record<string, unknown>;
}
