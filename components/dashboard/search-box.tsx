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
import { usePathname, useRouter } from "next/navigation";
import { Loader2, Search, X } from "lucide-react";

import { MAX_QUERY_LENGTH } from "@/components/dashboard/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const DEBOUNCE_MS = 300;

/** Writes the search into `?q=` (debounced); the server renders the results. */
export function SearchBox({ query }: { query: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const inputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isPending, startTransition] = useTransition();

  const [value, setValue] = useState(query);
  // `sent` is the last query this box put in the URL, `rendered` the last one
  // the server rendered. When the URL changes without us (a link back to
  // /dashboard), the input follows it; our own updates never clobber typing.
  const [sent, setSent] = useState(query);
  const [rendered, setRendered] = useState(query);
  if (query !== rendered) {
    setRendered(query);
    if (query !== sent) {
      setSent(query);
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

  function apply(next: string) {
    cancelDebounce();
    const q = next.trim().slice(0, MAX_QUERY_LENGTH);
    if (q === sent) return;
    setSent(q);
    const params = new URLSearchParams(window.location.search);
    if (q) params.set("q", q);
    else params.delete("q");
    const search = params.toString();
    startTransition(() => {
      router.replace(search ? `${pathname}?${search}` : pathname, {
        scroll: false,
      });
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
    <form role="search" onSubmit={onSubmit} className="relative">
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
        value={value}
        onChange={onChange}
        onKeyDown={onKeyDown}
        placeholder="Search your pages by title or content"
        maxLength={MAX_QUERY_LENGTH}
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="search"
        aria-busy={isPending}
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
    </form>
  );
}
