"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { setVisibilityAction } from "@/app/dashboard/actions";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { isVisibility, type Visibility } from "@/components/dashboard/types";
import {
  VISIBILITY_OPTIONS,
  visibilityOption,
} from "@/components/share/visibility-options";

export function VisibilitySelect({
  slug,
  visibility,
}: {
  slug: string;
  visibility: Visibility;
}) {
  const [value, setValue] = useState<Visibility>(visibility);
  const [isPending, startTransition] = useTransition();

  function onChange(next: string) {
    if (!isVisibility(next) || next === value) return;
    const previous = value;
    setValue(next);
    startTransition(async () => {
      const result = await setVisibilityAction(slug, next);
      if (result.ok) {
        toast.success(
          `Page is now ${visibilityOption(next).label.toLowerCase()}`,
        );
      } else {
        setValue(previous);
        toast.error(result.error);
      }
    });
  }

  return (
    <Select value={value} onValueChange={onChange} disabled={isPending}>
      <SelectTrigger className="w-40" aria-label="Visibility">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {VISIBILITY_OPTIONS.map(
            ({ value: optionValue, label, hint, icon: Icon }) => (
              <SelectItem key={optionValue} value={optionValue} title={hint}>
                <span className="flex items-center gap-2">
                  <Icon className="size-4 text-muted-foreground" aria-hidden />
                  {label}
                </span>
              </SelectItem>
            ),
          )}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}
