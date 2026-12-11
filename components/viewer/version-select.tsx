"use client";

import { useEffect, useState, useTransition, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { toast } from "sonner";
import type { SupabaseClient } from "@supabase/supabase-js";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

import { restoreVersionAction } from "./actions";

const LATEST = "latest";
const MAX_VERSIONS = 100;

type VersionRow = { version: number; created_at: string; size_bytes: number };

type LoadedVersions = {
  pageId: string;
  rows: VersionRow[];
  /** When the rows arrived; relative dates are computed against it. */
  loadedAt: number;
};

/**
 * Version picker for the viewer bar. The selection lives in the URL
 * (`/p/<slug>?v=<n>`, none = latest); owners can restore an older version.
 */
export function VersionSelect({
  pageId,
  slug,
  latestVersion,
  selectedVersion,
  isOwner,
  className,
}: {
  pageId: string;
  slug: string;
  latestVersion: number;
  selectedVersion: number | null;
  isOwner: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [loaded, setLoaded] = useState<LoadedVersions | null>(null);

  useEffect(() => {
    let cancelled = false;
    // page_versions is not in lib/database.types.ts yet (wave 2).
    const db = createClient() as unknown as SupabaseClient;
    db.from("page_versions")
      .select("version, created_at, size_bytes")
      .eq("page_id", pageId)
      .order("version", { ascending: false })
      .limit(MAX_VERSIONS)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          console.error("[versions] could not load versions", error.code, error.message);
          return;
        }
        setLoaded({ pageId, rows: (data ?? []) as VersionRow[], loadedAt: Date.now() });
      });
    return () => {
      cancelled = true;
    };
  }, [pageId, latestVersion]);

  const viewingOld =
    selectedVersion !== null &&
    Number.isInteger(selectedVersion) &&
    selectedVersion >= 1 &&
    selectedVersion < latestVersion;
  const value = viewingOld ? String(selectedVersion) : LATEST;

  // Older versions, newest first. Until they load (or if loading fails) only
  // the selected one is listed, so the bar always works.
  const rows = loaded?.pageId === pageId ? loaded.rows : [];
  const older = rows.filter((row) => row.version < latestVersion);
  if (viewingOld && !older.some((row) => row.version === selectedVersion)) {
    older.push({ version: selectedVersion, created_at: "", size_bytes: 0 });
    older.sort((a, b) => b.version - a.version);
  }

  function onValueChange(next: string) {
    const version = next === LATEST ? latestVersion : Number(next);
    if (!Number.isInteger(version)) return;
    startTransition(() => {
      router.replace(
        version >= latestVersion ? `/p/${slug}` : `/p/${slug}?v=${version}`,
        { scroll: false },
      );
    });
  }

  return (
    <div className={cn("flex shrink-0 items-center gap-2", className)}>
      <Select value={value} onValueChange={onValueChange} disabled={isPending}>
        <SelectTrigger
          aria-label="Page version"
          aria-busy={isPending}
          className="h-8 w-[120px] text-xs"
        >
          <SelectValue>
            {viewingOld ? `v${selectedVersion}` : `Latest (v${latestVersion})`}
          </SelectValue>
        </SelectTrigger>
        <SelectContent align="end">
          <SelectGroup>
            <SelectItem value={LATEST} className="text-xs">
              Latest (v{latestVersion})
            </SelectItem>
            {older.map((row) => (
              <SelectItem
                key={row.version}
                value={String(row.version)}
                className="text-xs"
                title={versionTitle(row)}
              >
                {row.created_at && loaded
                  ? `v${row.version} · ${relativeTime(row.created_at, loaded.loadedAt)}`
                  : `v${row.version}`}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      {viewingOld ? (
        <>
          <Badge variant="outline" className="hidden shrink-0 font-normal sm:inline-flex">
            Viewing v{selectedVersion}
          </Badge>
          {isOwner ? (
            <RestoreVersionButton
              slug={slug}
              version={selectedVersion}
              latestVersion={latestVersion}
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function RestoreVersionButton({
  slug,
  version,
  latestVersion,
}: {
  slug: string;
  version: number;
  latestVersion: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  function restore(event: MouseEvent<HTMLButtonElement>) {
    // Keep the dialog open until the action answers.
    event.preventDefault();
    startTransition(async () => {
      const result = await restoreVersionAction(slug, version);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setOpen(false);
      toast.success(`Restored as v${result.version}`);
      startTransition(() => {
        router.replace(`/p/${slug}`, { scroll: false });
        router.refresh();
      });
    });
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !isPending && setOpen(next)}>
      <AlertDialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="shrink-0"
          aria-label={`Restore v${version}`}
        >
          <RotateCcw />
          <span className="hidden md:inline">Restore this version</span>
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Restore v{version}?</AlertDialogTitle>
          <AlertDialogDescription>
            Publishes the content of v{version} as a new version v{latestVersion + 1}.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={restore} disabled={isPending}>
            {isPending ? "Restoring…" : "Restore"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

const RELATIVE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
];

const relativeFormat = new Intl.RelativeTimeFormat("en", {
  numeric: "auto",
  style: "short",
});

function relativeTime(iso: string, now: number) {
  const seconds = (Date.parse(iso) - now) / 1000;
  if (!Number.isFinite(seconds)) return "";
  for (const [unit, size] of RELATIVE_UNITS) {
    if (Math.abs(seconds) >= size) {
      return relativeFormat.format(Math.round(seconds / size), unit);
    }
  }
  return "just now";
}

function versionTitle(row: VersionRow) {
  if (!row.created_at) return `Version ${row.version}`;
  const date = new Date(row.created_at).toLocaleString();
  return `Version ${row.version} · ${formatBytes(row.size_bytes)} · ${date}`;
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
