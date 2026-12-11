export const VISIBILITIES = ["public", "unlisted", "private"] as const;

export type Visibility = (typeof VISIBILITIES)[number];

export function isVisibility(value: unknown): value is Visibility {
  return (
    typeof value === "string" &&
    (VISIBILITIES as readonly string[]).includes(value)
  );
}

/** Longest search the dashboard sends to `search_pages`. */
export const MAX_QUERY_LENGTH = 200;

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
