import { headers } from "next/headers";

function firstValue(value: string | null): string | null {
  const first = value?.split(",")[0]?.trim();
  return first ? first : null;
}

function isLocalHost(host: string): boolean {
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
}

/**
 * The app origin: NEXT_PUBLIC_SITE_URL when set, otherwise the request origin.
 * Reads `headers()` only in the fallback, so callers must sit inside <Suspense>.
 */
export async function getOrigin(): Promise<string> {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (siteUrl) return siteUrl.replace(/\/+$/, "");

  const h = await headers();
  const host =
    firstValue(h.get("x-forwarded-host")) ??
    firstValue(h.get("host")) ??
    "localhost:3000";
  const proto =
    firstValue(h.get("x-forwarded-proto")) ??
    (isLocalHost(host) ? "http" : "https");
  return `${proto}://${host}`;
}
