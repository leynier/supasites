"use client";

import { useEffect, useId, useState, useTransition } from "react";
import Image from "next/image";
import { Check, Copy, Download, Lock, Share2 } from "lucide-react";
import { toast } from "sonner";

import { setVisibilityAction } from "@/app/dashboard/actions";
import { isVisibility, type Visibility } from "@/components/dashboard/types";
import { useOrigin } from "@/components/share/use-origin";
import { ExpirySettings } from "@/components/share/expiry-settings";
import {
  VISIBILITY_OPTIONS,
  visibilityOption,
} from "@/components/share/visibility-options";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

const QR_SIZE = 192;

export type ShareDialogProps = {
  slug: string;
  title: string;
  visibility: Visibility;
  expiresAt?: string | null;
  isOwner: boolean;
  /** Called after the server saved a new visibility (owners only). */
  onVisibilityChange?: (visibility: Visibility) => void;
};

export function ShareDialog({
  slug,
  title,
  visibility,
  expiresAt = null,
  isOwner,
  onVisibilityChange,
}: ShareDialogProps) {
  const origin = useOrigin();
  const url = origin ? `${origin}/p/${slug}` : "";
  const ids = useId();
  const linkId = `${ids}-link`;
  const visibilityId = `${ids}-visibility`;
  const hintId = `${ids}-visibility-hint`;

  // Optimistic visibility; follows the prop when the server sends a new one.
  const [value, setValue] = useState<Visibility>(visibility);
  const [syncedVisibility, setSyncedVisibility] = useState(visibility);
  if (visibility !== syncedVisibility) {
    setSyncedVisibility(visibility);
    setValue(visibility);
  }
  const [isPending, startTransition] = useTransition();
  const [copied, setCopied] = useState(false);
  const current = visibilityOption(value);
  const CurrentIcon = current.icon;
  const displayTitle = title.trim() || "Untitled page";

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    const link = url;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      toast.success("Link copied", { description: link });
    } catch {
      toast.error("Could not copy the link", { description: link });
    }
  }

  function onVisibilityValueChange(next: string) {
    if (!isOwner || !isVisibility(next) || next === value) return;
    const previous = value;
    setValue(next);
    startTransition(async () => {
      const result = await setVisibilityAction(slug, next);
      if (result.ok) {
        toast.success(`Page is now ${visibilityOption(next).label.toLowerCase()}`);
        onVisibilityChange?.(next);
      } else {
        setValue(previous);
        toast.error(result.error);
      }
    });
  }

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" size="sm">
          <Share2 aria-hidden />
          <span className="sr-only sm:not-sr-only">Share</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100svh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-lg">
        <DialogHeader className="text-left">
          <DialogTitle className="break-words pr-6 leading-snug">
            {displayTitle}
          </DialogTitle>
          <DialogDescription>
            Share the link or let people scan the QR code.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2">
          <Label htmlFor={linkId}>Link</Label>
          <div className="flex gap-2">
            <Input
              id={linkId}
              readOnly
              value={url}
              placeholder={`/p/${slug}`}
              onFocus={(event) => event.currentTarget.select()}
              className="min-w-0 font-mono md:text-xs"
            />
            <Button
              type="button"
              variant="secondary"
              className="shrink-0"
              onClick={copy}
              disabled={!url}
            >
              {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        </div>

        {isOwner ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor={visibilityId}>Visibility</Label>
            <Select
              value={value}
              onValueChange={onVisibilityValueChange}
              disabled={isPending}
            >
              <SelectTrigger id={visibilityId} aria-describedby={hintId}>
                <SelectValue>
                  <span className="flex items-center gap-2">
                    <CurrentIcon
                      className="size-4 text-muted-foreground"
                      aria-hidden
                    />
                    {current.label}
                  </span>
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {VISIBILITY_OPTIONS.map(
                    ({ value: optionValue, label, hint, icon: Icon }) => (
                      <SelectItem key={optionValue} value={optionValue}>
                        <span className="flex items-start gap-2">
                          <Icon
                            className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                            aria-hidden
                          />
                          <span className="flex flex-col">
                            <span>{label}</span>
                            <span className="text-xs text-muted-foreground">
                              {hint}
                            </span>
                          </span>
                        </span>
                      </SelectItem>
                    ),
                  )}
                </SelectGroup>
              </SelectContent>
            </Select>
            <p id={hintId} className="text-xs text-muted-foreground">
              {current.hint}.
            </p>
          </div>
        ) : (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CurrentIcon className="size-4 shrink-0" aria-hidden />
            <span>
              <span className="font-medium text-foreground">
                {current.label}
              </span>
              : {current.hint.toLowerCase()}.
            </span>
          </p>
        )}

        <ExpirySettings slug={slug} expiresAt={expiresAt} isOwner={isOwner} />

        {value === "private" ? (
          <div
            role="note"
            className="flex items-start gap-2 rounded-md border bg-muted/50 p-3 text-sm"
          >
            <Lock
              className="mt-0.5 size-4 shrink-0 text-muted-foreground"
              aria-hidden
            />
            <p>
              This page is private: only you can open the link. Make it
              unlisted or public before you share it.
            </p>
          </div>
        ) : null}

        <QrCode url={url} slug={slug} />
      </DialogContent>
    </Dialog>
  );
}

type QrState = { url: string; dataUrl: string } | { url: string; error: true };

function QrCode({ url, slug }: { url: string; slug: string }) {
  const [qr, setQr] = useState<QrState | null>(null);

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    // Load the encoder only when a share dialog opens.
    import("qrcode")
      .then((mod) => {
        // CommonJS package: the bundler exposes it as `default`.
        const QRCode = mod.default ?? mod;
        return QRCode.toDataURL(url, { margin: 1, width: QR_SIZE });
      })
      .then((dataUrl) => {
        if (!cancelled) setQr({ url, dataUrl });
      })
      .catch((error: unknown) => {
        console.error("[share] QR code failed", error);
        if (!cancelled) setQr({ url, error: true });
      });
    return () => {
      cancelled = true;
    };
  }, [url]);

  const state = qr?.url === url ? qr : null;
  const dataUrl = state && "dataUrl" in state ? state.dataUrl : null;
  const failed = Boolean(state && "error" in state);

  return (
    <div className="flex flex-col items-center gap-3">
      {/* Always white so phones can scan it in dark mode too. */}
      <div className="rounded-lg bg-white p-3 shadow-sm ring-1 ring-border">
        {dataUrl ? (
          <Image
            src={dataUrl}
            alt={`QR code for ${url}`}
            width={QR_SIZE}
            height={QR_SIZE}
            unoptimized
            className="size-48"
          />
        ) : failed ? (
          <div className="flex size-48 items-center justify-center p-4 text-center text-xs text-neutral-600">
            Could not draw the QR code.
          </div>
        ) : (
          <Skeleton className="size-48" aria-label="Drawing the QR code" />
        )}
      </div>
      {dataUrl ? (
        <Button asChild variant="outline" size="sm">
          <a href={dataUrl} download={`supasites-${slug}.png`}>
            <Download aria-hidden />
            Download PNG
          </a>
        </Button>
      ) : (
        <Button type="button" variant="outline" size="sm" disabled>
          <Download aria-hidden />
          Download PNG
        </Button>
      )}
    </div>
  );
}
