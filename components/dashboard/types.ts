import type { SearchMode } from "@/lib/pages";

export const VISIBILITIES = ["public", "unlisted", "private"] as const;

export type Visibility = (typeof VISIBILITIES)[number];

export function isVisibility(value: unknown): value is Visibility {
  return (
    typeof value === "string" &&
    (VISIBILITIES as readonly string[]).includes(value)
  );
}

/** Longest search the dashboard sends to Supabase. */
export const MAX_QUERY_LENGTH = 200;

export const DEFAULT_SEARCH_MODE: SearchMode = "hybrid";

export function readDashboardQuery(value: unknown) {
  const raw: unknown = Array.isArray(value) ? value[0] : value;
  return typeof raw === "string" ? raw.trim().slice(0, MAX_QUERY_LENGTH) : "";
}

export function readDashboardMode(value: unknown): SearchMode {
  const raw: unknown = Array.isArray(value) ? value[0] : value;
  return raw === "text" || raw === "semantic" ? raw : DEFAULT_SEARCH_MODE;
}

export function dashboardHref(query: string, mode: SearchMode) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (mode !== DEFAULT_SEARCH_MODE) params.set("mode", mode);
  const search = params.toString();
  return search ? `/dashboard?${search}` : "/dashboard";
}

export type ActionResult = { ok: true } | { ok: false; error: string };

export type DashboardPage = {
  id: string;
  slug: string;
  title: string;
  format: "html" | "markdown";
  visibility: Visibility;
  version: number;
  updatedAt: string;
  /** Open top-level comments: replies and resolved comments do not count. */
  commentCount: number;
  viewCount: number;
  versionCount: number;
  expiresAt: string | null;
  /** Search results only: matched passage, matches wrapped in « and ». */
  snippet?: string;
};

export type ConnectedApp = {
  clientId: string;
  name: string;
  uri: string;
  logoUri: string;
  scopes: string[];
  grantedAt: string;
};
