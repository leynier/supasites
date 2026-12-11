import { Features } from "@/components/landing/features";
import { Hero } from "@/components/landing/hero";

export default function Home() {
  return (
    <main className="flex min-h-[calc(100svh-3.5rem)] w-full flex-col">
      <Hero />
      <Features />
      <p className="mt-auto px-4 pb-10 text-center text-xs text-muted-foreground">
        Built on{" "}
        <a
          href="https://supabase.com"
          target="_blank"
          rel="noreferrer"
          className="font-medium text-foreground hover:underline"
        >
          Supabase
        </a>
        : Auth, Postgres, Storage and Realtime.
      </p>
    </main>
  );
}
