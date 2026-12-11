import {
  AppWindow,
  Clock,
  History,
  KeyRound,
  Radio,
  Search,
} from "lucide-react";

const CAPABILITIES = [
  {
    icon: AppWindow,
    title: "Interactive cards in ChatGPT and Claude",
    description:
      "Every publish_page, get_page, list_pages and search_pages result renders as an MCP Apps card with a live preview and inline comment actions right inside the chat.",
    tags: ["MCP Apps", "publish_page"],
  },
  {
    icon: History,
    title: "Version history and one-click rollback",
    description:
      "Republishing to the same slug increments the version without breaking links. Inspect older snapshots or roll back any version into the latest release.",
    tags: ["list_versions", "rollback_page"],
  },
  {
    icon: Search,
    title: "Full-text and semantic search",
    description:
      "Search across titles, plain text and 384-dim pgvector embeddings generated with gte-small in an Edge Function, plus related pages discovery.",
    tags: ["search_pages", "related_pages"],
  },
  {
    icon: Radio,
    title: "Presence and instant live reload",
    description:
      "See who is currently viewing a page. Whenever an agent republishes, replies or resolves feedback, open tabs receive a Realtime Broadcast and reload automatically.",
    tags: ["Presence", "Broadcast"],
  },
  {
    icon: Clock,
    title: "Visibility, views and auto-expiry",
    description:
      "Publish as private, unlisted or public, track view counts, and optionally expire temporary drafts or previews after 1 to 365 days via pg_cron.",
    tags: ["set_visibility", "expires_in_days"],
  },
  {
    icon: KeyRound,
    title: "GitHub OAuth 2.1 with revocable grants",
    description:
      "Agents authenticate through Supabase Auth's OAuth 2.1 server with per-client consent. Review or revoke connected apps anytime from your dashboard.",
    tags: ["OAuth 2.1", "RLS"],
  },
] as const;

export function Features() {
  return (
    <section
      aria-labelledby="capabilities-heading"
      className="border-b bg-background py-16 sm:py-20"
    >
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 sm:px-6">
        <div className="flex max-w-2xl flex-col gap-3">
          <h2
            id="capabilities-heading"
            className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl"
          >
            Everything an agent-published page needs
          </h2>
          <p className="text-base leading-relaxed text-muted-foreground">
            From instant preview cards in chat to versioned snapshots, hybrid
            search, and scoped access control, every capability works across
            both the web viewer and the MCP toolset.
          </p>
        </div>

        <div className="grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2 lg:grid-cols-3">
          {CAPABILITIES.map(({ icon: Icon, title, description, tags }) => (
            <div
              key={title}
              className="flex flex-col justify-between gap-5 bg-card p-6"
            >
              <div className="flex flex-col gap-3">
                <div className="flex size-9 items-center justify-center rounded-lg border bg-muted text-foreground">
                  <Icon className="size-4" aria-hidden="true" />
                </div>
                <h3 className="text-base font-semibold leading-snug text-foreground">
                  {title}
                </h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {description}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {tags.map((tag) => (
                  <code
                    key={tag}
                    className="rounded bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground"
                  >
                    {tag}
                  </code>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
