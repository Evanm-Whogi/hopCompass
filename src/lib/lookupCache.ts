import { and, count, eq, gt, like, lt } from "drizzle-orm";
import { db } from "@/db";
import { lookupCache } from "@/db/schema";

// A failed lookup is retried after 6 hours, not on every page view. A retry overwrites the same row,
// so requestsToday counts a repeatedly failing key once; the long retry keeps that undercount small.
const RETRY_SECONDS = 6 * 3600;

// Rows nobody has asked for in 60 days (longest TTL is 30) are dropped; otherwise the table only grows. Uses the fetched_at index.
export const pruneLookupCache = () => db.delete(lookupCache).where(lt(lookupCache.fetchedAt, new Date(Date.now() - 60 * 86_400_000)));

// Thrown by a loader that decided not to call out (e.g. daily budget spent): nothing is written, the old value is served.
export class SkipLookup extends Error {}

const inFlight = new Map<string, Promise<unknown>>();

// Persistent cache for third-party lookups, shared by every request and surviving restarts.
// - fresh row: served from Postgres, no outbound request
// - stale row: served immediately, refreshed once in the background (stale-while-revalidate)
// - no row: loaded once, even if many requests ask at the same moment
// - load fails: the previous value (or null) is kept and retried after RETRY_SECONDS
export async function cachedLookup<T>(key: string, ttlSeconds: number, load: () => Promise<T>): Promise<T | null> {
  const [row] = await db.select({ value: lookupCache.value, expiresAt: lookupCache.expiresAt }).from(lookupCache).where(eq(lookupCache.key, key));
  if (row && row.expiresAt.getTime() > Date.now()) return row.value as T | null;

  let pending = inFlight.get(key) as Promise<T | null> | undefined;
  if (!pending) {
    pending = (async () => {
      const previous = (row?.value ?? null) as T | null;
      let value = previous;
      let ttl = ttlSeconds;
      try {
        value = await load();
      } catch (error) {
        if (error instanceof SkipLookup) return previous;
        ttl = Math.min(RETRY_SECONDS, ttlSeconds);
      }

      const fetchedAt = new Date();
      const expiresAt = new Date(fetchedAt.getTime() + ttl * 1000);
      await db.insert(lookupCache).values({ key, value, fetchedAt, expiresAt }).onConflictDoUpdate({ target: lookupCache.key, set: { value, fetchedAt, expiresAt } });
      return value;
    })().finally(() => inFlight.delete(key));
    inFlight.set(key, pending);
  }

  if (!row) return pending;
  pending.catch(() => {}); // background refresh; a failed write just means the next view tries again
  return row.value as T | null;
}

// Outbound requests made for keys with this prefix in the last 24 hours (fetchedAt only moves on a real request).
export async function requestsToday(prefix: string) {
  const [{ total }] = await db
    .select({ total: count() })
    .from(lookupCache)
    .where(and(like(lookupCache.key, `${prefix}%`), gt(lookupCache.fetchedAt, new Date(Date.now() - 86_400_000))));
  return total;
}

// At most `limit` loaders run at once; a finished one hands its slot straight to the next waiter.
export function concurrencyLimit(limit: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async <T>(task: () => Promise<T>) => {
    if (active < limit) active++;
    else await new Promise<void>((resolve) => waiting.push(resolve));
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  };
}
