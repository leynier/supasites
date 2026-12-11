import Link from "next/link";

import { Button } from "@/components/ui/button";

export default function PageNotFound() {
  return (
    <div className="flex min-h-[calc(100svh-3.5rem)] flex-col items-center justify-center gap-3 px-6 text-center">
      <h1 className="text-xl font-semibold">Page not found</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        This page does not exist, was deleted, or is private. If it is yours,
        sign in to see it.
      </p>
      <Button asChild variant="outline" size="sm">
        <Link href="/">Back home</Link>
      </Button>
    </div>
  );
}
