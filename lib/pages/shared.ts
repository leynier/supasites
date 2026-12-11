import type { PageFormat, PagesErrorCode, Supabase } from "./types";

/** Thrown by every lib/pages function; `message` is short and safe to show to users. */
export class PagesError extends Error {
  constructor(
    public readonly code: PagesErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "PagesError";
  }
}

/** The app origin without a trailing slash: NEXT_PUBLIC_SITE_URL, else `fallback`, else http://localhost:3000. */
export function siteOrigin(fallback?: string): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || fallback || "http://localhost:3000").replace(/\/+$/, "");
}

export const BUCKET = "pages";
export const MAX_TITLE_CHARS = 300;
export const MAX_CONTENT_BYTES = 2 * 1024 * 1024;
export const SLUG_RE = /^[a-z0-9]{8}$/;

const SLUG_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

/** 8 lowercase letters and digits from a CSPRNG, without modulo bias. */
export function generateSlug(): string {
  let slug = "";
  while (slug.length < 8) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    for (const b of bytes) {
      // 252 = 7 * 36: reject the tail so every character is equally likely.
      if (b < 252 && slug.length < 8) slug += SLUG_ALPHABET[b % 36];
    }
  }
  return slug;
}

export const isSlug = (slug: unknown): slug is string => typeof slug === "string" && SLUG_RE.test(slug);

export const extensionFor = (format: PageFormat) => (format === "markdown" ? "md" : "html");

export const contentTypeFor = (format: PageFormat) =>
  format === "markdown" ? "text/markdown; charset=utf-8" : "text/html; charset=utf-8";

export const objectPath = (ownerId: string, pageId: string, version: number, format: PageFormat) =>
  `${ownerId}/${pageId}/v${version}.${extensionFor(format)}`;

type AnyError = { code?: string; message?: string; details?: string | null; hint?: string | null; statusCode?: string | number; status?: number };

/** Logs the raw Supabase/Postgres error on the server and returns a short user-facing PagesError. */
export function toPagesError(op: string, error: unknown): PagesError {
  if (error instanceof PagesError) return error;
  const e = (error ?? {}) as AnyError;
  console.error(`[lib/pages] ${op} failed`, {
    code: e.code,
    status: e.statusCode ?? e.status,
    message: e.message,
    details: e.details,
    hint: e.hint,
  });
  const code = String(e.code ?? "");
  const status = String(e.statusCode ?? e.status ?? "");
  const message = String(e.message ?? "");
  if (code === "23505") return new PagesError("conflict", "That page already exists.");
  if (code === "42501" || status === "403" || /row-level security|permission denied/i.test(message)) {
    return new PagesError("forbidden", "You are not allowed to do that.");
  }
  if (code === "23514" || code === "22001" || code === "22P02" || code === "23502") {
    return new PagesError("invalid", "The page data is not valid.");
  }
  if (code === "PGRST116" || status === "404" || /not.?found/i.test(message)) {
    return new PagesError("not_found", "Page not found.");
  }
  if (code === "PGRST301" || code === "PGRST303" || status === "401" || /jwt/i.test(message)) {
    return new PagesError("unauthenticated", "Sign in again to continue.");
  }
  return new PagesError("internal", "Something went wrong, try again.");
}

type ClientInternals = {
  headers?: Record<string, string>;
  accessToken?: () => Promise<string | null>;
};

function bearerToken(value: string | undefined): string | null {
  const match = value?.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();
  // Only a JWT identifies a user; `Bearer <publishable key>` does not.
  return token && token.split(".").length === 3 ? token : null;
}

function decodeSub(token: string): string | null {
  try {
    const b64 = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const bytes = Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
    const json = JSON.parse(new TextDecoder().decode(bytes)) as { sub?: unknown };
    return typeof json.sub === "string" && json.sub ? json.sub : null;
  } catch {
    return null;
  }
}

/**
 * The caller's user id, or null when signed out. Works with cookie clients (session) and with clients
 * built with `global.headers.Authorization = "Bearer <jwt>"` or the `accessToken` option. The id is only
 * used to build filters and Storage paths; RLS still verifies the token on every request.
 */
export async function currentUserId(supabase: Supabase): Promise<string | null> {
  const internals = supabase as unknown as ClientInternals;
  let token: string | null = null;
  if (typeof internals.accessToken === "function") {
    token = await internals.accessToken().catch(() => null);
  } else {
    const headers = internals.headers ?? {};
    token = bearerToken(headers.Authorization ?? headers.authorization);
  }

  if (token) {
    try {
      const { data, error } = await supabase.auth.getClaims(token);
      if (error) {
        console.error("[lib/pages] getClaims(token) failed", { code: error.code, message: error.message });
        return null;
      }
      return data?.claims.sub ?? null;
    } catch {
      // With the `accessToken` option supabase.auth is unavailable; PostgREST and Storage verify the JWT.
      return decodeSub(token);
    }
  }

  try {
    const { data } = await supabase.auth.getClaims();
    if (data?.claims.sub) return data.claims.sub;
  } catch {
    // fall through to getUser
  }
  try {
    const { data } = await supabase.auth.getUser();
    return data.user?.id ?? null;
  } catch {
    return null;
  }
}

export async function requireUserId(supabase: Supabase): Promise<string> {
  const uid = await currentUserId(supabase);
  if (!uid) throw new PagesError("unauthenticated", "Sign in to continue.");
  return uid;
}

export const utf8Bytes = (text: string) => new TextEncoder().encode(text);
