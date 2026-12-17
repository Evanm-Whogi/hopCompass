"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useWatchlist } from "@/lib/useWatchlist";

// /compare without ids: open the comparison for this browser's watchlist, or explain how to fill it.
export default function WatchlistRedirect() {
  const router = useRouter();
  const ids = useWatchlist();

  useEffect(() => {
    if (ids.length) router.replace(`/compare?ids=${ids.join(",")}`);
  }, [ids, router]);

  if (ids.length) return <p className="text-sm text-muted">Opening your watchlist…</p>;

  return (
    <div className="rounded-xl border border-dashed border-borders p-8 text-center">
      <p className="font-medium">Your watchlist is empty</p>
      <p className="mt-2 text-sm text-muted">
        Press the ☆ Watch button on a server or probe page, or in a directory, then come back here to compare them side by side. The list is saved in this browser only.
      </p>
    </div>
  );
}
