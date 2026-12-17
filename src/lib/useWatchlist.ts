"use client";

import { useSyncExternalStore } from "react";
import { parseKeys, WATCHLIST_KEY as KEY, WATCHLIST_LIMIT } from "@/lib/watchlist";

const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cached: string[] = [];
const empty: string[] = [];

function read() {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    /* storage blocked: behave as empty */
  }

  if (raw !== cachedRaw) {
    cachedRaw = raw;
    try {
      cached = parseKeys(JSON.parse(raw ?? "[]"));
    } catch {
      cached = [];
    }
  }

  return cached;
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange); // other tabs
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

export const useWatchlist = () => useSyncExternalStore(subscribe, read, () => empty);

// Returns false when adding would go past the limit (or storage is unavailable).
// Items are watchKey()s ("iperf3-12").
export function toggleWatch(key: string) {
  const list = read();
  const next = list.includes(key) ? list.filter((item) => item !== key) : [...list, key];
  if (next.length > WATCHLIST_LIMIT) return false;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    return false;
  }

  listeners.forEach((listener) => listener());
  return true;
}

export function removeWatch(key: string) {
  if (read().includes(key)) toggleWatch(key);
}
