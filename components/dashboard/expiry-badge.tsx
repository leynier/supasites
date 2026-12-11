import { Clock3 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { daysUntil } from "@/lib/pages/expiry";
import { cn } from "@/lib/utils";

import { formatAbsolute } from "./format";

export function ExpiryBadge({
  expiresAt,
  now,
  className,
}: {
  expiresAt: string | null;
  now?: number;
  className?: string;
}) {
  const days = daysUntil(expiresAt, now);
  if (!expiresAt || days === null) return null;

  const label = days === 0 ? "Expired" : `Expires in ${days} ${days === 1 ? "day" : "days"}`;

  return (
    <Badge variant="outline" className={cn("shrink-0 gap-1", className)}>
      <Clock3 className="size-3" aria-hidden />
      <time dateTime={expiresAt} title={formatAbsolute(expiresAt)}>{label}</time>
    </Badge>
  );
}
