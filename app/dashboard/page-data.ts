import { cache } from "react";

import {
  isVisibility,
  type DashboardPage,
} from "@/components/dashboard/types";
import { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type PagesResult =
  | { ok: true; pages: DashboardPage[] }
  | { ok: false; reason: "list" | "search" };

const PAGE_COLUMNS =
  "id, slug, title, format, visibility, version, view_count, updated_at, expires_at, comments(count), page_versions(count)";

type PageRow = {
  id: string;
  slug: string;
  title: string;
  format: string;
  visibility: string;
  version: number;
  view_count: number | null;
  updated_at: string;
  expires_at: string | null;
  comments: { count: number }[] | null;
  page_versions: { count: number }[] | null;
};

// A render can reuse the authenticated client for both the page and its search.
export const getDashboardSession = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  return { supabase, userId: error ? null : (data?.claims.sub ?? null) };
});

export function ownPages(supabase: Supabase, userId: string) {
  return supabase
    .from("pages")
    .select(PAGE_COLUMNS)
    .eq("owner_id", userId)
    .eq("comments.resolved", false)
    .is("comments.parent_id", null);
}

export function toDashboardPage(row: PageRow, snippet?: string): DashboardPage {
  const versions = row.page_versions?.[0]?.count ?? 0;
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    format: row.format === "markdown" ? "markdown" : "html",
    visibility: isVisibility(row.visibility) ? row.visibility : "unlisted",
    version: row.version,
    updatedAt: row.updated_at,
    commentCount: row.comments?.[0]?.count ?? 0,
    viewCount: row.view_count ?? 0,
    // Pages published before version history existed have no rows yet.
    versionCount: versions > 0 ? versions : row.version,
    expiresAt: row.expires_at,
    snippet: snippet?.trim() || undefined,
  };
}

export async function listDashboardPages(
  supabase: Supabase,
  userId: string,
): Promise<PagesResult> {
  const { data, error } = await ownPages(supabase, userId).order("updated_at", {
    ascending: false,
  });
  if (error) {
    console.error("[dashboard] list pages failed", error.code, error.message);
    return { ok: false, reason: "list" };
  }
  return { ok: true, pages: data.map((row) => toDashboardPage(row)) };
}
