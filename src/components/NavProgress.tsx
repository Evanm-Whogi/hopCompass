"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

const LOAD_EVENT = "load-progress";

// Shows the bar while `active` is true. Use it for any client-side load (fetches, map init, geolocation).
export function useLoadingBar(active: boolean) {
  useEffect(() => {
    if (!active) return;
    window.dispatchEvent(new CustomEvent(LOAD_EVENT, { detail: 1 }));
    return () => {
      window.dispatchEvent(new CustomEvent(LOAD_EVENT, { detail: -1 }));
    };
  }, [active]);
}

// Top-of-page bar. Route changes start it via src/instrumentation-client.ts and finish when the route commits;
// other loads go through useLoadingBar.
export default function NavProgress() {
  const key = `${usePathname()}?${useSearchParams()}`;
  const [from, setFrom] = useState<string | null>(null); // route a navigation started from
  const [busy, setBusy] = useState(0); // useLoadingBar callers currently active
  const [shown, setShown] = useState(false);
  const state = from === key || busy > 0 ? "loading" : shown ? "done" : "idle";

  useEffect(() => {
    const start = () => {
      setFrom(key);
      setShown(true);
    };

    window.addEventListener("nav-start", start);
    return () => window.removeEventListener("nav-start", start);
  }, [key]);

  useEffect(() => {
    const change = (event: Event) => {
      const delta = (event as CustomEvent<number>).detail;
      setBusy((count) => Math.max(0, count + delta));
      if (delta > 0) setShown(true);
    };

    window.addEventListener(LOAD_EVENT, change);
    return () => window.removeEventListener(LOAD_EVENT, change);
  }, []);

  useEffect(() => {
    if (state !== "done") return;
    const t = setTimeout(() => {
      setShown(false);
      setFrom(null);
    }, 550);
    return () => clearTimeout(t);
  }, [state]);

  return (
    <div
      aria-hidden
      className={`pointer-events-none fixed top-0 left-0 z-[100] h-[3px] rounded-r-full bg-accent shadow-[0_0_10px_var(--accent)] ${
        state === "idle"
          ? "w-0 opacity-0"
          : // Front-loaded so even short loads visibly move, then creeps toward 90%.
            state === "loading"
            ? "w-[90%] opacity-100 [transition:width_10s_cubic-bezier(0.05,0.8,0.1,1)]"
            : // Fill, then fade, so fast loads still read as a completed bar.
              "w-full opacity-0 [transition:width_200ms_ease-out,opacity_300ms_ease_250ms]"
      }`}
    />
  );
}
