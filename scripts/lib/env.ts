import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const REQUIRED = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "E2E_EMAIL", "E2E_PASSWORD"] as const;

/**
 * Bun loads `.env.local` from the current directory automatically; this also covers running
 * the scripts from another directory. Values already in the environment win.
 */
export function loadEnv(): void {
  if (REQUIRED.every((name) => process.env[name])) return;
  const file = join(REPO_ROOT, ".env.local");
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!match) continue;
    const [, key, raw] = match;
    const value = raw.replace(/^(['"])(.*)\1$/, "$2");
    if (!process.env[key]) process.env[key] = value;
  }
}

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name} (set it in .env.local)`);
  return value;
}

export type ScriptEnv = {
  /** App origin under test, without a trailing slash. */
  base: string;
  /** Supabase project URL, without a trailing slash. */
  supabaseUrl: string;
  publishableKey: string;
  email: string;
  password: string;
};

/** Value of a `--name=value` command-line flag, if given. */
export function argFlag(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv.slice(2).find((arg) => arg.startsWith(prefix))?.slice(prefix.length) || undefined;
}

/**
 * Reads the base URL from the first positional argument (default http://localhost:3000; `--flags`
 * are skipped) and the Supabase/test-user env.
 */
export function scriptEnv(): ScriptEnv {
  loadEnv();
  const positional = process.argv.slice(2).find((arg) => !arg.startsWith("--"));
  const base = (positional || "http://localhost:3000").replace(/\/+$/, "");
  return {
    base,
    supabaseUrl: requireEnv("NEXT_PUBLIC_SUPABASE_URL").replace(/\/+$/, ""),
    publishableKey: requireEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
    email: requireEnv("E2E_EMAIL"),
    password: requireEnv("E2E_PASSWORD"),
  };
}
