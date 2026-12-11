import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { KeyRound } from "lucide-react";

import { CodeBlock, InlineCode } from "@/components/landing/code-block";
import { ConnectTabs } from "@/components/landing/connect-tabs";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

import { getOrigin } from "./origin";

export const metadata: Metadata = {
  title: "Connect your agent",
  description:
    "Add the SupaSites MCP server to Claude Code, Codex, Cursor, ChatGPT or Claude.",
};

export default function ConnectPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold tracking-tight">
          Connect your agent
        </h1>
        <p className="text-muted-foreground">
          Add SupaSites as a remote MCP server. Your agent can then publish
          pages, share links and answer the comments readers leave.
        </p>
      </header>

      <Suspense fallback={<ConnectFallback />}>
        <ConnectSetup />
      </Suspense>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="size-4" aria-hidden />
            Signing in
          </CardTitle>
          <CardDescription className="leading-relaxed">
            The first call opens a browser to sign in with GitHub (OAuth via
            Supabase Auth). Approve the connection, then ask your agent to{" "}
            <InlineCode>publish this as a page on SupaSites</InlineCode>. You
            can see and revoke connected apps from your{" "}
            <Link
              href="/dashboard"
              className="font-medium text-foreground underline underline-offset-4"
            >
              dashboard
            </Link>
            .
          </CardDescription>
        </CardHeader>
      </Card>
    </main>
  );
}

async function ConnectSetup() {
  const mcpUrl = `${await getOrigin()}/mcp`;

  return (
    <>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">MCP server URL</h2>
        <CodeBlock code={mcpUrl} copyLabel="Copy MCP URL" wrap />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Set up your agent</h2>
        <ConnectTabs mcpUrl={mcpUrl} />
      </section>
    </>
  );
}

function ConnectFallback() {
  return (
    <>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">MCP server URL</h2>
        <Skeleton className="h-11 w-full" />
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Set up your agent</h2>
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-48 w-full" />
      </section>
    </>
  );
}
