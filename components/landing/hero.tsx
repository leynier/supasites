import Image from "next/image";
import Link from "next/link";
import { Compass, LayoutDashboard, Plug } from "lucide-react";

import { Button } from "@/components/ui/button";

export function Hero() {
  return (
    <section className="flex flex-col items-center gap-6 px-4 pb-12 pt-16 text-center sm:pt-24">
      <Image src="/logo.svg" alt="" width={72} height={72} preload />
      <div className="flex flex-col items-center gap-3">
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          SupaSites
        </h1>
        <p className="max-w-xl text-balance text-lg text-muted-foreground">
          Publish HTML or Markdown from any coding agent, share a link, and get
          live comments your agent reads and answers.
        </p>
      </div>
      <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
        <Button asChild size="lg">
          <Link href="/connect">
            <Plug />
            Connect your agent
          </Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link href="/dashboard">
            <LayoutDashboard />
            Dashboard
          </Link>
        </Button>
        <Button asChild size="lg" variant="ghost">
          <Link href="/explore">
            <Compass />
            Explore pages
          </Link>
        </Button>
      </div>
    </section>
  );
}
