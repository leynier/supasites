export const VISIBILITIES = ["public", "unlisted", "private"] as const;

export type Visibility = (typeof VISIBILITIES)[number];

export function isVisibility(value: unknown): value is Visibility {
  return (
    typeof value === "string" &&
    (VISIBILITIES as readonly string[]).includes(value)
  );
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
  commentCount: number;
};

export type ConnectedApp = {
  clientId: string;
  name: string;
  uri: string;
  logoUri: string;
  scopes: string[];
  grantedAt: string;
};
