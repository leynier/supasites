export const DEFAULT_NEXT = "/dashboard";

/**
 * Returns `value` only when it is a same-origin relative path ("/foo?bar"),
 * otherwise `/dashboard`. Rejects protocol-relative ("//evil.com"),
 * backslash tricks ("/\\evil.com") and control characters, which browsers
 * strip and could turn into "//".
 */
export function safeNext(value: string | null | undefined): string {
  if (!value) return DEFAULT_NEXT;
  if (!value.startsWith("/")) return DEFAULT_NEXT;
  if (value.startsWith("//") || value.startsWith("/\\")) return DEFAULT_NEXT;
  if (/[\u0000-\u001f\u007f]/.test(value)) return DEFAULT_NEXT;

  try {
    const base = "http://supasites.invalid";
    if (new URL(value, base).origin !== base) return DEFAULT_NEXT;
  } catch {
    return DEFAULT_NEXT;
  }

  return value;
}
