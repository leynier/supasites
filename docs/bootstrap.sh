#!/usr/bin/env bash
# Run on Builder Day, only after the building clock has started: bash docs/bootstrap.sh
# Teammate A runs it once. It scaffolds the official with-supabase example, installs the agent skills,
# every dependency and the shadcn components both teammates use, fixes the example's lint errors,
# commits and creates the public GitHub repository. Set SKIP_GITHUB=1 to stop before `gh repo create`.
set -euo pipefail
cd "$(dirname "$0")/.."

if git rev-parse --verify -q HEAD >/dev/null; then echo "This repository already has commits; stopping." >&2; exit 1; fi

# create-next-app refuses a folder with .env.local or brand files, so they are set aside during the scaffold.
stash="$(mktemp -d)"
restore() { for f in .env.local docs; do test -e "$stash/$f" && rm -rf "./$f" && mv "$stash/$f" "./$f"; done; rmdir "$stash" 2>/dev/null || true; }
trap restore EXIT
test -e .env.local && mv .env.local "$stash/"

npx --yes create-next-app@latest . --example with-supabase --use-bun

# Agent skills (project scope, copied so they are committed with the repo).
npx --yes skills add supabase/agent-skills -s supabase -s supabase-postgres-best-practices -a claude-code -a codex -y --copy
npx --yes skills add shadcn/ui -s shadcn -a claude-code -a codex -y --copy
npx --yes skills add vercel-labs/agent-skills -s vercel-react-best-practices -a claude-code -a codex -y --copy

# Dependencies for both teammates.
bun add mcp-handler@2.4.0 @modelcontextprotocol/server@^2 @modelcontextprotocol/ext-apps@2.1.0 zod@^4.2 jose@^6 marked qrcode
bun add -d @types/qrcode @modelcontextprotocol/client@^2

# shadcn components (2.3.0 is the last CLI that writes Tailwind 3 code; it asks about peer deps, Enter = --force).
printf '\n\n\n' | bunx --bun shadcn@2.3.0 add -y -o dialog select sheet tabs textarea avatar sonner tooltip alert-dialog skeleton separator scroll-area popover badge card input label dropdown-menu
rm -f package-lock.json
bun install

# The example fails `bun run lint` out of the box.
sed -i.bak 's#plugins: \[require("tailwindcss-animate")\],#plugins: [tailwindcssAnimate],#' tailwind.config.ts && rm -f tailwind.config.ts.bak
grep -q '^import tailwindcssAnimate' tailwind.config.ts || { printf 'import tailwindcssAnimate from "tailwindcss-animate";\n' | cat - tailwind.config.ts > tailwind.config.ts.new && mv tailwind.config.ts.new tailwind.config.ts; }
grep -q 'ignores:' eslint.config.mjs || sed -i.bak 's#^const eslintConfig = \[#const eslintConfig = [\n  { ignores: [".next/**", "node_modules/**", "next-env.d.ts"] },#' eslint.config.mjs && rm -f eslint.config.mjs.bak

restore; trap - EXIT
# Agent guidance: AGENTS.md for every agent (Codex reads it), CLAUDE.md imports it for Claude Code.
test -f docs/AGENTS.md && mv docs/AGENTS.md AGENTS.md
test -f CLAUDE.md || printf '@AGENTS.md\n' > CLAUDE.md
grep -qxF '.claude/settings.local.json' .gitignore || printf '\n# local agent settings\n.claude/settings.local.json\n' >> .gitignore
git check-ignore -q .env.local || { echo ".env.local is not ignored; fix .gitignore before committing." >&2; exit 1; }
bun run lint
bun run build

git add -A
git commit -m "chore: scaffold next.js with supabase, skills and ui components"
if [ "${SKIP_GITHUB:-0}" = 1 ]; then echo "Skipped GitHub."; exit 0; fi
gh repo create supasites --public --source . --push
echo "Done. Add your teammate as a collaborator, import the repository in Vercel, and set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and NEXT_PUBLIC_SITE_URL=https://supasites.vercel.app."
