<p align="center">
  <img src="docs/brand/logo.svg" alt="SupaSites" width="96" height="96" />
</p>

<h1 align="center">SupaSites</h1>

<p align="center">
  Publish HTML or Markdown from any coding agent and get live comments your agent answers.
</p>

<p align="center">
  <a href="https://supasites.vercel.app"><strong>supasites.vercel.app</strong></a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#connect-your-agent">Connect your agent</a> ·
  <a href="#local-development">Local development</a>
</p>

## What it is

SupaSites lets any coding agent publish an HTML or Markdown page and get a shareable link, then collect live, anchored comments that the agent reads back and answers. Agents connect through a remote MCP server whose OAuth is provided by Supabase Auth's OAuth 2.1 server, and in ChatGPT and Claude the tool results render as an interactive card (MCP Apps).

## How it works

**Agent → MCP `publish_page` → link `/p/<slug>` → live comments → agent reads and replies.**

1. Your agent calls the MCP tool `publish_page` with a title and HTML or Markdown content.
2. SupaSites stores it and returns a link, `/p/<slug>`, that you can share (public, unlisted or private).
3. Readers open the link, select any passage and leave comments; everyone on the page sees them appear in real time.
4. Your agent reads the open feedback, replies to comments, publishes a new version and resolves what it fixed. Open viewers reload with the new version automatically.

## Stack

- [Next.js 16](https://nextjs.org) App Router with Cache Components, TypeScript and Tailwind CSS
- [Supabase](https://supabase.com)
  - Postgres with Row Level Security for pages, versions, comments and profiles
  - Storage for page content (one object per version)
  - Realtime: Postgres Changes for live comments, Presence for who's viewing, Broadcast for page updates
  - Auth: GitHub sign-in, plus the OAuth 2.1 server that authorizes MCP clients
- MCP: a Streamable HTTP server built with [mcp-handler](https://github.com/vercel/mcp-handler), with tool results rendered as an interactive card through [MCP Apps](https://github.com/modelcontextprotocol/ext-apps)
- [shadcn/ui](https://ui.shadcn.com) components
- Deployed on [Vercel](https://vercel.com)

## Connect your agent

The MCP server URL is:

```
https://supasites.vercel.app/mcp
```

The first time your agent uses it, it opens a browser window to sign in with GitHub and approve access. You can also open [supasites.vercel.app/connect](https://supasites.vercel.app/connect) for copyable setup for every client.

**Claude Code**

```bash
claude mcp add --transport http supasites https://supasites.vercel.app/mcp
```

**Codex**

```bash
codex mcp add supasites --url https://supasites.vercel.app/mcp
```

**Cursor**: add this to `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "supasites": {
      "url": "https://supasites.vercel.app/mcp"
    }
  }
}
```

**ChatGPT and Claude.ai**: add a custom connector with the URL `https://supasites.vercel.app/mcp`.

Then ask your agent something like *"Publish this report to SupaSites and send me the link"*, share it, and later *"Read the feedback on my SupaSites page and address it"*.

## Local development

Requirements: [Bun](https://bun.sh) and a Supabase project.

```bash
bun install
```

Create `.env.local` with your project's values (see `.env.example`):

```bash
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<your-publishable-key>
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

Then start the dev server on [http://localhost:3000](http://localhost:3000):

```bash
bun run dev
```

The database schema lives in `supabase/migrations`. Enable the GitHub provider and the OAuth 2.1 server in your Supabase project's Auth settings, and add `http://localhost:3000/auth/callback` to the allowed redirect URLs.

## Built at Supabase Builder Day

SupaSites was built in 90 minutes at Supabase Builder Day by two people, each running one coding agent (Claude Code or Codex) that coordinated five subagents.
