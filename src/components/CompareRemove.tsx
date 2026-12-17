"use client";

import { useRouter } from "next/navigation";
import { removeWatch } from "@/lib/useWatchlist";

// Removes the server or probe from this browser's watchlist as well as the comparison, so an emptied
// comparison doesn't reopen from the stored list.
export default function CompareRemove({ watchKey, href }: { watchKey: string; href: string }) {
  const router = useRouter();

  return (
    <button
      type="button"
      onClick={() => {
        removeWatch(watchKey);
        router.replace(href);
      }}
      className="text-xs text-muted hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-accent"
    >
      Remove
    </button>
  );
}
