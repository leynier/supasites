# SupaSites

SupaSites lets any coding agent publish an HTML or Markdown page and get a shareable link, then collect live, anchored comments that the agent reads back and answers. Agents connect through a remote MCP server whose OAuth is provided by Supabase Auth's OAuth 2.1 server, and in ChatGPT and Claude the tool results render as an interactive card (MCP Apps). It is built in 90 minutes at Supabase Builder Day by two people, each running one orchestrator agent (Claude Code or Codex) with five subagents, in three waves. Working beats polish: every wave must leave `main` building and deployable.

## Stack

- Next.js 16 App Router from the official `with-supabase` example (`cacheComponents: true`), TypeScript, Tailwind 3 and shadcn/ui, Bun as package manager.
- Supabase: Postgres with RLS, Storage, Realtime (Postgres Changes and Presence), Auth (GitHub sign-in and the OAuth 2.1 server). The Supabase MCP server is the only way to change the database.
- MCP: `mcp-handler@2.4.0`, `@modelcontextprotocol/server@^2`, `@modelcontextprotocol/ext-apps@2.1.0`, `zod@^4.2`, `jose@^6`. Also `marked`, `qrcode`, `sonner`.
- The bootstrap already installed every dependency above and these shadcn components in `components/ui`: alert-dialog, avatar, badge, button, card, checkbox, dialog, dropdown-menu, input, label, popover, scroll-area, select, separator, sheet, skeleton, sonner, tabs, textarea, tooltip. Use them; do not reinstall.
- Deployed on Vercel at https://supasites.vercel.app; every push to `main` deploys. The app origin is `NEXT_PUBLIC_SITE_URL` when set, otherwise the request origin.

## Event rules

- Commit and push after every step that works. Never batch the whole project into one push.
- The repository is public: never commit secrets. `.env.local` stays ignored.
- Every feature must use Supabase; prefer its products over custom code.

## Team and ownership

Two teammates work at the same time on `main`, each with an orchestrator agent and five subagents in one checkout. Ownership is by path; never edit a path you do not own. If you need a change in someone else's path, write it in your final report instead.

| Owner | Paths |
|---|---|
| A (platform) | `supabase/`, `lib/database.types.ts`, `lib/pages/`, `lib/mcp/`, `app/mcp/`, `app/.well-known/`, `app/oauth/`, `app/raw/`, `app/skill.md/`, `app/llms.txt/`, `proxy.ts`, `lib/supabase/`, `scripts/`, `package.json`, `bun.lock`, root config files (`next.config.ts`, `eslint.config.mjs`, `tailwind.config.ts`, `tsconfig.json`) |
| B (product) | `app/page.tsx`, `app/layout.tsx`, `app/globals.css`, `app/auth/`, `app/p/`, `app/dashboard/`, `app/connect/`, `app/explore/`, `app/not-found.tsx`, `components/`, `public/`, `docs/demo.md`, `README.md` |

`components/ui/` is shared and read-only: nobody edits the existing files. Dependencies are already installed. If an orchestrator truly needs another package or shadcn component, it adds it alone, in one commit, and pushes immediately; shadcn components only with `printf '\n' | bunx --bun shadcn@2.3.0 add -y <names>` followed by `rm -f package-lock.json && bun install` (the latest shadcn CLI writes Tailwind 4 code; this project is Tailwind 3). Subagents never run the shadcn CLI.

## Rules for orchestrators and subagents

- The orchestrator starts all five subagents of a wave at once so they run in parallel (Claude Code: five Agent tool calls in one message; Codex: five `spawn_agent` calls before the first `wait`). Each brief names the task, the exact paths, the contracts it touches, and the skills to load.
- Every subagent starts by loading its skills (Claude Code: the Skill tool; Codex: read `.agents/skills/<name>/SKILL.md`): `supabase` for any Supabase code, `supabase-postgres-best-practices` for SQL, `shadcn` for UI, `vercel-react-best-practices` for React and Next.js code.
- Subagents edit only their paths. They never run `git`, `bun add`, `next build` or `next dev`. They check their work with `bunx tsc --noEmit -p .` (fix only errors in their own files) and `bunx eslint <their paths>`.
- The orchestrator commits each subagent's paths as soon as it reports done (`git add <paths>`, conventional commit, `git pull --rebase`, `git push`). On a conflict in a path you do not own, keep the remote version.
- At the end of each wave the orchestrator runs `bun run build` and `bun run lint`, fixes what breaks, verifies the wave's checks, commits and pushes.

## Known pitfalls (already learned)

- New Supabase projects do not grant table privileges automatically. Every migration that creates a table must `grant` the needed privileges explicitly to `anon`, `authenticated` and `service_role`; RLS still decides rows.
- The example's `lib/supabase/proxy.ts` redirects every signed-out request to `/auth/login`. Only pages that need a user may redirect, and they do it themselves. `/mcp`, `/.well-known/*`, `/raw/*`, `/p/*`, `/explore`, `/connect`, `/skill.md` and `/llms.txt` must never redirect.
- With `cacheComponents`, any page that reads cookies, headers, `params` or `searchParams` must do it inside a component wrapped in `<Suspense>`, or the build fails. A `redirect()` inside Suspense is streamed to the browser; that is fine.
- Server code reads the current user with `supabase.auth.getClaims()` or `getUser()`, never `getSession()`.
- The Supabase OAuth server binds an authorization to the signed-in user in `getAuthorizationDetails`; always call it before `approveAuthorization` or `denyAuthorization`.
- Supabase OAuth access tokens have `aud: "authenticated"`, the issuer `<NEXT_PUBLIC_SUPABASE_URL>/auth/v1` and a `client_id` claim. The MCP server verifies them with `jose` against `<issuer>/.well-known/jwks.json`, pinning the issuer and requiring `client_id`, so ordinary browser session tokens are rejected.
- Supabase only issues the scopes the client asks for, and MCP clients ask for what the server advertises. The protected resource metadata must list `scopes_supported: ["openid", "email", "profile"]` (never `offline_access`; clients add it themselves) and the 401 challenge must carry `scope="openid email profile"`. Supabase ignores the `resource` parameter, so `aud` is always `authenticated`.
- The MCP Apps widget must not depend on optional host capabilities: always try the iframe preview and fall back to the link card on a CSP violation or a 3-second timeout. After an app-initiated tool call (Resolve), update every counter the card shows.
- Map database errors to a short user-facing message, but always `console.error` the Postgres code and message on the server.
- Layout: the site header is 56px (`h-14`). Full-screen pages under it use `min-h-[calc(100svh-3.5rem)]`, never `min-h-svh`, so they don't scroll. The viewer shows the page title once (no second brand breadcrumb), and long author names wrap instead of truncating.
- Counts: `commentCount` everywhere (dashboard, viewer, widget, MCP) is the number of open top-level comments; replies and resolved comments are not counted.
- Hosts cache MCP Apps resources by URI: bump the `ui://` version whenever the widget changes.
- Links and the MCP resource URL use `NEXT_PUBLIC_SITE_URL`; on Vercel it must be `https://supasites.vercel.app`, or OAuth clients loop on 401.
- Test scripts clean up after themselves: delete the pages they create and revoke the OAuth grants they make, so the demo dashboard stays clean.

## Contract: database

Bucket `pages` in Storage (private). Object path: `<owner_id>/<page_id>/v<version>.<html|md>`.

`public.pages` (wave 1, extended in wave 2)

| Column | Type |
|---|---|
| `id` | uuid primary key default `gen_random_uuid()` |
| `owner_id` | uuid not null default `auth.uid()` references `auth.users` on delete cascade |
| `slug` | text unique not null (8 lowercase letters and digits, generated by the app) |
| `title` | text not null |
| `format` | text not null, `html` or `markdown` |
| `visibility` | text not null default `unlisted`: `public`, `unlisted` or `private` |
| `version` | int not null default 1 (the current version) |
| `size_bytes` | int not null default 0 |
| `content_text` | text (wave 2: plain text of the current version, for search) |
| `fts` | tsvector generated from `title` and `content_text`, GIN index (wave 2) |
| `view_count` | int not null default 0 (wave 2) |
| `created_at`, `updated_at` | timestamptz not null default `now()` |

`public.profiles` (wave 1): `id` uuid primary key references `auth.users` on delete cascade, `user_name` text, `avatar_url` text, `created_at`. Filled by a security definer trigger on `auth.users` insert (from `raw_user_meta_data.user_name` and `avatar_url`, falling back to the email prefix) plus a backfill; readable by everyone; nobody writes it from the API. Use it to show owner and author names.

`public.page_versions` (wave 2): `id` uuid pk, `page_id` uuid references `pages` on delete cascade, `version` int, `storage_path` text, `size_bytes` int, `created_at` timestamptz; unique (`page_id`, `version`). Readable by whoever can read the page; only the page owner inserts.

`public.comments` (wave 1, extended in wave 2)

| Column | Type |
|---|---|
| `id` | uuid primary key default `gen_random_uuid()` |
| `page_id` | uuid not null references `pages` on delete cascade |
| `author_id` | uuid not null default `auth.uid()` references `auth.users` on delete cascade |
| `author_name` | text not null |
| `author_avatar` | text |
| `body` | text not null, 1 to 2000 characters |
| `resolved` | boolean not null default false |
| `parent_id` | uuid references `comments` on delete cascade (wave 2: a reply) |
| `anchor` | jsonb (wave 2: `{ exact, prefix, suffix }` text quote of the selected passage) |
| `source` | text not null default `web`: `web` or `agent` (wave 2) |
| `version` | int (wave 2: the page version the comment was made on) |
| `created_at` | timestamptz not null default `now()` |

Functions (wave 2): `search_pages(q text)` returns the caller's visible pages ranked by `fts` (security invoker); `record_view(p_slug text)` increments `view_count` of a non-private page (security definer, `search_path` set, executable by `anon` and `authenticated`).

Wave 4 (optional, if time allows): extension `vector`; `pages.embedding vector(384)` with an HNSW cosine index; `pages.expires_at timestamptz` (null means never); functions `match_pages(query_embedding vector(384), match_count int default 10)` and `related_pages(p_slug text, match_count int default 5)` returning `id, slug, title, similarity` for pages the caller can read (security invoker); a `pg_cron` job named `supasites-expire` every 5 minutes that deletes pages whose `expires_at` has passed.

Policies: anyone (including `anon`) reads pages that are `public` or `unlisted`, and owners read all of theirs; only the owner inserts, updates or deletes a page. Comments are readable by whoever can read the page; signed-in users insert their own comments on pages they can read; the author or the page owner updates (`resolved`) or deletes. Storage objects in `pages` follow the page's read rule and only the owner writes. `comments` is in the `supabase_realtime` publication with replica identity full.

## Contract: shared code

`lib/pages/` (A) exports, all taking a Supabase client so RLS applies to whoever calls:
- Wave 1: `publishPage(supabase, { title, content, format, visibility?, slug? })` creates a page, or a new version when `slug` is one of the caller's pages; `listPages(supabase, { limit? })`, `getPage(supabase, slug)`, `getPageContent(supabase, page, version?)`, `setVisibility(supabase, slug, visibility)`, `deletePage(supabase, slug)`, `listComments(supabase, slug)`.
- Wave 2: `listVersions(supabase, slug)`, `rollbackPage(supabase, slug, version)` (publishes the old content as a new version), `searchPages(supabase, query)`, `listOpenFeedback(supabase)` (unresolved comments on the caller's pages, with page title, slug and anchor), `replyToComment(supabase, commentId, body)` (inserts a reply with `source: 'agent'`), `resolveComment(supabase, commentId)`.
- `PageSummary = { id, slug, title, format, visibility, version, url, commentCount, viewCount, updatedAt }`, where `url` is `<origin>/p/<slug>`.

## Contract: routes and the iframe bridge

| Route | Owner | Purpose |
|---|---|---|
| `/p/[slug]` | B | Viewer: title bar, the page in `<iframe sandbox="allow-scripts allow-forms allow-popups" src="/raw/<slug>">`, live comments panel; wave 2 adds anchored comments, versions and presence |
| `/raw/[slug]` | A | Current content (`?v=<n>` for an older version): HTML as is, Markdown rendered to HTML. Headers `Content-Type: text/html; charset=utf-8`, `Content-Security-Policy: sandbox allow-scripts allow-forms allow-popups`, `X-Robots-Tag: noindex`. Wave 2: injects `<script src="<origin>/bridge.js"></script>` before `</body>` and calls `record_view` |
| `/auth/login`, `/auth/callback` | B | GitHub only; `?next=` (a relative path) survives the round trip |
| `/dashboard` | B | The user's pages (visibility, delete, versions, views, comment count), search, and "Connected apps" (`supabase.auth.oauth.listGrants()` / `revokeGrant`) |
| `/connect` | B | The MCP URL `<origin>/mcp` and copyable setup for Claude Code, Codex, Cursor, ChatGPT and Claude.ai |
| `/explore` | B | Wave 3: public pages gallery |
| `/mcp` | A | Remote MCP server (Streamable HTTP), OAuth via Supabase |
| `/.well-known/oauth-protected-resource` (and `/mcp` suffix) | A | Protected resource metadata: `resource` is `<origin>/mcp`, `authorization_servers` is `["<NEXT_PUBLIC_SUPABASE_URL>/auth/v1"]` |
| `/oauth/consent` | A | Consent page (`?authorization_id=`); signed-out users go to `/auth/login?next=<this url>` |
| `/skill.md`, `/llms.txt` | A | Wave 3: agent-facing docs |

Realtime channel `page:<slug>` (public) carries Presence (B) and the Broadcast event `page-updated` with payload `{ version, reason }` where `reason` is `publish`, `rollback` or `feedback` (wave 3). The server sends it with supabase-js `channel.httpSend('page-updated', payload)` (or `POST <supabase>/realtime/v1/api/broadcast`) after every publish, rollback, agent reply and resolve; viewers reload the iframe when it arrives.

The bridge (`public/bridge.js`, B) runs inside the sandboxed iframe and talks to the viewer only with `postMessage`:
- iframe → viewer: `{ type: "supasites:selection", exact, prefix, suffix }` when the reader selects text (prefix and suffix are up to 32 characters around it), and `{ type: "supasites:clear" }` when the selection is empty.
- viewer → iframe: `{ type: "supasites:highlight", anchors: [{ id, exact, prefix, suffix }] }` marks those passages; `{ type: "supasites:focus", id }` scrolls to one. The iframe answers `{ type: "supasites:anchor-click", id }` when a mark is clicked.

## Contract: Edge Function (wave 4)

`supabase/functions/embed/index.ts`: `POST { text }` returns `{ embedding: number[] }` (384 numbers) computed with the built-in `new Supabase.ai.Session("gte-small")` and `{ mean_pool: true, normalize: true }`; JWT verification stays on, so callers pass the user's token (`supabase.functions.invoke("embed", { body: { text } })` with the caller's client). Deploy it with the Supabase MCP `deploy_edge_function` tool. `lib/pages` embeds `title` plus `content_text` (first 4000 characters) after every publish and rollback; a failure is logged and never breaks the publish.

## Contract: MCP tools

| Wave | Tool | Arguments |
|---|---|---|
| 1 | `publish_page` | `title`, `content`, `format` (`html` or `markdown`), `visibility?`, `slug?` (republish) |
| 1 | `list_pages` | `limit?` |
| 1 | `get_page` | `slug` |
| 1 | `set_visibility` | `slug`, `visibility` |
| 1 | `delete_page` | `slug`, `confirm` (must equal `slug`) |
| 1 | `list_comments` | `slug` |
| 2 | `list_versions` | `slug` |
| 2 | `rollback_page` | `slug`, `version` |
| 2 | `search_pages` | `query`, `limit?` |
| 2 | `list_open_feedback` | `slug?` |
| 2 | `reply_to_comment` | `comment_id`, `body` |
| 2 | `resolve_comment` | `comment_id` |
| 3 | `whoami` | none |
| 4 | `search_pages` | adds `mode?`: `text`, `semantic` or `hybrid` (default `hybrid`) |
| 4 | `related_pages` | `slug`, `limit?` |
| 4 | `publish_page` | adds `expires_in_days?` (1 to 365) |
 Every tool returns a short text `content` plus `structuredContent`; `publish_page`, `get_page`, `list_pages` and `search_pages` carry `_meta.ui.resourceUri` of the card widget (registered with `registerAppTool`).

## Testing

- `bun run dev` serves on port 3000 against the hosted Supabase project; production is the Vercel URL. Before reporting a wave done, run the e2e scripts against `http://localhost:3000` and, after the push deploys, against the Vercel URL.
- A test user exists for scripts only: `E2E_EMAIL` and `E2E_PASSWORD` in `.env.local` (never commit them). The email provider is enabled with sign-ups disabled, so only that admin-created user can use a password; the UI never shows email sign-in.
- Hosted Supabase rate-limits dynamic client registration (about 10 per IP per hour). Test scripts register one OAuth client, cache it in `/tmp/supasites-e2e-client.json` and reuse it; they also revoke their grant and delete their pages at the end.

## Auth

- GitHub is the only sign-in provider in the UI.
- Sign in with `supabase.auth.signInWithOAuth({ provider: 'github', options: { redirectTo: origin + '/auth/callback?next=' + encodeURIComponent(next) } })`.
- Show the GitHub username and avatar from `user_metadata.user_name` and `user_metadata.avatar_url`.

## Database workflow

- Change the schema only with the MCP `apply_migration` tool, and save the same SQL in `supabase/migrations/<timestamp>_<name>.sql`.
- Every table has RLS enabled with explicit policies and explicit grants. Run the MCP `get_advisors` tool after each migration and fix security findings.
- Regenerate `lib/database.types.ts` with the MCP `generate_typescript_types` tool after each schema change.
