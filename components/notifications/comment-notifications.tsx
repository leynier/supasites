"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

type CommentNotice = { id: string; title: string; slug: string };
const MAX_NOTICES = 50;

export function CommentNotifications({ userId }: { userId: string }) {
  const router = useRouter();
  const headingId = useId();
  const [notices, setNotices] = useState<CommentNotice[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    let active = true;
    const seen = new Set<string>();
    // One subscription also catches comments on pages published after mounting.
    // Realtime applies RLS; the lookup below additionally checks ownership.
    const channel = supabase
      .channel(`owner-comments:${userId}:${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "comments" }, async ({ new: row }) => {
        if (!active || typeof row.id !== "string" || typeof row.page_id !== "string" || seen.has(row.id)) return;
        seen.add(row.id);
        if (seen.size > 500) seen.delete(seen.values().next().value!);

        const { data: page, error } = await supabase
          .from("pages")
          .select("slug, title")
          .eq("id", row.page_id)
          .eq("owner_id", userId)
          .maybeSingle();
        if (!active) return;
        if (error) {
          console.error("[notifications] page lookup", error.code, error.message);
          return;
        }
        if (!page) return;

        const notice = { id: row.id, title: page.title, slug: page.slug };
        setNotices((current) => [notice, ...current].slice(0, MAX_NOTICES));
        toast(`New comment on ${page.title}`, {
          id: `comment:${row.id}`,
          action: {
            label: "View",
            onClick: () => {
              setNotices((current) => current.filter((item) => item.id !== notice.id));
              router.push(`/p/${encodeURIComponent(page.slug)}`);
            },
          },
        });
      })
      .subscribe((status, error) => {
        if (active && (status === "CHANNEL_ERROR" || status === "TIMED_OUT")) {
          console.error("[notifications] realtime", status, error);
        }
      });

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [userId, router]);

  const unreadLabel = notices.length === 1 ? "1 unread notification" : `${notices.length} unread notifications`;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative shrink-0" aria-label={`Notifications, ${unreadLabel}`}>
          <Bell aria-hidden="true" />
          {notices.length > 0 ? (
            <Badge className="absolute -right-1 -top-1 min-w-4 justify-center px-1 py-0" aria-hidden="true">
              {notices.length}
            </Badge>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 max-w-[calc(100vw-1.5rem)]" aria-labelledby={headingId}>
        <div className="flex items-center justify-between gap-2">
          <h2 id={headingId} className="text-sm font-semibold">Notifications</h2>
          {notices.length > 0 ? (
            <Button variant="ghost" size="sm" onClick={() => setNotices([])}>Mark all read</Button>
          ) : null}
        </div>
        <p className="sr-only" role="status" aria-live="polite">{unreadLabel}</p>
        {notices.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">New comments on your pages will appear here.</p>
        ) : (
          <ul className="mt-3 flex max-h-72 flex-col gap-1 overflow-y-auto">
            {notices.map((notice) => (
              <li key={notice.id}>
                <Link
                  href={`/p/${encodeURIComponent(notice.slug)}`}
                  className="block rounded-md p-2 text-sm hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => {
                    setNotices((current) => current.filter((item) => item.id !== notice.id));
                    setOpen(false);
                  }}
                >
                  <span className="block text-xs text-muted-foreground">New comment on</span>
                  <span className="break-words font-medium">{notice.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
