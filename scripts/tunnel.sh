#!/usr/bin/env bash
# Expose the local dev server through a Cloudflare quick tunnel, to test SupaSites from
# ChatGPT or Claude.ai. Usage: scripts/tunnel.sh [port]   (default 3000). See scripts/tunnel.md.
set -euo pipefail

port="${1:-3000}"
if ! [[ "$port" =~ ^[0-9]+$ ]]; then
  echo "usage: $0 [port]  (port must be a number, default 3000)" >&2
  exit 2
fi

if ! command -v cloudflared >/dev/null 2>&1; then
  cat >&2 <<'EOF'
cloudflared is not installed.
  macOS:   brew install cloudflared
  Linux:   see https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
  Windows: winget install --id Cloudflare.cloudflared
EOF
  exit 1
fi

cat <<EOF
Starting a quick tunnel to http://localhost:${port} ...

1. Find the line "Your quick Tunnel has been created!" below and copy the
   https://<random>.trycloudflare.com URL printed after it.
2. Start (or restart) the app with that origin:
     NEXT_PUBLIC_SITE_URL=https://<random>.trycloudflare.com bun run dev
3. In Supabase Auth > URL Configuration, temporarily set the Site URL to the tunnel URL
   and add https://<random>.trycloudflare.com/** to the Redirect URLs.
4. Add the connector with https://<random>.trycloudflare.com/mcp (steps in scripts/tunnel.md).
5. When done, press Ctrl+C and restore the Site URL to https://supasites.vercel.app.

EOF

exec cloudflared tunnel --url "http://localhost:${port}"
