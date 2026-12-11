# Test ChatGPT and Claude.ai through a tunnel

ChatGPT and Claude.ai connect to MCP servers from their own cloud, so they cannot reach `localhost`. To test a local build, expose it with a Cloudflare quick tunnel. On the event day the app runs on Vercel at https://supasites.vercel.app: add the connectors with `https://supasites.vercel.app/mcp` and skip all of this. The tunnel is only for local testing.

## 1. Start the tunnel and the app

```bash
scripts/tunnel.sh 3000
```

Copy the `https://<random>.trycloudflare.com` URL that `cloudflared` prints (below "Your quick Tunnel has been created!"). Below, `<tunnel>` means that URL without a trailing slash. The URL changes every time you start the tunnel.

In another terminal, start the app with that origin:

```bash
NEXT_PUBLIC_SITE_URL=<tunnel> bun run dev
```

If `.env.local` sets `NEXT_PUBLIC_SITE_URL`, the command above overrides it. You can also leave it unset so the app uses the request origin, which behind the tunnel is `<tunnel>`. Never leave it set to production: the MCP resource URL would not match and OAuth clients loop on 401.

Check `<tunnel>/.well-known/oauth-protected-resource/mcp`: `resource` must be `<tunnel>/mcp`.

## 2. Point Supabase Auth at the tunnel (temporarily)

In the Supabase dashboard, Authentication > URL Configuration:

- Site URL: `<tunnel>`. The OAuth server sends users to the consent path `/oauth/consent` relative to the Site URL, so if it stays on production, consent opens https://supasites.vercel.app instead of your local app.
- Redirect URLs: add `<tunnel>/**` so GitHub sign-in can return to `/auth/callback` on the tunnel.

## 3. Add the connector

Claude.ai: Settings (Customize) > Connectors > Add custom connector, name `SupaSites`, URL `<tunnel>/mcp`, then Connect. Sign in with GitHub and approve on the consent page.

ChatGPT: Settings > Apps & Connectors > Advanced settings, turn on Developer mode, then Create (add a custom MCP server): name `SupaSites`, URL `<tunnel>/mcp`, authentication OAuth. Sign in with GitHub and approve. Enable the connector in a chat from the tools menu (Developer mode).

Try: "Publish a short Markdown page about SupaSites and give me the link", then comment on the page and ask the assistant to read and resolve the feedback.

## 4. Clean up

1. Stop `cloudflared` and the dev server (Ctrl+C).
2. Restore the Supabase Site URL to `https://supasites.vercel.app` and remove `<tunnel>/**` from the Redirect URLs.
3. Remove the tunnel connector from Claude.ai and ChatGPT, and revoke its grant in the dashboard (Connected apps).
