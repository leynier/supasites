import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Plug } from "lucide-react";

import { ConnectedApps } from "@/components/dashboard/connected-apps";
import { DashboardSkeleton } from "@/components/dashboard/dashboard-skeleton";
import { PageList } from "@/components/dashboard/page-list";
import { SearchBox } from "@/components/dashboard/search-box";
import {
  dashboardHref,
  readDashboardMode,
  readDashboardQuery,
  type ConnectedApp,
} from "@/components/dashboard/types";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

import { searchDashboardPages } from "./actions";
import { getDashboardSession, listDashboardPages } from "./page-data";

export const metadata: Metadata = {
  title: "Your pages",
  description:
    "Manage the pages your agents published and the apps you connected.",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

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

async function Dashboard({ searchParams }: { searchParams: SearchParams }) {
  const [{ supabase, userId }, params] = await Promise.all([
    getDashboardSession(),
    searchParams,
  ]);
  const query = readDashboardQuery(params.q);
  const mode = readDashboardMode(params.mode);

  if (!userId) {
    const next = dashboardHref(query, mode);
    redirect(`/auth/login?next=${encodeURIComponent(next)}`);
  }

  const [pagesResult, grantsResult] = await Promise.all([
    query
      ? searchDashboardPages(query, mode)
      : listDashboardPages(supabase, userId),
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
        {showSearch ? <SearchBox query={query} mode={mode} /> : null}
        {pagesResult.ok ? (
          <PageList pages={pagesResult.pages} now={now} query={query} mode={mode} />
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
