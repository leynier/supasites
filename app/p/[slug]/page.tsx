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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { createClient } from "@/lib/supabase/server";

import { CopyLinkButton } from "./copy-link-button";
import { ViewerSkeleton } from "./viewer-skeleton";

type ViewerParams = Promise<{ slug: string }>;

// Wave-1 columns this view needs. Local until lib/database.types.ts exists.
type ViewerPage = {
  id: string;
  owner_id: string;
  slug: string;
  title: string;
  comments: PageComment[] | null;
};

export default function PageViewerRoute({ params }: { params: ViewerParams }) {
  return (
    <Suspense fallback={<ViewerSkeleton />}>
      <Viewer params={params} />
    </Suspense>
  );
}

function asString(value: unknown) {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

async function Viewer({ params }: { params: ViewerParams }) {
  const { slug } = await params;
  const supabase = await createClient();

  const [claimsResult, pageResult] = await Promise.all([
    supabase.auth.getClaims(),
    supabase
      .from("pages")
      .select(`id, owner_id, slug, title, comments(${COMMENT_COLUMNS})`)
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
  const rawUrl = `/raw/${page.slug}`;

  return (
    <CommentsProvider
      key={page.id}
      pageId={page.id}
      slug={page.slug}
      pageOwnerId={page.owner_id}
      initialComments={page.comments ?? []}
      currentUser={currentUser}
    >
      <div className="flex h-[calc(100svh-3.5rem)] flex-col overflow-hidden">
        <div className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <TooltipProvider delayDuration={300}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <h1 className="min-w-0 truncate text-sm font-semibold">
                    {page.title}
                  </h1>
                </TooltipTrigger>
                <TooltipContent className="max-w-sm break-words">
                  {page.title}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
            {isOwner ? (
              <Badge variant="secondary" className="shrink-0">
                Yours
              </Badge>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <CopyLinkButton slug={page.slug} />
            <Button asChild variant="ghost" size="sm">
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
          <iframe
            sandbox="allow-scripts allow-forms allow-popups"
            src={rawUrl}
            title={page.title}
            className="h-full w-full flex-1 border-0 bg-white"
          />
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
