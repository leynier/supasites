import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";

import { CommentsPanel } from "@/components/comments/comments-panel";
import { CommentsProvider } from "@/components/comments/comments-provider";
import { CommentsToggle } from "@/components/comments/comments-toggle";
import {
  COMMENT_COLUMNS,
  type CurrentUser,
  type PageComment,
} from "@/components/comments/types";
import { ViewerFrame } from "@/components/comments/viewer-frame";
import { ExpiryBadge } from "@/components/dashboard/expiry-badge";
import { ShareDialog } from "@/components/share/share-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { PresenceAvatars } from "@/components/viewer/presence-avatars";
import { RelatedPages } from "@/components/viewer/related-pages";
import { VersionSelect } from "@/components/viewer/version-select";
import { createClient } from "@/lib/supabase/server";

import { ViewerSkeleton } from "./viewer-skeleton";

type ViewerParams = Promise<{ slug: string }>;
type ViewerSearchParams = Promise<Record<string, string | string[] | undefined>>;

type Visibility = "public" | "unlisted" | "private";

type ViewerPage = {
  id: string;
  owner_id: string;
  slug: string;
  title: string;
  version: number;
  visibility: string;
  expires_at: string | null;
  comments: PageComment[] | null;
};

export default function PageViewerRoute({
  params,
  searchParams,
}: {
  params: ViewerParams;
  searchParams: ViewerSearchParams;
}) {
  return (
    <Suspense fallback={<ViewerSkeleton />}>
      <Viewer params={params} searchParams={searchParams} />
    </Suspense>
  );
}

function asString(value: unknown) {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function asVisibility(value: string): Visibility {
  return value === "public" || value === "private" ? value : "unlisted";
}

/** `?v=<n>` selects an older version; anything else means the latest. */
function parseSelectedVersion(
  raw: string | string[] | undefined,
  latest: number,
) {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value || !/^[1-9]\d{0,8}$/.test(value)) return null;
  const version = Number(value);
  return version < latest ? version : null;
}

async function Viewer({
  params,
  searchParams,
}: {
  params: ViewerParams;
  searchParams: ViewerSearchParams;
}) {
  const [{ slug }, query, supabase] = await Promise.all([
    params,
    searchParams,
    createClient(),
  ]);

  const [claimsResult, pageResult] = await Promise.all([
    supabase.auth.getClaims(),
    supabase
      .from("pages")
      .select(
        `id, owner_id, slug, title, version, visibility, expires_at, comments(${COMMENT_COLUMNS})`,
      )
      .eq("slug", slug)
      .order("created_at", { referencedTable: "comments", ascending: true })
      .maybeSingle<ViewerPage>(),
  ]);

  if (pageResult.error) {
    console.error(
      "[viewer] could not load page",
      pageResult.error.code,
      pageResult.error.message,
    );
    return <ViewerError />;
  }

  // RLS makes private pages of other users look missing.
  const page = pageResult.data;
  if (!page) notFound();

  const claims = claimsResult.data?.claims;
  const metadata = claims?.user_metadata ?? {};
  const currentUser: CurrentUser | null = claims?.sub
    ? {
        id: claims.sub,
        name:
          asString(metadata.user_name) ??
          asString(claims.email?.split("@")[0]) ??
          "Someone",
        avatar: asString(metadata.avatar_url),
      }
    : null;
  const isOwner = currentUser?.id === page.owner_id;
  const selectedVersion = parseSelectedVersion(query.v, page.version);
  const rawUrl =
    selectedVersion === null
      ? `/raw/${page.slug}`
      : `/raw/${page.slug}?v=${selectedVersion}`;

  return (
    <CommentsProvider
      key={page.id}
      pageId={page.id}
      slug={page.slug}
      pageOwnerId={page.owner_id}
      initialComments={page.comments ?? []}
      currentUser={currentUser}
      latestVersion={page.version}
      selectedVersion={selectedVersion}
    >
      <div className="viewer-viewport flex h-[calc(100svh-3.5rem)] min-w-0 flex-col overflow-hidden">
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b px-2 py-2 sm:h-12 sm:flex-nowrap sm:px-3 sm:py-0">
          <div className="flex min-w-0 basis-full items-center gap-2 sm:flex-1 sm:basis-auto">
            <TooltipProvider delayDuration={300}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <h1 className="min-w-0 truncate text-sm font-semibold" tabIndex={0}>
                    {page.title}
                  </h1>
                </TooltipTrigger>
                <TooltipContent className="max-w-sm break-words">
                  {page.title}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
            {isOwner ? (
              <Badge
                variant="secondary"
                className="hidden shrink-0 sm:inline-flex"
              >
                Yours
              </Badge>
            ) : null}
            <ExpiryBadge expiresAt={page.expires_at} />
          </div>
          <div className="flex min-w-0 max-w-full shrink-0 flex-wrap items-center gap-1">
            <div className="hidden items-center sm:flex">
              <PresenceAvatars slug={page.slug} currentUser={currentUser} />
            </div>
            <VersionSelect
              pageId={page.id}
              slug={page.slug}
              latestVersion={page.version}
              selectedVersion={selectedVersion}
              isOwner={isOwner}
            />
            <ShareDialog
              slug={page.slug}
              title={page.title}
              visibility={asVisibility(page.visibility)}
              expiresAt={page.expires_at}
              isOwner={isOwner}
            />
            <Suspense fallback={null}>
              <RelatedPages slug={page.slug} />
            </Suspense>
            <Button asChild variant="ghost" size="sm" className="px-2 sm:px-3">
              <a
                href={rawUrl}
                target="_blank"
                rel="noopener"
                aria-label="Open raw page in a new tab"
              >
                <ExternalLink />
                <span className="hidden sm:inline">Open raw</span>
              </a>
            </Button>
            <CommentsToggle />
          </div>
        </div>
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <ViewerFrame src={rawUrl} title={page.title} />
          <CommentsPanel />
        </div>
      </div>
    </CommentsProvider>
  );
}

function ViewerError() {
  return (
    <div className="flex h-[calc(100svh-3.5rem)] flex-col items-center justify-center gap-2 px-6 text-center">
      <h1 className="text-lg font-semibold">Could not load this page</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        Something went wrong on our side. Try again in a moment.
      </p>
    </div>
  );
}
