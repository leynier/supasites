"use client";

import { useId, useTransition } from "react";
import { toast } from "sonner";

import { formatAbsolute } from "@/components/dashboard/format";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { setExpiryAction } from "./expiry-actions";
import { EXPIRY_OPTIONS } from "./expiry-options";

export function ExpirySettings({
  slug,
  expiresAt,
  isOwner,
}: {
  slug: string;
  expiresAt: string | null;
  isOwner: boolean;
}) {
  const id = useId();
  const [isPending, startTransition] = useTransition();
  const deadline = expiresAt ? (
    <time dateTime={expiresAt}>{formatAbsolute(expiresAt)}</time>
  ) : null;

  if (!isOwner) {
    return deadline ? <p className="text-sm text-muted-foreground">Expires {deadline}</p> : null;
  }

  function changeExpiry(value: string) {
    if (isPending) return;
    startTransition(async () => {
      try {
        const result = await setExpiryAction(slug, value);
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        toast.success(result.expiresAt ? "Expiry updated" : "Expiry removed");
      } catch {
        toast.error("Could not change expiry. Try again.");
      }
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>Expires</Label>
      <Select
        value={expiresAt ? "scheduled" : "never"}
        onValueChange={changeExpiry}
        disabled={isPending}
      >
        <SelectTrigger id={id} aria-describedby={expiresAt ? `${id}-deadline` : undefined}>
          <SelectValue>{expiresAt ? "Scheduled" : "Never"}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {expiresAt ? <SelectItem value="scheduled" disabled>Scheduled</SelectItem> : null}
            {EXPIRY_OPTIONS.map(({ value, label }) => (
              <SelectItem key={value} value={value}>{label}</SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      {deadline ? (
        <p id={`${id}-deadline`} className="text-xs text-muted-foreground">
          Expires {deadline}. Choosing a duration starts it now.
        </p>
      ) : null}
    </div>
  );
}
