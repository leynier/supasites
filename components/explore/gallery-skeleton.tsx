import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function GallerySkeleton() {
  return (
    <div aria-label="Loading public pages" role="status" className="flex flex-col gap-6">
      <Skeleton className="h-9 w-56" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, index) => (
          <Card key={index} aria-hidden>
            <CardHeader className="gap-3">
              <Skeleton className="h-5 w-16" />
              <Skeleton className="h-6 w-4/5" />
              <Skeleton className="h-4 w-32" />
            </CardHeader>
            <CardContent className="flex items-center gap-3">
              <Skeleton className="size-8 rounded-full" />
              <Skeleton className="h-4 w-28" />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
