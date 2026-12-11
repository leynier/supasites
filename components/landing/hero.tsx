import Link from "next/link";
import {
  CheckCircle2,
  Compass,
  ExternalLink,
  Eye,
  FileCode2,
  Github,
  Globe,
  MessageSquare,
  Plug,
  Sparkles,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";

import { CopyButton } from "./copy-button";

const SUPPORTED_AGENTS = [
  "Claude Code",
  "Codex",
  "Cursor",
  "ChatGPT",
  "Claude.ai",
] as const;

export function Hero({
  mcpUrl,
  githubUrl,
}: {
  mcpUrl: string;
  githubUrl: string;
}) {
  return (
    <section
      aria-labelledby="hero-heading"
      className="border-b bg-background"
    >
      <div className="mx-auto grid w-full max-w-6xl items-center gap-12 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-12 lg:gap-10 lg:py-20">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-7">
          <div className="flex flex-col gap-4">
            <h1
              id="hero-heading"
              className="max-w-2xl text-4xl font-semibold tracking-tight text-foreground sm:text-5xl lg:text-[3.35rem] lg:leading-[1.06]"
            >
              Publish pages from your coding agent and close the review loop
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              Any coding agent publishes HTML or Markdown through one remote MCP
              server and returns a shareable link. Reviewers comment directly on
              passages; your agent reads the feedback, ships a new version at
              the same URL, replies and resolves.
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <Button asChild size="lg">
              <Link href="/connect">
                <Plug aria-hidden="true" />
                Connect your agent
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/explore">
                <Compass aria-hidden="true" />
                Explore pages
              </Link>
            </Button>
            <Button asChild size="lg" variant="ghost">
              <a href={githubUrl} target="_blank" rel="noreferrer">
                <Github aria-hidden="true" />
                Open source on GitHub
              </a>
            </Button>
          </div>

          <div className="flex max-w-xl flex-col gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              Remote MCP endpoint (OAuth 2.1 via GitHub)
            </span>
            <div className="flex min-w-0 items-center justify-between gap-2 rounded-lg border bg-muted/60 py-1.5 pl-3 pr-1.5">
              <code className="min-w-0 truncate font-mono text-xs text-foreground sm:text-sm">
                {mcpUrl}
              </code>
              <CopyButton
                value={mcpUrl}
                label="Copy MCP server URL"
                className="shrink-0"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2.5 pt-1">
            <span className="text-xs font-medium text-muted-foreground">
              Works with
            </span>
            <ul
              aria-label="Supported agents and clients"
              className="flex flex-wrap gap-2"
            >
              {SUPPORTED_AGENTS.map((agent) => (
                <li key={agent}>
                  <Badge
                    variant="outline"
                    className="rounded-md bg-card px-2.5 py-1 text-xs font-medium text-foreground"
                  >
                    {agent}
                  </Badge>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="min-w-0 lg:col-span-5">
          <McpAppPreviewCard />
        </div>
      </div>
    </section>
  );
}

function McpAppPreviewCard() {
  return (
    <div
      aria-label="Preview of an interactive SupaSites MCP Apps card inside ChatGPT and Claude"
      className="flex flex-col gap-3 rounded-2xl border bg-muted/40 p-4 sm:p-5"
    >
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <div className="flex min-w-0 items-center gap-2">
          <Sparkles className="size-3.5 shrink-0 text-foreground" aria-hidden="true" />
          <span className="truncate font-mono text-foreground">
            publish_page
          </span>
        </div>
        <Badge
          variant="outline"
          className="shrink-0 border-primary/40 bg-primary/10 font-medium text-foreground"
        >
          MCP Apps card
        </Badge>
      </div>

      <Card className="overflow-hidden border shadow-sm">
        <CardHeader className="gap-3 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-semibold text-foreground">
                  Q4 Migration Architecture
                </span>
                <Badge variant="secondary" className="shrink-0 font-mono text-[11px]">
                  v2
                </Badge>
              </div>
              <span className="truncate font-mono text-xs text-muted-foreground">
                supasites.vercel.app/p/a8k2m9x4
              </span>
            </div>
            <Badge
              variant="outline"
              className="shrink-0 gap-1 text-[11px] font-normal text-muted-foreground"
            >
              <Globe className="size-3" aria-hidden="true" />
              Unlisted
            </Badge>
          </div>

          <div className="rounded-lg border bg-background p-3">
            <div className="flex items-center justify-between gap-2 pb-2 text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1.5 font-medium text-foreground">
                <FileCode2 className="size-3.5" aria-hidden="true" />
                Live sandboxed preview
              </span>
              <span className="flex items-center gap-1">
                <span
                  aria-hidden="true"
                  className="size-1.5 rounded-full bg-primary"
                />
                Live reload
              </span>
            </div>
            <Separator />
            <div className="flex flex-col gap-2 pt-2.5 text-xs">
              <p className="font-semibold text-foreground">
                Zero-downtime Cutover Plan
              </p>
              <p className="leading-relaxed text-muted-foreground">
                Dual-write to Postgres replicas for 48 hours, verify parity, then
                promote with{" "}
                <mark className="rounded-sm bg-primary/20 px-1 py-0.5 text-foreground">
                  sub-50ms p99 failover
                </mark>{" "}
                across regions.
              </p>
              <div className="flex items-center gap-2 pt-0.5 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1 rounded border bg-muted/70 px-1.5 py-0.5 font-medium text-foreground">
                  <CheckCircle2 className="size-3" aria-hidden="true" />
                  Updated from review
                </span>
                <span>Markdown</span>
              </div>
            </div>
          </div>
        </CardHeader>

        <CardContent className="px-4 pb-3 pt-0">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <MessageSquare className="size-3.5" aria-hidden="true" />
                0 open
              </span>
              <span className="inline-flex items-center gap-1">
                <Eye className="size-3.5" aria-hidden="true" />
                14 views
              </span>
            </div>
            <span className="inline-flex items-center gap-1 font-medium text-foreground">
              Open page
              <ExternalLink className="size-3" aria-hidden="true" />
            </span>
          </div>
        </CardContent>

        <Separator />

        <CardFooter className="bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground">
          Renders natively as an interactive card in ChatGPT and Claude.
        </CardFooter>
      </Card>
    </div>
  );
}
