import { PagesError } from "./shared";

const DAY_MS = 86_400_000;
export const MIN_EXPIRY_DAYS = 1;
export const MAX_EXPIRY_DAYS = 365;

/** ISO timestamp `days` from now, or null when `days` is undefined or null; days must be an integer 1..365. */
export function expiresAtFrom(days: number | null | undefined, now: number = Date.now()): string | null {
  if (days === undefined || days === null) return null;
  if (!Number.isInteger(days) || days < MIN_EXPIRY_DAYS || days > MAX_EXPIRY_DAYS) {
    throw new PagesError("invalid", `expires_in_days must be an integer from ${MIN_EXPIRY_DAYS} to ${MAX_EXPIRY_DAYS}.`);
  }
  return new Date(now + days * DAY_MS).toISOString();
}

function toTime(expiresAt: string | Date | null | undefined): number | null {
  if (expiresAt === null || expiresAt === undefined || expiresAt === "") return null;
  const time = expiresAt instanceof Date ? expiresAt.getTime() : Date.parse(expiresAt);
  return Number.isNaN(time) ? null : time;
}

/** True when `expiresAt` is set and already passed. Null, undefined or unparsable means the page never expires. */
export function isExpired(expiresAt: string | Date | null | undefined, now: number = Date.now()): boolean {
  const time = toTime(expiresAt);
  return time !== null && time <= now;
}

/**
 * Whole days left until `expiresAt`, rounded up (so 1 means "expires within a day"), 0 once it has passed,
 * or null when the page never expires.
 */
export function daysUntil(expiresAt: string | Date | null | undefined, now: number = Date.now()): number | null {
  const time = toTime(expiresAt);
  if (time === null) return null;
  return Math.max(0, Math.ceil((time - now) / DAY_MS));
}
