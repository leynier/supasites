import { Globe, Link2, Lock, type LucideIcon } from "lucide-react";

import type { Visibility } from "@/components/dashboard/types";

export type VisibilityOption = {
  value: Visibility;
  label: string;
  hint: string;
  icon: LucideIcon;
};

export const VISIBILITY_OPTIONS: readonly VisibilityOption[] = [
  {
    value: "public",
    label: "Public",
    hint: "Listed in Explore and search",
    icon: Globe,
  },
  {
    value: "unlisted",
    label: "Unlisted",
    hint: "Anyone with the link",
    icon: Link2,
  },
  { value: "private", label: "Private", hint: "Only you", icon: Lock },
];

export function visibilityOption(value: Visibility): VisibilityOption {
  return (
    VISIBILITY_OPTIONS.find((option) => option.value === value) ??
    VISIBILITY_OPTIONS[1]
  );
}
