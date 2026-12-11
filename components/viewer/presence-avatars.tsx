"use client";

import { UserRound } from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

import {
  usePageChannel,
  type PageChannelUser,
  type PageViewer,
} from "./use-page-channel";

const MAX_AVATARS = 5;
const MAX_NAMES = 12;

/** "N viewing now" with overlapping avatars, live from Presence on `page:<slug>`. */
export function PresenceAvatars({
  slug,
  currentUser,
  className,
}: {
  slug: string;
  currentUser: PageChannelUser | null;
  className?: string;
}) {
  const { viewers, status } = usePageChannel(slug, currentUser);

  // Nothing until the first sync, and nothing at all if Realtime is down.
  if (status === "error" || viewers.length === 0) return null;

  const shown = viewers.slice(0, MAX_AVATARS);
  const extra = viewers.length - shown.length;
  const label = `${viewers.length} viewing now`;

  return (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={`${label}: ${viewerNames(viewers).join(", ")}`}
            className={cn(
              "flex shrink-0 items-center gap-2 rounded-md px-1 py-1 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
              className,
            )}
          >
            <span className="flex -space-x-2">
              {shown.map((viewer) => (
                <ViewerAvatar key={viewer.key} viewer={viewer} />
              ))}
              {extra > 0 ? (
                <Avatar className="size-6 ring-2 ring-background">
                  <AvatarFallback className="text-[10px] font-medium text-muted-foreground">
                    +{extra}
                  </AvatarFallback>
                </Avatar>
              ) : null}
            </span>
            <span className="hidden items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground sm:flex">
              <span aria-hidden className="size-2 rounded-full bg-primary" />
              {label}
            </span>
          </button>
        </TooltipTrigger>
        <TooltipContent align="end" className="max-w-xs">
          <ViewerList viewers={viewers} />
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function ViewerAvatar({ viewer }: { viewer: PageViewer }) {
  return (
    <Avatar className="size-6 ring-2 ring-background">
      {viewer.avatar ? (
        <AvatarImage src={viewer.avatar} alt="" referrerPolicy="no-referrer" />
      ) : null}
      <AvatarFallback
        className={cn(
          "text-[10px] font-medium",
          viewer.guest && "text-muted-foreground",
        )}
      >
        {viewer.guest ? (
          <UserRound className="size-3.5" aria-hidden />
        ) : (
          initial(viewer.name)
        )}
      </AvatarFallback>
    </Avatar>
  );
}

function ViewerList({ viewers }: { viewers: PageViewer[] }) {
  const names = viewerNames(viewers);
  const listed = names.slice(0, MAX_NAMES);
  const more = names.length - listed.length;
  return (
    <ul className="flex flex-col gap-0.5">
      {listed.map((name, index) => (
        <li key={index} className="break-words">
          {name}
        </li>
      ))}
      {more > 0 ? <li>and {more} more</li> : null}
    </ul>
  );
}

/** You first, then signed-in names, then the other guests in one line. */
function viewerNames(viewers: PageViewer[]) {
  const names: string[] = [];
  let guests = 0;
  for (const viewer of viewers) {
    // A guest's name is always "Guest".
    if (viewer.isSelf) names.push(`${viewer.name} (you)`);
    else if (viewer.guest) guests += 1;
    else names.push(viewer.name);
  }
  if (guests === 1) names.push("Guest");
  else if (guests > 1) names.push(`${guests} guests`);
  return names;
}

function initial(name: string) {
  return (name.trim()[0] ?? "?").toUpperCase();
}
