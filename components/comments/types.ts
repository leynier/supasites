// Wave-1 columns of public.comments. Kept local until lib/database.types.ts exists.
export type PageComment = {
  id: string;
  page_id: string;
  author_id: string;
  author_name: string;
  author_avatar: string | null;
  body: string;
  resolved: boolean;
  created_at: string;
};

export type CurrentUser = {
  id: string;
  name: string;
  avatar: string | null;
};

export const COMMENT_COLUMNS =
  "id, page_id, author_id, author_name, author_avatar, body, resolved, created_at";

export const MAX_COMMENT_LENGTH = 2000;

export function byCreatedAt(a: PageComment, b: PageComment) {
  return Date.parse(a.created_at) - Date.parse(b.created_at);
}

const relativeTimeFormat = new Intl.RelativeTimeFormat("en", {
  numeric: "auto",
});

const UNITS = [
  ["year", 31_536_000],
  ["month", 2_592_000],
  ["week", 604_800],
  ["day", 86_400],
  ["hour", 3_600],
  ["minute", 60],
] as const;

export function formatRelativeTime(iso: string, now: number) {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "";
  // Clamp small clock skew between server and browser to "just now".
  const seconds = Math.min(0, Math.round((then - now) / 1000));
  const abs = Math.abs(seconds);
  if (abs < 45) return "just now";
  for (const [unit, size] of UNITS) {
    if (abs >= size || unit === "minute") {
      return relativeTimeFormat.format(Math.round(seconds / size), unit);
    }
  }
  return "";
}

export function initials(name: string) {
  return name.trim().charAt(0).toUpperCase() || "?";
}
