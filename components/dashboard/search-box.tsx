"use client";

import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { useRouter } from "next/navigation";
import { Loader2, Search, X } from "lucide-react";

import {
  dashboardHref,
  MAX_QUERY_LENGTH,
  readDashboardQuery,
} from "@/components/dashboard/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { SearchMode } from "@/lib/pages";
import { cn } from "@/lib/utils";

const DEBOUNCE_MS = 300;
const MODES = [
  { value: "text", label: "Text" },
  { value: "semantic", label: "Meaning" },
  { value: "hybrid", label: "Both" },
] as const;

type Search = { query: string; mode: SearchMode };

/** Keeps the search in the URL; the dashboard renders the matching pages. */
export function SearchBox({ query, mode }: Search) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isPending, startTransition] = useTransition();

  const [value, setValue] = useState(query);
  // External navigation updates the input. Our own server responses leave
  // any further typing in place while the user waits for results.
  const [sent, setSent] = useState<Search>({ query, mode });
  const [rendered, setRendered] = useState<Search>({ query, mode });
  if (query !== rendered.query || mode !== rendered.mode) {
    setRendered({ query, mode });
    if (query !== sent.query || mode !== sent.mode) {
      setSent({ query, mode });
      setValue(query);
    }
  }

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  function cancelDebounce() {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }

  function apply(next: string, nextMode = sent.mode) {
    cancelDebounce();
    const q = readDashboardQuery(next);
    if (q === sent.query && nextMode === sent.mode) return;
    setSent({ query: q, mode: nextMode });
    startTransition(() => {
      router.replace(dashboardHref(q, nextMode), { scroll: false });
    });
  }

  function onChange(event: ChangeEvent<HTMLInputElement>) {
    const next = event.target.value;
    setValue(next);
    cancelDebounce();
    timerRef.current = setTimeout(() => apply(next), DEBOUNCE_MS);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    apply(value);
  }

  function clear() {
    setValue("");
    apply("");
    inputRef.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape" && value) {
      event.preventDefault();
      clear();
    }
  }

  const Icon = isPending ? Loader2 : Search;

  return (
    <form
      role="search"
      action="/dashboard"
      onSubmit={onSubmit}
      className="flex flex-col gap-2"
    >
      <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center">
        <div className="relative w-full min-w-0 sm:flex-1">
          <label htmlFor="dashboard-search" className="sr-only">
            Search your pages
          </label>
          <Icon
            className={cn(
              "pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground",
              isPending && "animate-spin",
            )}
            aria-hidden
          />
          <Input
            ref={inputRef}
            id="dashboard-search"
            type="search"
            name="q"
            value={value}
            onChange={onChange}
            onKeyDown={onKeyDown}
            placeholder="Search your pages by title or content"
            maxLength={MAX_QUERY_LENGTH}
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
            aria-busy={isPending}
            aria-describedby={
              sent.mode === "semantic" ? "meaning-search-hint" : undefined
            }
            className="pl-9 pr-10 [&::-webkit-search-cancel-button]:hidden"
          />
          {value ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="absolute right-0.5 top-1/2 size-8 -translate-y-1/2"
              onClick={clear}
              aria-label="Clear search"
              title="Clear search"
            >
              <X aria-hidden />
            </Button>
          ) : null}
        </div>
        <fieldset className="min-w-0 shrink-0">
          <legend className="sr-only">Search mode</legend>
          <div className="inline-flex h-9 items-center rounded-lg bg-muted p-1 text-muted-foreground">
            {MODES.map(({ value: option, label }) => (
              <label key={option} className="relative">
                <input
                  type="radio"
                  name="mode"
                  value={option}
                  checked={sent.mode === option}
                  onChange={() => apply(value, option)}
                  className="peer sr-only"
                />
                <span className="inline-flex h-7 cursor-pointer items-center rounded-md px-3 text-sm font-medium peer-checked:bg-background peer-checked:text-foreground peer-checked:shadow peer-focus-visible:ring-2 peer-focus-visible:ring-ring">
                  {label}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      {sent.mode === "semantic" ? (
        <p id="meaning-search-hint" className="text-sm text-muted-foreground">
          Finds pages by what they mean, not exact words.
        </p>
      ) : null}
    </form>
  );
}
