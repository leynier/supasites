"use client";

import { useState, useTransition } from "react";
import { Globe, Link2, Lock } from "lucide-react";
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

const OPTIONS = [
  { value: "public", label: "Public", hint: "Listed in Explore", icon: Globe },
  {
    value: "unlisted",
    label: "Unlisted",
    hint: "Anyone with the link",
    icon: Link2,
  },
  { value: "private", label: "Private", hint: "Only you", icon: Lock },
] as const satisfies readonly {
  value: Visibility;
  label: string;
  hint: string;
  icon: typeof Globe;
}[];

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
        const label = OPTIONS.find((option) => option.value === next)?.label;
        toast.success(`Page is now ${label?.toLowerCase() ?? next}`);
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
          {OPTIONS.map(({ value: optionValue, label, hint, icon: Icon }) => (
            <SelectItem key={optionValue} value={optionValue} title={hint}>
              <span className="flex items-center gap-2">
                <Icon className="size-4 text-muted-foreground" aria-hidden />
                {label}
              </span>
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}
