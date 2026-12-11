import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Page not found",
};

export default function NotFound() {
  return (
    <main className="flex min-h-[calc(100svh-3.5rem)] flex-col items-center justify-center px-6 py-12 text-center">
      <div className="flex max-w-md flex-col items-center gap-6">
        <Image src="/logo.svg" alt="" width={56} height={56} className="size-14" />
        <div className="flex flex-col items-center gap-3">
          <Badge className="font-mono">404</Badge>
          <h1 className="text-3xl font-semibold tracking-tight">
            Page not found
          </h1>
          <p className="text-muted-foreground">
            This page may be private, it may have been deleted, or the link may
            be mistyped.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button asChild>
            <Link href="/">Home</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/dashboard">Dashboard</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
