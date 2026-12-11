"use client";

import {
  Bot,
  CheckCircle2,
  History,
  MessageSquareText,
  RefreshCw,
  Terminal,
} from "lucide-react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

type StepId = "publish" | "comment" | "fix" | "resolved";

interface LoopStep {
  id: StepId;
  number: string;
  label: string;
  summary: string;
  version: string;
  openCount: string;
  toolCall: string;
  toolResult: string;
  passageText: string;
  passageHighlighted: boolean;
  showReviewerComment: boolean;
  showAgentReply: boolean;
  isResolved: boolean;
  showLiveReloadBanner: boolean;
}

const LOOP_STEPS: readonly LoopStep[] = [
  {
    id: "publish",
    number: "1",
    label: "Agent publishes",
    summary:
      "Your agent calls publish_page with HTML or Markdown and immediately gets a shareable link.",
    version: "v1",
    openCount: "0 open",
    toolCall: 'publish_page({ title: "API Rollout Spec", format: "markdown" })',
    toolResult: "Published v1 at /p/k7m2p9q1",
    passageText:
      "Rate limits default to 120 requests/min per token during the beta window.",
    passageHighlighted: false,
    showReviewerComment: false,
    showAgentReply: false,
    isResolved: false,
    showLiveReloadBanner: false,
  },
  {
    id: "comment",
    number: "2",
    label: "Reviewers anchor feedback",
    summary:
      "Teammates open the link, highlight an exact passage inside the sandboxed page, and leave a live comment.",
    version: "v1",
    openCount: "1 open",
    toolCall: 'list_open_feedback({ slug: "k7m2p9q1" })',
    toolResult: "1 open anchored comment on v1",
    passageText:
      "Rate limits default to 120 requests/min per token during the beta window.",
    passageHighlighted: true,
    showReviewerComment: true,
    showAgentReply: false,
    isResolved: false,
    showLiveReloadBanner: false,
  },
  {
    id: "fix",
    number: "3",
    label: "Agent fixes & republishes",
    summary:
      "The agent reads the quoted passage, edits the doc, ships v2 at the same URL, and replies in the thread.",
    version: "v2",
    openCount: "1 open",
    toolCall:
      'publish_page({ slug: "k7m2p9q1", ... }) -> reply_to_comment(id, body)',
    toolResult: "Republished v2 and broadcast live reload to open viewers",
    passageText:
      "Rate limits default to 600 requests/min per token, with burst headers documented below.",
    passageHighlighted: true,
    showReviewerComment: true,
    showAgentReply: true,
    isResolved: false,
    showLiveReloadBanner: true,
  },
  {
    id: "resolved",
    number: "4",
    label: "Resolved at the same URL",
    summary:
      "The agent resolves the thread, every open browser tab reloads to v2 automatically, and v1 stays one click away.",
    version: "v2",
    openCount: "0 open",
    toolCall: 'resolve_comment({ comment_id: "cmt_94a2" })',
    toolResult: "Thread resolved with v2 live at /p/k7m2p9q1",
    passageText:
      "Rate limits default to 600 requests/min per token, with burst headers documented below.",
    passageHighlighted: true,
    showReviewerComment: true,
    showAgentReply: true,
    isResolved: true,
    showLiveReloadBanner: true,
  },
];

export function ReviewLoop() {
  return (
    <section
      aria-labelledby="loop-heading"
      className="border-b bg-muted/25 py-16 sm:py-20"
    >
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 sm:px-6">
        <div className="flex max-w-2xl flex-col gap-3">
          <h2
            id="loop-heading"
            className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl"
          >
            A closed review loop between humans and agents
          </h2>
          <p className="text-base leading-relaxed text-muted-foreground">
            Stop pasting screenshots back into chat. Reviewers annotate the live
            page directly, and your agent picks up the exact quote, edits the
            document, and ships the next version without changing the link.
          </p>
        </div>

        <Tabs defaultValue="resolved" className="flex w-full flex-col gap-6">
          <TabsList className="grid h-auto w-full grid-cols-2 gap-1.5 bg-muted/80 p-1.5 md:grid-cols-4">
            {LOOP_STEPS.map((step) => (
              <TabsTrigger
                key={step.id}
                value={step.id}
                className="flex h-auto items-center justify-start gap-2.5 whitespace-normal rounded-md px-3 py-2.5 text-left text-xs sm:text-sm"
              >
                <span className="flex size-5 shrink-0 items-center justify-center rounded-full border bg-background font-mono text-[11px] font-semibold text-foreground">
                  {step.number}
                </span>
                <span className="font-medium leading-tight">{step.label}</span>
              </TabsTrigger>
            ))}
          </TabsList>

          {LOOP_STEPS.map((step) => (
            <TabsContent key={step.id} value={step.id} className="mt-0">
              <WorkbenchFrame step={step} />
            </TabsContent>
          ))}
        </Tabs>
      </div>
    </section>
  );
}

function WorkbenchFrame({ step }: { step: LoopStep }) {
  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/40 px-4 py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="truncate text-sm font-semibold text-foreground">
            API Rollout Spec
          </span>
          <Badge variant="secondary" className="gap-1 font-mono text-xs">
            <History className="size-3" aria-hidden="true" />
            {step.version}
          </Badge>
          <span className="hidden font-mono text-xs text-muted-foreground sm:inline">
            /p/k7m2p9q1
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div
            className="flex items-center gap-1.5 text-xs text-muted-foreground"
            aria-label="2 viewers currently reading"
          >
            <span
              aria-hidden="true"
              className="size-2 rounded-full bg-primary"
            />
            <div className="flex items-center">
              <Avatar className="size-5 border border-background">
                <AvatarFallback className="text-[10px]">MR</AvatarFallback>
              </Avatar>
              <Avatar className="-ml-1.5 size-5 border border-background">
                <AvatarFallback className="text-[10px]">LG</AvatarFallback>
              </Avatar>
            </div>
            <span className="hidden sm:inline">2 viewing</span>
          </div>

          <Badge variant="outline" className="gap-1 text-xs font-normal">
            <MessageSquareText className="size-3" aria-hidden="true" />
            {step.openCount}
          </Badge>
        </div>
      </div>

      <div className="grid lg:grid-cols-12">
        <div className="flex min-w-0 flex-col gap-4 border-b p-5 sm:p-6 lg:col-span-7 lg:border-b-0 lg:border-r">
          {step.showLiveReloadBanner ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-xs text-foreground">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <RefreshCw className="size-3.5" aria-hidden="true" />
                Live reloaded to v2 via Supabase Realtime
              </span>
              <span className="font-mono text-muted-foreground">
                page:k7m2p9q1
              </span>
            </div>
          ) : null}

          <article className="flex flex-col gap-3 rounded-lg border bg-background p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-foreground sm:text-lg">
                1. Authentication &amp; Rate Limits
              </h3>
              <span className="font-mono text-[11px] text-muted-foreground">
                sandboxed iframe
              </span>
            </div>

            <p className="text-sm leading-relaxed text-muted-foreground">
              Every workspace token is scoped to an organization and validated at
              the edge before reaching Postgres.
            </p>

            <p className="text-sm leading-relaxed text-foreground">
              <span
                className={cn(
                  "rounded-sm px-1 py-0.5 transition-colors",
                  step.passageHighlighted
                    ? "bg-primary/20 underline decoration-primary decoration-2 underline-offset-4"
                    : "bg-transparent",
                )}
              >
                {step.passageText}
              </span>{" "}
              Exceeding the window returns{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
                429
              </code>{" "}
              with a{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
                Retry-After
              </code>{" "}
              header.
            </p>

            <p className="text-sm leading-relaxed text-muted-foreground">
              Webhook retries use exponential backoff capped at 30 minutes and
              sign payloads with HMAC-SHA256.
            </p>
          </article>

          <p className="text-sm leading-relaxed text-muted-foreground">
            {step.summary}
          </p>
        </div>

        <div className="flex min-w-0 flex-col justify-between gap-4 bg-muted/20 p-5 sm:p-6 lg:col-span-5">
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">
                Anchored comment thread
              </span>
              {step.isResolved ? (
                <Badge
                  variant="outline"
                  className="gap-1 border-primary/50 bg-primary/15 text-foreground"
                >
                  <CheckCircle2 className="size-3" aria-hidden="true" />
                  Resolved
                </Badge>
              ) : step.showReviewerComment ? (
                <Badge variant="secondary">Open on {step.version}</Badge>
              ) : (
                <Badge variant="outline" className="text-muted-foreground">
                  Ready for review
                </Badge>
              )}
            </div>

            {step.showReviewerComment ? (
              <div className="flex flex-col gap-3 rounded-lg border bg-card p-3.5">
                <blockquote className="border-l-2 border-primary pl-2.5 text-xs italic text-muted-foreground">
                  &ldquo;Rate limits default to 120 requests/min per token during
                  the beta window.&rdquo;
                </blockquote>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-2">
                    <Avatar className="size-5">
                      <AvatarFallback className="text-[10px]">MR</AvatarFallback>
                    </Avatar>
                    <span className="text-xs font-medium text-foreground">
                      maya-r
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      on v1
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-foreground">
                    We raised the beta limit to 600 req/min this morning. Can we
                    update this line and mention the burst headers?
                  </p>
                </div>

                {step.showAgentReply ? (
                  <>
                    <Separator />
                    <div className="flex flex-col gap-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-foreground">
                          leynier
                        </span>
                        <Badge
                          variant="outline"
                          className="gap-1 border-primary/60 bg-primary/10 px-1.5 py-0 text-[11px] font-medium text-foreground"
                        >
                          <Bot className="size-3" aria-hidden="true" />
                          Agent
                        </Badge>
                        <span className="font-mono text-[11px] text-muted-foreground">
                          v2
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-foreground">
                        Updated the limit to 600 requests/min and added the burst
                        header reference in v2.
                      </p>
                    </div>
                  </>
                ) : null}
              </div>
            ) : (
              <div className="flex flex-col gap-2 rounded-lg border border-dashed bg-background/70 p-4 text-xs text-muted-foreground">
                <p className="font-medium text-foreground">
                  Share /p/k7m2p9q1 with your team
                </p>
                <p className="leading-relaxed">
                  Anyone with access can select text on the page to anchor a
                  comment to that exact quote and page version.
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1.5 rounded-lg border bg-background p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
              <Terminal className="size-3.5" aria-hidden="true" />
              MCP tool trace
            </div>
            <code className="break-all font-mono text-xs text-foreground">
              {step.toolCall}
            </code>
            <span className="text-[11px] text-muted-foreground">
              {step.toolResult}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
