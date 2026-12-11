// STUB written by the orchestrator; the expiry subagent replaces the body and keeps the signature.
import { PagesError } from "./shared";

/** ISO timestamp `days` from now, or null when `days` is undefined; days must be an integer 1..365. */
export function expiresAtFrom(days: number | undefined): string | null {
  if (days === undefined) return null;
  if (!Number.isInteger(days) || days < 1 || days > 365) throw new PagesError("invalid", "expires_in_days must be an integer from 1 to 365.");
  return new Date(Date.now() + days * 86_400_000).toISOString();
}
