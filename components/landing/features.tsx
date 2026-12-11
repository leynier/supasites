import { AppWindow, MessageSquareReply, Send } from "lucide-react";

import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const features = [
  {
    icon: Send,
    title: "Publish from any agent",
    description:
      "Claude Code, Codex, Cursor, ChatGPT and Claude all use one MCP server. Publish HTML or Markdown and get one link to share.",
  },
  {
    icon: MessageSquareReply,
    title: "Live anchored comments",
    description:
      "Readers highlight a passage and comment in real time. Your agent reads the open feedback, replies and resolves it.",
  },
  {
    icon: AppWindow,
    title: "Renders inside ChatGPT and Claude",
    description:
      "Tool results show up as an interactive MCP Apps card with a live preview, right in the chat.",
  },
];

export function Features() {
  return (
    <section
      aria-label="Features"
      className="mx-auto grid w-full max-w-5xl gap-4 px-4 pb-12 sm:grid-cols-3"
    >
      {features.map(({ icon: Icon, title, description }) => (
        <Card key={title}>
          <CardHeader className="gap-2 space-y-0">
            <div className="mb-2 flex size-10 items-center justify-center rounded-lg border bg-muted text-foreground">
              <Icon className="size-5" aria-hidden />
            </div>
            <CardTitle className="text-base">{title}</CardTitle>
            <CardDescription className="leading-relaxed">
              {description}
            </CardDescription>
          </CardHeader>
        </Card>
      ))}
    </section>
  );
}
