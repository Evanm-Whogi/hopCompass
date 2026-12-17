"use client";

import { useState } from "react";
import { toggleWatch, useWatchlist } from "@/lib/useWatchlist";
import { WATCHLIST_LIMIT, watchKey, type WatchItem } from "@/lib/watchlist";

export default function WatchButton({ service = "speedtest", id, compact = false }: { service?: WatchItem["service"]; id: number; compact?: boolean }) {
  const key = watchKey({ service, id });
  const watched = useWatchlist().includes(key);
  const [full, setFull] = useState(false);
  const label = full ? `Watchlist full (${WATCHLIST_LIMIT})` : watched ? "Watching" : "Watch";

  return (
    <button
      type="button"
      aria-pressed={watched}
      aria-label={compact ? `${watched ? "Remove" : "Add"} ${service === "probe" ? "probe" : "server"} #${id} ${watched ? "from" : "to"} watchlist` : undefined}

      title={full ? `You can watch up to ${WATCHLIST_LIMIT} servers and probes` : undefined}
      onClick={() => setFull(!toggleWatch(key))}
      onBlur={() => setFull(false)}
      className={`relative z-10 inline-flex items-center gap-1.5 rounded-full text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-accent ${compact ? "p-1" : "border px-3 py-1"} ${watched ? "border-accent/40 bg-accent/10 text-accent" : "border-borders text-muted hover:text-primary"}`}
    >
      <svg viewBox="0 0 24 24" className="size-3.5" aria-hidden="true" fill={watched ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
        <path d="m12 2.8 2.9 5.9 6.4.9-4.7 4.5 1.1 6.4L12 17.5l-5.7 3 1.1-6.4-4.7-4.5 6.4-.9Z" />
      </svg>
      {!compact && label}
    </button>
  );
}
