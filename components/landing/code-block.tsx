import { cn } from "@/lib/utils";

import { CopyButton } from "./copy-button";

/** A read-only code box with a copy button. `wrap` breaks long single lines instead of scrolling. */
export function CodeBlock({
  code,
  copyLabel = "Copy",
  wrap = false,
  className,
}: {
  code: string;
  copyLabel?: string;
  wrap?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("relative rounded-md border bg-muted", className)}>
      <pre
        className={cn(
          "py-2.5 pl-3 pr-12 font-mono text-sm leading-6 text-foreground",
          wrap ? "whitespace-pre-wrap break-all" : "overflow-x-auto",
        )}
      >
        <code>{code}</code>
      </pre>
      <CopyButton
        value={code}
        label={copyLabel}
        className="absolute right-1 top-1"
      />
    </div>
  );
}

export function InlineCode({ children }: { children: React.ReactNode }) {
  return (
    <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.85em] text-foreground">
      {children}
    </code>
  );
}
