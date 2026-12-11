import Link from "next/link";
import {
  Clock3,
  Cpu,
  Database,
  FileText,
  FolderLock,
  Github,
  Radio,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import { Button } from "@/components/ui/button";

const SUPABASE_PRODUCTS = [
  {
    icon: ShieldCheck,
    name: "Auth & OAuth 2.1 Server",
    role: "GitHub sign-in for reviewers, plus full remote MCP OAuth 2.1 authorization, consent, and revocable client grants.",
  },
  {
    icon: Database,
    name: "Postgres & Row Level Security",
    role: "Stores pages, version history, anchored comments, profiles, view counts, and enforces public, unlisted, and private visibility per query.",
  },
  {
    icon: FolderLock,
    name: "Storage",
    role: "Private pages bucket holding every versioned HTML and Markdown snapshot with policies mirroring page read rules.",
  },
  {
    icon: Radio,
    name: "Realtime",
    role: "Postgres Changes streams live comments, Presence shows active readers, and Broadcast triggers instant iframe reloads on republish.",
  },
  {
    icon: Cpu,
    name: "Edge Functions",
    role: "Runs Supabase.ai gte-small inference to generate 384-dimension embeddings on every publish and rollback.",
  },
  {
    icon: Sparkles,
    name: "pgvector",
    role: "HNSW cosine index powering hybrid full-text + semantic search and related page suggestions while respecting RLS.",
  },
  {
    icon: Clock3,
    name: "pg_cron",
    role: "Scheduled cleanup job running every five minutes to remove pages whose optional expiration window has passed.",
  },
] as const;

export function SupabaseStack({ githubUrl }: { githubUrl: string }) {
  return (
    <section
      aria-labelledby="supabase-stack-heading"
      className="border-b bg-muted/25 py-16 sm:py-20"
    >
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:gap-12">
        <div className="flex flex-col gap-4 lg:col-span-4">
          <h2
            id="supabase-stack-heading"
            className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl"
          >
            Built entirely on Supabase, open source from day one
          </h2>
          <p className="text-base leading-relaxed text-muted-foreground">
            Created for Supabase Builder Day. Every layer — OAuth 2.1 for coding
            agents, Postgres RLS, Realtime, vector embeddings, and scheduled
            expiry — runs on native Supabase primitives. Inspect the full source
            or self-host it on your own Supabase project.
          </p>
          <div className="flex flex-wrap gap-2 pt-2">
            <Button asChild variant="outline" size="sm">
              <a href={githubUrl} target="_blank" rel="noreferrer">
                <Github aria-hidden="true" />
                View on GitHub
              </a>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href="/skill.md">
                <FileText aria-hidden="true" />
                Agent skill.md
              </Link>
            </Button>
          </div>
        </div>

        <dl className="divide-y overflow-hidden rounded-xl border bg-card lg:col-span-8">
          {SUPABASE_PRODUCTS.map(({ icon: Icon, name, role }) => (
            <div
              key={name}
              className="grid gap-2 p-4 sm:grid-cols-12 sm:items-start sm:gap-4 sm:px-6 sm:py-4"
            >
              <dt className="flex items-center gap-2.5 text-sm font-semibold text-foreground sm:col-span-5">
                <Icon
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span>{name}</span>
              </dt>
              <dd className="text-sm leading-relaxed text-muted-foreground sm:col-span-7">
                {role}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
