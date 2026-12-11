import { Skeleton } from "@/components/ui/skeleton";

export function ViewerSkeleton() {
  return (
    <div
      className="flex h-[calc(100svh-3.5rem)] flex-col overflow-hidden"
      aria-busy="true"
      aria-label="Loading page"
    >
      <div className="flex h-12 shrink-0 items-center gap-3 border-b px-3">
        <Skeleton className="h-5 w-48" />
        <div className="ml-auto flex items-center gap-2">
          <Skeleton className="h-8 w-20" />
          <Skeleton className="h-8 w-20" />
          <Skeleton className="h-8 w-28" />
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <Skeleton className="flex-1 rounded-none" />
        <div className="flex h-[45%] shrink-0 flex-col gap-4 border-t p-3 md:h-auto md:w-[360px] md:border-l md:border-t-0">
          <Skeleton className="h-5 w-32" />
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex gap-3">
              <Skeleton className="size-8 rounded-full" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-4 w-full" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
