// Starred servers and probes live in this browser's localStorage only; no account, nothing sent to the server.
export const WATCHLIST_KEY = "watchlist";
export const WATCHLIST_LIMIT = 10;

export type WatchItem = { service: import("@/lib/discover").Service; id: number };
// Same form as serverKey in src/lib/discover.ts.
export const watchKey = (item: WatchItem) => `${item.service}-${item.id}`;

// Shared by the stored list and the /compare?ids= parameter: unique "service-id" keys, at most the limit.
// A bare number is a speedtest server id: lists and links from before iperf3 and probes could be watched.
export function parseKeys(values: unknown): string[] {
  const list = Array.isArray(values) ? values : typeof values === "string" ? values.split(",") : [];
  const keys = list.flatMap((value) => {
    const [, service = "speedtest", digits] = /^(?:(speedtest|iperf3|probe)-)?(\d{1,10})$/.exec(String(value).trim()) ?? [];
    const id = Number(digits);
    return digits && id > 0 && id <= 2147483647 ? [`${service}-${id}`] : [];
  });

  return [...new Set(keys)].slice(0, WATCHLIST_LIMIT);
}

export function parseKey(key: string): WatchItem {
  const [service, id] = key.split("-");
  return { service: service as WatchItem["service"], id: Number(id) };
}
