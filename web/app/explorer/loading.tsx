import { PublicPage } from "@/components/public/public-chrome";
import { Skeleton } from "@/components/ui/skeleton";

/** Shaped like the explorer, so the page does not jump when the data arrives (wotta's skeleton). */
export default function Loading() {
  return (
    <PublicPage>
      <div className="mx-auto grid max-w-6xl gap-10 px-5 pt-32 pb-20 md:px-8" aria-busy="true" aria-label="Loading the explorer">
        <div className="grid gap-6">
          <div className="flex justify-between gap-4">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="radius-control h-11 w-80" />
          </div>
          <Skeleton className="h-12 w-full max-w-3xl" />
          <Skeleton className="h-5 w-96 max-w-full" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="radius-control h-11 w-96 max-w-full" />
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <Skeleton className="h-124 rounded-feature" />
          <Skeleton className="h-124 rounded-feature max-lg:hidden" />
        </div>
      </div>
    </PublicPage>
  );
}
