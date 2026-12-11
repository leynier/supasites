import Link from "next/link";
import { Compass, FileText, Github, LayoutDashboard, Plug } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";

import { CopyButton } from "./copy-button";

export function FinalCta({
  mcpUrl,
  githubUrl,
}: {
  mcpUrl: string;
  githubUrl: string;
}) {
  return (
    <section
      aria-labelledby="final-cta-heading"
      className="mt-auto bg-background"
    >
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 py-16 sm:px-6 sm:py-20">
        <div className="flex flex-col justify-between gap-8 rounded-2xl border bg-card p-6 sm:p-10 lg:flex-row lg:items-end">
          <div className="flex max-w-xl flex-col gap-3">
            <h2
              id="final-cta-heading"
              className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl"
            >
              Give your agent a place to publish
            </h2>
            <p className="text-base leading-relaxed text-muted-foreground">
              Add the MCP server URL once, sign in with GitHub, and ask your
              agent to publish its next spec, report or prototype on SupaSites.
            </p>
            <div className="flex max-w-md items-center justify-between gap-2 rounded-lg border bg-muted/60 py-1 pl-3 pr-1">
              <code className="min-w-0 truncate font-mono text-xs text-foreground">
                {mcpUrl}
              </code>
              <CopyButton
                value={mcpUrl}
                label="Copy MCP server URL"
                className="shrink-0"
              />
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Button asChild size="lg">
              <Link href="/connect">
                <Plug aria-hidden="true" />
                Connect your agent
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/dashboard">
                <LayoutDashboard aria-hidden="true" />
                Open dashboard
              </Link>
            </Button>
          </div>
        </div>

        <Separator />

        <footer className="flex flex-col justify-between gap-4 text-xs text-muted-foreground sm:flex-row sm:items-center">
          <p>
            SupaSites is open source and built on{" "}
            <a
              href="https://supabase.com"
              target="_blank"
              rel="noreferrer"
              className="rounded-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              Supabase
            </a>{" "}
            for Supabase Builder Day.
          </p>

          <nav
            aria-label="Footer"
            className="flex flex-wrap items-center gap-4"
          >
            <Link
              href="/connect"
              className="inline-flex items-center gap-1.5 rounded-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <Plug className="size-3.5" aria-hidden="true" />
              Connect
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <LayoutDashboard className="size-3.5" aria-hidden="true" />
              Dashboard
            </Link>
            <Link
              href="/explore"
              className="inline-flex items-center gap-1.5 rounded-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <Compass className="size-3.5" aria-hidden="true" />
              Explore
            </Link>
            <Link
              href="/skill.md"
              className="inline-flex items-center gap-1.5 rounded-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <FileText className="size-3.5" aria-hidden="true" />
              skill.md
            </Link>
            <a
              href={githubUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <Github className="size-3.5" aria-hidden="true" />
              GitHub
            </a>
          </nav>
        </footer>
      </div>
    </section>
  );
}
