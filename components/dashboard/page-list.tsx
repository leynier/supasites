import type { ReactNode } from "react";
import Link from "next/link";
import {
  Eye,
  FileText,
  History,
  MessageSquare,
  Plug,
  SearchX,
  type LucideIcon,
} from "lucide-react";

import { CopyLink } from "@/components/dashboard/copy-link";
import { DeletePageButton } from "@/components/dashboard/delete-page-button";
import { ExpiryBadge } from "@/components/dashboard/expiry-badge";
import {
  formatAbsolute,
  formatCount,
  formatRelative,
  plural,
} from "@/components/dashboard/format";
import {
  dashboardHref,
  DEFAULT_SEARCH_MODE,
  type DashboardPage,
} from "@/components/dashboard/types";
import { VisibilitySelect } from "@/components/dashboard/visibility-select";
import { ShareDialog } from "@/components/share/share-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { SearchMode } from "@/lib/pages";

const MATCH_RE = /«([^»]*)»/g;

export function PageList({
  pages,
  now,
  query = "",
  mode = DEFAULT_SEARCH_MODE,
}: {
  pages: DashboardPage[];
  now: number;
  /** The search, when the list holds search results (ranked). */
  query?: string;
  mode?: SearchMode;
}) {
  if (query) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {pages.length === 1 ? "1 result" : `${pages.length} results`} for{" "}
          <span className="break-words font-medium text-foreground">
            &ldquo;{query}&rdquo;
          </span>
        </p>
        {pages.length === 0 ? (
          <NoResults query={query} mode={mode} />
        ) : (
          <Cards pages={pages} now={now} />
        )}
      </div>
    );
  }

  if (pages.length === 0) return <EmptyPages />;
  return <Cards pages={pages} now={now} />;
}

function Cards({ pages, now }: { pages: DashboardPage[]; now: number }) {
  return (
    <ul className="flex flex-col gap-3">
      {pages.map((page) => (
        <li key={page.id}>
          <PageCard page={page} now={now} />
        </li>
      ))}
    </ul>
  );
}

function PageCard({ page, now }: { page: DashboardPage; now: number }) {
  const title = page.title || "Untitled page";

  return (
    <Card>
      <CardHeader className="gap-2 space-y-0 p-4 sm:p-5">
        <CardTitle className="break-words text-base leading-snug">
          <Link href={`/p/${page.slug}`} className="hover:underline">
            {title}
          </Link>
        </CardTitle>
        <CardDescription className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Badge variant="secondary">
            {page.format === "markdown" ? "Markdown" : "HTML"}
          </Badge>
          <span>v{page.version}</span>
          <span>
            Updated{" "}
            <time
              dateTime={page.updatedAt}
              title={formatAbsolute(page.updatedAt)}
            >
              {formatRelative(page.updatedAt, now)}
            </time>
          </span>
          <Stat icon={Eye} count={page.viewCount} noun="view" />
          <Stat icon={History} count={page.versionCount} noun="version" />
          <Stat
            icon={MessageSquare}
            count={page.commentCount}
            noun="open comment"
          />
          <ExpiryBadge expiresAt={page.expiresAt} now={now} />
        </CardDescription>
        {page.snippet ? <Snippet text={page.snippet} /> : null}
      </CardHeader>
      <CardContent className="p-4 pt-0 sm:px-5">
        <CopyLink slug={page.slug} />
      </CardContent>
      <CardFooter className="flex-wrap justify-between gap-2 p-4 pt-0 sm:px-5 sm:pb-5">
        <VisibilitySelect
          key={page.visibility}
          slug={page.slug}
          visibility={page.visibility}
        />
        <div className="flex items-center gap-1">
          <ShareDialog
            slug={page.slug}
            title={title}
            visibility={page.visibility}
            expiresAt={page.expiresAt}
            isOwner
          />
          <DeletePageButton slug={page.slug} title={title} />
        </div>
      </CardFooter>
    </Card>
  );
}

function Stat({
  icon: Icon,
  count,
  noun,
}: {
  icon: LucideIcon;
  count: number;
  noun: string;
}) {
  const label = plural(count, noun);
  return (
    <span className="inline-flex items-center gap-1" title={label}>
      <Icon className="size-3.5" aria-hidden />
      <span className="sr-only">{label}</span>
      <span aria-hidden>{formatCount(count)}</span>
    </span>
  );
}

/** The matched passage from `search_pages`, with matches between « and ». */
function Snippet({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(MATCH_RE)) {
    const start = match.index ?? 0;
    if (start > last) parts.push(text.slice(last, start));
    parts.push(
      <mark
        key={start}
        className="rounded-sm bg-primary/15 px-0.5 text-foreground"
      >
        {match[1]}
      </mark>,
    );
    last = start + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));

  return (
    <p className="line-clamp-2 break-words text-sm text-muted-foreground">
      &hellip;{parts}&hellip;
    </p>
  );
}

function NoResults({ query, mode }: { query: string; mode: SearchMode }) {
  return (
    <Card>
      <CardHeader>
        <div className="flex size-10 items-center justify-center rounded-full bg-muted">
          <SearchX className="size-5 text-muted-foreground" aria-hidden />
        </div>
        <CardTitle className="break-words pt-2">
          No pages match &ldquo;{query}&rdquo;
        </CardTitle>
        <CardDescription className="max-w-prose">
          {mode === "text"
            ? "Try fewer or different words."
            : "Try describing the topic in a different way."}
        </CardDescription>
      </CardHeader>
      <CardFooter>
        <Button asChild variant="outline">
          <Link href={dashboardHref("", mode)}>Clear search</Link>
        </Button>
      </CardFooter>
    </Card>
  );
}

function EmptyPages() {
  return (
    <Card>
      <CardHeader>
        <div className="flex size-10 items-center justify-center rounded-full bg-muted">
          <FileText className="size-5 text-muted-foreground" aria-hidden />
        </div>
        <CardTitle className="pt-2">No pages yet</CardTitle>
        <CardDescription className="max-w-prose">
          Pages come from your coding agent. Connect Claude Code, Codex, Cursor,
          ChatGPT or Claude.ai to SupaSites, then ask it to publish an HTML or
          Markdown page. It shows up here with a shareable link, and comments
          people leave on it flow back to the agent.
        </CardDescription>
      </CardHeader>
      <CardFooter>
        <Button asChild>
          <Link href="/connect">
            <Plug aria-hidden />
            Connect an agent
          </Link>
        </Button>
      </CardFooter>
    </Card>
  );
}
