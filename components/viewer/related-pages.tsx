import { Layers2 } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { createClient } from "@/lib/supabase/server";

const similarityFormat = new Intl.NumberFormat("en", { style: "percent" });

export async function RelatedPages({ slug }: { slug: string }) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("related_pages", {
    p_slug: slug,
    match_count: 5,
  });

  if (error) {
    console.error("[related pages] lookup failed", error.code, error.message);
    return null;
  }

  if (!data?.length) return null;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="sm" aria-label="Related pages">
          <Layers2 data-icon="inline-start" aria-hidden="true" />
          <span className="hidden lg:inline">Related pages</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={8}
        aria-label="Related pages"
        className="w-72 max-w-[calc(100vw-1rem)]"
      >
        <h2 className="text-sm font-semibold">Related pages</h2>
        <ul className="mt-2 flex max-h-[min(18rem,var(--radix-popover-content-available-height))] flex-col gap-1 overflow-auto p-1">
          {data.map(({ id, slug, title, similarity }) => (
            <li key={id}>
              <Link
                href={`/p/${slug}`}
                prefetch={false}
                className="flex flex-col gap-0.5 rounded-md px-2 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="font-medium [overflow-wrap:anywhere]">{title}</span>
                <span className="text-xs text-muted-foreground">
                  {similarityFormat.format(Math.max(0, Math.min(1, similarity)))} similar
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
