import type { AuthInfo } from "@modelcontextprotocol/server";
import { createClient } from "@supabase/supabase-js";
import { createRemoteJWKSet, jwtVerify } from "jose";
import type { Database } from "@/lib/database.types";

/** Scopes the MCP server advertises and challenges with (never `offline_access`; clients add it). */
export const MCP_SCOPES = ["openid", "email", "profile"] as const;

/** The Supabase Auth issuer: `<NEXT_PUBLIC_SUPABASE_URL>/auth/v1`. */
export function supabaseIssuer(): string {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
  return `${url}/auth/v1`;
}

/** Asymmetric algorithms Supabase signing keys use (the project's JWKS serves ES256). Never HS256. */
const ALGORITHMS = ["ES256", "RS256"];

/**
 * Remote JWKS, cached per server instance. Keys are reused for 10 minutes; an unknown `kid`
 * (key rotation) triggers a refetch at most every 30 seconds; a fetch gives up after 5 seconds.
 */
let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;
function getJwks() {
  jwks ??= createRemoteJWKSet(new URL(`${supabaseIssuer()}/.well-known/jwks.json`), {
    timeoutDuration: 5_000,
    cooldownDuration: 30_000,
    cacheMaxAge: 10 * 60_000,
  });
  return jwks;
}

/**
 * Verifies a Supabase OAuth 2.1 access token for `withMcpAuth`.
 * Pins the issuer and `aud: "authenticated"`, accepts only asymmetric signatures, rejects expired
 * tokens (5 s clock tolerance) and requires the `client_id` claim, so ordinary browser session
 * tokens are rejected. Returns undefined on any failure (withMcpAuth then answers 401).
 */
export async function verifyToken(_req: Request, bearerToken?: string): Promise<AuthInfo | undefined> {
  if (!bearerToken) return undefined;
  try {
    const { payload } = await jwtVerify(bearerToken, getJwks(), {
      issuer: supabaseIssuer(),
      audience: "authenticated",
      algorithms: ALGORITHMS,
      clockTolerance: 5,
      requiredClaims: ["sub", "exp", "client_id"],
    });
    const clientId = payload.client_id;
    if (typeof clientId !== "string" || !clientId || typeof payload.sub !== "string") return undefined;
    const scopes = typeof payload.scope === "string" ? payload.scope.split(" ").filter(Boolean) : [];
    return {
      token: bearerToken,
      clientId,
      scopes,
      expiresAt: payload.exp,
      extra: { userId: payload.sub },
    };
  } catch {
    return undefined;
  }
}

/** A per-request supabase-js client that sends the user's token, so RLS runs as that user. */
export function supabaseForToken(token: string) {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    },
  );
}
