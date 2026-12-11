import Link from "next/link";
import { FileText, MessageSquare, Plug } from "lucide-react";

import { CopyLink } from "@/components/dashboard/copy-link";
import { DeletePageButton } from "@/components/dashboard/delete-page-button";
import { formatAbsolute, formatRelative } from "@/components/dashboard/format";
import type { DashboardPage } from "@/components/dashboard/types";
import { VisibilitySelect } from "@/components/dashboard/visibility-select";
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

export function PageList({
  pages,
  now,
}: {
  pages: DashboardPage[];
  now: number;
}) {
  if (pages.length === 0) return <EmptyPages />;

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
  const comments =
    page.commentCount === 1
      ? "1 open comment"
      : `${page.commentCount} open comments`;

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
          <span className="inline-flex items-center gap-1" title={comments}>
            <MessageSquare className="size-3.5" aria-hidden />
            <span className="sr-only">{comments}</span>
            <span aria-hidden>{page.commentCount}</span>
          </span>
        </CardDescription>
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
        <DeletePageButton slug={page.slug} title={title} />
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
