import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Plug } from "lucide-react";

import { ConnectedApps } from "@/components/dashboard/connected-apps";
import { DashboardSkeleton } from "@/components/dashboard/dashboard-skeleton";
import { PageList } from "@/components/dashboard/page-list";
import {
  isVisibility,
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
  title: "Your pages · SupaSites",
  description:
    "Manage the pages your agents published and the apps you connected.",
};

type PageRow = {
  id: string;
  slug: string;
  title: string;
  format: string;
  visibility: string;
  version: number;
  updated_at: string;
  comments: { count: number }[] | null;
};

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

function toDashboardPage(row: PageRow): DashboardPage {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    format: row.format === "markdown" ? "markdown" : "html",
    visibility: isVisibility(row.visibility) ? row.visibility : "unlisted",
    version: row.version,
    updatedAt: row.updated_at,
    commentCount: row.comments?.[0]?.count ?? 0,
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

async function Dashboard() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (!userId) redirect("/auth/login?next=/dashboard");

  const [pagesResult, grantsResult] = await Promise.all([
    supabase
      .from("pages")
      .select(
        "id, slug, title, format, visibility, version, updated_at, comments(count)",
      )
      .eq("owner_id", userId)
      // Only open comments count; the filter applies to the embedded rows.
      .eq("comments.resolved", false)
      .order("updated_at", { ascending: false }),
    supabase.auth.oauth
      .listGrants()
      .catch((error: unknown) => ({ data: null, error })),
  ]);
  const now = Date.now();

  if (pagesResult.error) {
    console.error(
      "[dashboard] list pages failed",
      pagesResult.error.code,
      pagesResult.error.message,
    );
  }
  const pages = ((pagesResult.data ?? []) as unknown as PageRow[]).map(
    toDashboardPage,
  );

  if (grantsResult.error) {
    console.error("[dashboard] listGrants failed", grantsResult.error);
  }
  const apps = ((grantsResult.data ?? []) as GrantRow[])
    .filter((grant) => Boolean(grant?.client?.id))
    .map(toConnectedApp)
    .sort((a, b) => b.grantedAt.localeCompare(a.grantedAt));

  return (
    <div className="flex flex-col gap-10">
      {pagesResult.error ? (
        <Card>
          <CardHeader>
            <CardTitle>Could not load your pages</CardTitle>
            <CardDescription>
              Something went wrong on our side. Refresh the page to try again.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <PageList pages={pages} now={now} />
      )}
      <ConnectedApps apps={apps} now={now} />
    </div>
  );
}

export default function DashboardPage() {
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
        <Dashboard />
      </Suspense>
    </div>
  );
}
