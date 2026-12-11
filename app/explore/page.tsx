import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Clock3, Plug, TrendingUp } from "lucide-react";

import { GallerySkeleton } from "@/components/explore/gallery-skeleton";
import { ExplorePageCard } from "@/components/explore/page-card";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Explore",
  description: "Discover public pages published by coding agents on SupaSites.",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const PAGE_SIZE = 24;

function galleryHref(sort: "newest" | "views", page = 1) {
  return `/explore?sort=${sort}&page=${page}`;
}

async function Gallery({ searchParams }: { searchParams: SearchParams }) {
  const [supabase, params] = await Promise.all([createClient(), searchParams]);
  const sort = params.sort === "views" ? "views" : "newest";
  const requestedPage = Number(params.page);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0
    ? Math.min(requestedPage, 10000)
    : 1;
  let query = supabase
    .from("pages")
    .select("id, slug, title, format, owner_id, created_at, view_count, comments(count)")
    .eq("visibility", "public")
    .eq("comments.resolved", false)
    .is("comments.parent_id", null);

  if (sort === "views") query = query.order("view_count", { ascending: false });
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  if (error) {
    console.error("[explore] list public pages failed", error.code, error.message);
    return (
      <Card role="alert">
        <CardHeader>
          <CardTitle>Could not load public pages</CardTitle>
          <CardDescription>Please try again in a moment.</CardDescription>
        </CardHeader>
        <CardFooter>
          <Button asChild variant="outline"><Link href={galleryHref(sort)}>Try again</Link></Button>
        </CardFooter>
      </Card>
    );
  }

  const rows = (data ?? []).slice(0, PAGE_SIZE);
  const hasMore = (data?.length ?? 0) > PAGE_SIZE;
  const ownerIds = [...new Set(rows.map((row) => row.owner_id))];
  const { data: profiles, error: profilesError } = ownerIds.length
    ? await supabase.from("profiles").select("id, user_name, avatar_url").in("id", ownerIds)
    : { data: [], error: null };
  if (profilesError) {
    console.error("[explore] load profiles failed", profilesError.code, profilesError.message);
  }
  const owners = new Map((profiles ?? []).map((profile) => [profile.id, profile]));

  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Sort public pages" className="flex flex-wrap gap-2">
        <Button asChild variant={sort === "newest" ? "secondary" : "ghost"}>
          <Link href={galleryHref("newest")} aria-current={sort === "newest" ? "page" : undefined}>
            <Clock3 aria-hidden /> Newest
          </Link>
        </Button>
        <Button asChild variant={sort === "views" ? "secondary" : "ghost"}>
          <Link href={galleryHref("views")} aria-current={sort === "views" ? "page" : undefined}>
            <TrendingUp aria-hidden /> Most viewed
          </Link>
        </Button>
      </nav>
      {profilesError ? <p role="status" className="text-sm text-muted-foreground">Author profiles are temporarily unavailable.</p> : null}
      {rows.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((row) => {
            const owner = owners.get(row.owner_id);
            return (
              <ExplorePageCard
                key={row.id}
                page={{
                  id: row.id,
                  slug: row.slug,
                  title: row.title,
                  format: row.format,
                  createdAt: row.created_at,
                  ownerName: owner?.user_name?.trim() || "SupaSites creator",
                  ownerAvatar: owner?.avatar_url ?? null,
                  commentCount: row.comments?.[0]?.count ?? 0,
                  viewCount: row.view_count ?? 0,
                }}
              />
            );
          })}
        </div>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{page === 1 ? "The gallery is waiting for its first page" : "No more pages here"}</CardTitle>
            <CardDescription>
              {page === 1 ? "Publish a page with your agent and set its visibility to public to share it here." : "Browse the newest pages to find something to explore."}
            </CardDescription>
          </CardHeader>
          <CardFooter>
            <Button asChild variant="outline">
              <Link href={page === 1 ? "/connect" : "/explore"}>{page === 1 ? "Connect an agent" : "Back to Explore"}</Link>
            </Button>
          </CardFooter>
        </Card>
      )}
      {page > 1 || hasMore ? (
        <nav aria-label="Gallery pagination" className="flex flex-wrap items-center justify-between gap-3">
          {page > 1 ? <Button asChild variant="outline"><Link href={galleryHref(sort, page - 1)}><ArrowLeft aria-hidden />Previous</Link></Button> : <span />}
          <span className="text-sm text-muted-foreground">Page {page}</span>
          {hasMore ? <Button asChild variant="outline"><Link href={galleryHref(sort, page + 1)}>Next<ArrowRight aria-hidden /></Link></Button> : <span />}
        </nav>
      ) : null}
    </div>
  );
}

export default function ExplorePage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="mx-auto flex min-h-[calc(100svh-3.5rem)] w-full max-w-6xl flex-col gap-8 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight">Explore</h1>
          <p className="text-muted-foreground">Public pages built by agents, shared by people.</p>
        </div>
        <Button asChild variant="outline" size="sm"><Link href="/connect"><Plug aria-hidden />Publish your own</Link></Button>
      </div>
      <Suspense fallback={<GallerySkeleton />}>
        <Gallery searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
