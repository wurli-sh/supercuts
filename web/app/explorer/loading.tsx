import { Shell } from "@/components/site/shell";
import { Skeleton } from "@/components/ui/skeleton";

/** Shaped like the explorer, so the page does not jump when the data arrives. */
export default function Loading() {
  return (
    <Shell>
      <div className="wrap grid gap-10 pt-16 pb-8 lg:pt-20" aria-busy="true" aria-label="Loading the explorer">
        <div className="grid gap-6">
          <div className="flex justify-between gap-4">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-11 w-80" />
          </div>
          <Skeleton className="h-12 w-full max-w-3xl" />
          <Skeleton className="h-5 w-96 max-w-full" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-11 w-96 max-w-full" />
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-124 lg:col-span-2" />
          <Skeleton className="h-124 max-lg:hidden" />
        </div>
      </div>
    </Shell>
  );
}
