import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Plug } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";

import { ConnectedApps } from "@/components/dashboard/connected-apps";
import { DashboardSkeleton } from "@/components/dashboard/dashboard-skeleton";
import { PageList } from "@/components/dashboard/page-list";
import { SearchBox } from "@/components/dashboard/search-box";
import {
  isVisibility,
  MAX_QUERY_LENGTH,
  type ConnectedApp,
  type DashboardPage,
} from "@/components/dashboard/types";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Your pages",
  description:
    "Manage the pages your agents published and the apps you connected.",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const PAGE_COLUMNS =
  "id, slug, title, format, visibility, version, view_count, updated_at, comments(count), page_versions(count)";

/** `search_pages` returns at most 50 rows (owner's and public), best first. */
const SEARCH_LIMIT = 50;

type PageRow = {
  id: string;
  slug: string;
  title: string;
  format: string;
  visibility: string;
  version: number;
  view_count: number | null;
  updated_at: string;
  comments: { count: number }[] | null;
  page_versions: { count: number }[] | null;
};

type SearchHit = { id: string; snippet: string | null };

type PagesResult =
  | { ok: true; pages: DashboardPage[] }
  | { ok: false; reason: "list" | "search" };

type GrantRow = {
  client: {
    id: string;
    name?: string | null;
    uri?: string | null;
    logo_uri?: string | null;
  };
  scopes?: string[] | null;
  granted_at?: string | null;
};

function readQuery(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  return (raw ?? "").trim().slice(0, MAX_QUERY_LENGTH);
}

function toDashboardPage(row: PageRow, snippet?: string | null): DashboardPage {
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
    snippet: snippet?.trim() || undefined,
  };
}

function toConnectedApp(grant: GrantRow): ConnectedApp {
  return {
    clientId: grant.client.id,
    name: grant.client.name?.trim() || "Unnamed app",
    uri: grant.client.uri ?? "",
    logoUri: grant.client.logo_uri ?? "",
    scopes: grant.scopes ?? [],
    grantedAt: grant.granted_at ?? "",
  };
}

function ownPages(db: SupabaseClient, userId: string) {
  return (
    db
      .from("pages")
      .select(PAGE_COLUMNS)
      .eq("owner_id", userId)
      // Count only open top-level comments; the filters apply to the embed.
      .eq("comments.resolved", false)
      .is("comments.parent_id", null)
  );
}

async function listPages(
  db: SupabaseClient,
  userId: string,
): Promise<PagesResult> {
  const { data, error } = await ownPages(db, userId).order("updated_at", {
    ascending: false,
  });
  if (error) {
    console.error("[dashboard] list pages failed", error.code, error.message);
    return { ok: false, reason: "list" };
  }
  return {
    ok: true,
    pages: ((data ?? []) as unknown as PageRow[]).map((row) =>
      toDashboardPage(row),
    ),
  };
}

async function searchPages(
  db: SupabaseClient,
  userId: string,
  q: string,
): Promise<PagesResult> {
  const { data: hits, error } = await db
    .rpc("search_pages", { q, match_limit: SEARCH_LIMIT })
    .eq("owner_id", userId)
    .select("id, snippet, rank, updated_at")
    .order("rank", { ascending: false })
    .order("updated_at", { ascending: false });
  if (error) {
    console.error("[dashboard] search_pages failed", error.code, error.message);
    return { ok: false, reason: "search" };
  }

  const matches = (hits ?? []) as SearchHit[];
  if (matches.length === 0) return { ok: true, pages: [] };

  // The RPC returns plain rows, so the counts come from a second query.
  const { data: rows, error: rowsError } = await ownPages(db, userId).in(
    "id",
    matches.map((hit) => hit.id),
  );
  if (rowsError) {
    console.error(
      "[dashboard] search rows failed",
      rowsError.code,
      rowsError.message,
    );
    return { ok: false, reason: "search" };
  }

  const byId = new Map(
    ((rows ?? []) as unknown as PageRow[]).map((row) => [row.id, row]),
  );
  // Keep the rank order; a page deleted in between simply drops out.
  return {
    ok: true,
    pages: matches.flatMap((hit) => {
      const row = byId.get(hit.id);
      return row ? [toDashboardPage(row, hit.snippet)] : [];
    }),
  };
}

async function Dashboard({ searchParams }: { searchParams: SearchParams }) {
  const [supabase, params] = await Promise.all([createClient(), searchParams]);
  const query = readQuery(params.q);

  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (!userId) {
    const next = query
      ? `/dashboard?q=${encodeURIComponent(query)}`
      : "/dashboard";
    redirect(`/auth/login?next=${encodeURIComponent(next)}`);
  }

  // Wave-2 columns, embeds and `search_pages` may be missing from the
  // generated types while the schema rolls out.
  const db = supabase as unknown as SupabaseClient;
  const [pagesResult, grantsResult] = await Promise.all([
    query ? searchPages(db, userId, query) : listPages(db, userId),
    supabase.auth.oauth
      .listGrants()
      .catch((error: unknown) => ({ data: null, error })),
  ]);
  const now = Date.now();

  if (grantsResult.error) {
    console.error("[dashboard] listGrants failed", grantsResult.error);
  }
  const apps = ((grantsResult.data ?? []) as GrantRow[])
    .filter((grant) => Boolean(grant?.client?.id))
    .map(toConnectedApp)
    .sort((a, b) => b.grantedAt.localeCompare(a.grantedAt));

  // A new user sees the onboarding card, not an empty search box.
  const showSearch =
    query !== "" || !pagesResult.ok || pagesResult.pages.length > 0;

  return (
    <div className="flex flex-col gap-10">
      <section aria-label="Pages" className="flex flex-col gap-4">
        {showSearch ? <SearchBox query={query} /> : null}
        {pagesResult.ok ? (
          <PageList pages={pagesResult.pages} now={now} query={query} />
        ) : pagesResult.reason === "search" ? (
          <Card role="alert">
            <CardHeader>
              <CardTitle>Search is not available right now</CardTitle>
              <CardDescription>
                Try again in a moment, or clear the search to see all your
                pages.
              </CardDescription>
            </CardHeader>
          </Card>
        ) : (
          <Card role="alert">
            <CardHeader>
              <CardTitle>Could not load your pages</CardTitle>
              <CardDescription>
                Something went wrong on our side. Refresh the page to try
                again.
              </CardDescription>
            </CardHeader>
          </Card>
        )}
      </section>
      <ConnectedApps apps={apps} now={now} />
    </div>
  );
}

export default function DashboardPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Your pages</h1>
          <p className="text-sm text-muted-foreground">
            Everything your agents published, newest first.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/connect">
            <Plug aria-hidden />
            Connect an agent
          </Link>
        </Button>
      </div>
      <Suspense fallback={<DashboardSkeleton />}>
        <Dashboard searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
