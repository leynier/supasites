import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

function PageCardSkeleton() {
  return (
    <Card>
      <CardHeader className="gap-3 space-y-0 p-4 sm:p-5">
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
      </CardHeader>
      <CardContent className="p-4 pt-0 sm:px-5">
        <Skeleton className="h-9 w-full" />
      </CardContent>
      <CardFooter className="justify-between p-4 pt-0 sm:px-5 sm:pb-5">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-8 w-20" />
      </CardFooter>
    </Card>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-10" aria-busy="true" aria-label="Loading your pages">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-9 w-full" />
        <PageCardSkeleton />
        <PageCardSkeleton />
        <PageCardSkeleton />
      </div>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-4 w-72 max-w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    </div>
  );
}
