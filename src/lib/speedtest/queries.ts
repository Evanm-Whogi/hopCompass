import "server-only";
import { and, asc, count, countDistinct, desc, eq, gte, ilike, inArray, isNotNull, isNull, max, ne, or, sql, type SQL } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { db } from "@/db";
import { recentSearches, speedtestEvents, speedtestChecks, speedtestPageViews, speedtestServers } from "@/db/schema";
import { summarizeChecks, summarizeDailyChecks, windowStart } from "@/lib/dailyHealth";
import type { Health, MapServer } from "@/lib/discover";
import { cachedLookup } from "@/lib/lookupCache";
import { inspectHost } from "@/lib/speedtest/monitor";
import { distanceBuckets, nearestDistances, periodCounts, ranges, regionCodes, type Range, type Region } from "@/lib/insights";
import { likePattern } from "@/lib/search";

const fields = {
  id: speedtestServers.id,
  city: speedtestServers.city,
  country: speedtestServers.country,
  sponsor: speedtestServers.sponsor,
  host: speedtestServers.host,
  ipv4: speedtestServers.ipv4,
  ipv6: speedtestServers.ipv6,
  health: speedtestServers.health,
  viewCount: speedtestPageViews.viewCount,
};

export type Server = Pick<typeof speedtestServers.$inferSelect, "id" | "city" | "country" | "sponsor" | "host" | "ipv4" | "ipv6" | "health"> & { viewCount: number | null };
export type ServerDetail = typeof speedtestServers.$inferSelect;
// countryCode, asn and sponsor scope the directory on the browse pages (/country, /asn, /sponsor).
export type ServerSearch = {
  search?: string;
  health?: string;
  ipType?: string;
  country?: string;
  countryCode?: string;
  asn?: number;
  sponsor?: string;
  page?: number;
  sort?: string;
  direction?: string;
};

// Filters shared by the speedtest directory and the homepage's all-services directory (src/lib/overview.ts).
export function speedtestConditions(filters: ServerSearch) {
  const conditions: SQL[] = [];
  const search = filters.search?.trim().slice(0, 100);
  if (search) {
    const pattern = likePattern(search);
    const id = Number(search);
    const asn = Number(/^as\s?(\d+)$/i.exec(search)?.[1] ?? search);
    conditions.push(
      or(
        ilike(speedtestServers.sponsor, pattern),
        ilike(speedtestServers.host, pattern),
        ilike(speedtestServers.city, pattern),
        ilike(speedtestServers.country, pattern),
        ilike(speedtestServers.ipv4Address, pattern),
        ilike(speedtestServers.ipv6Address, pattern),
        ilike(speedtestServers.asnName, pattern),
        /^\d+$/.test(search) && Number.isSafeInteger(id) && id <= 2147483647 ? eq(speedtestServers.id, id) : undefined,
        Number.isSafeInteger(asn) && asn > 0 && asn <= 2147483647 ? eq(speedtestServers.asn, asn) : undefined,
      )!,
    );
  }

  if (filters.health === "unknown") conditions.push(isNull(speedtestServers.health));
  else if (filters.health === "online" || filters.health === "degraded" || filters.health === "offline") conditions.push(eq(speedtestServers.health, filters.health));
  if (filters.ipType === "ipv4") conditions.push(eq(speedtestServers.ipv4, true));
  if (filters.ipType === "ipv6") conditions.push(eq(speedtestServers.ipv6, true));
  if (filters.country) conditions.push(eq(speedtestServers.country, filters.country));
  if (filters.countryCode) conditions.push(eq(speedtestServers.countryCode, filters.countryCode));
  if (filters.asn) conditions.push(eq(speedtestServers.asn, filters.asn));
  if (filters.sponsor) conditions.push(eq(speedtestServers.sponsor, filters.sponsor));
  return conditions;
}

export async function getServerPage(filters: ServerSearch = {}) {
  const conditions = speedtestConditions(filters);
  const where = conditions.length ? and(...conditions) : undefined;
  const [{ total }] = await db.select({ total: count() }).from(speedtestServers).where(where);
  const pageCount = Math.max(1, Math.ceil(total / 10));
  const page = Math.min(Math.max(1, Math.trunc(filters.page || 1)), pageCount);
  const sortColumn =
    filters.sort === "id"
      ? speedtestServers.id
      : filters.sort === "sponsor"
        ? speedtestServers.sponsor
        : filters.sort === "host"
          ? speedtestServers.host
          : filters.sort === "health"
            ? speedtestServers.health
            : speedtestServers.city;
  const order =
    !filters.sort || filters.sort === "views"
      ? [asc(isNull(speedtestPageViews.viewCount)), filters.direction === "ascending" ? asc(speedtestPageViews.viewCount) : desc(speedtestPageViews.viewCount), asc(speedtestServers.id)]
      : [filters.direction === "descending" ? desc(sortColumn) : asc(sortColumn), asc(speedtestServers.id)];
  const rows = await db
    .select(fields)
    .from(speedtestServers)
    .leftJoin(speedtestPageViews, eq(speedtestServers.id, speedtestPageViews.serverId))
    .where(where)
    .orderBy(...order)
    .limit(10)
    .offset((page - 1) * 10);
  return { servers: rows, total, page };
}

export function getTopCountries(limit: number, where?: SQL) {
  return db
    .select({ country: speedtestServers.country, countryCode: speedtestServers.countryCode, total: count() })
    .from(speedtestServers)
    .where(where)
    .groupBy(speedtestServers.country, speedtestServers.countryCode)
    .orderBy(desc(count()), speedtestServers.country)
    .limit(limit);
}

// Median TCP connect time and successful-check count over the last 24 hours.
async function getLatency24h(now = new Date(), where?: SQL) {
  const [latency] = await db
    .select({ ms: sql<number | null>`percentile_cont(0.5) within group (order by ${speedtestChecks.latencyMs})`.mapWith(Number), checks: count(), lastCheckAt: max(speedtestChecks.occurredAt) })
    .from(speedtestChecks)
    .innerJoin(speedtestServers, eq(speedtestServers.id, speedtestChecks.serverId))
    .where(and(eq(speedtestChecks.success, true), gte(speedtestChecks.occurredAt, new Date(now.getTime() - 86400000)), where));
  return latency;
}

export async function getRecentSearches(limit: number) {
  const rows = await db.select({ query: recentSearches.query }).from(recentSearches).orderBy(desc(recentSearches.lastSearchedAt)).limit(limit);
  return rows.map((row) => row.query);
}

// shortcut: "trending" is the all-time count of terms searched in the last 7 days; add a per-day table if it needs a true time window.
export function getTrendingSearches(limit: number) {
  return db
    .select({ query: recentSearches.query, total: recentSearches.searchCount })
    .from(recentSearches)
    .where(gte(recentSearches.lastSearchedAt, new Date(Date.now() - 7 * 86400000)))
    .orderBy(desc(recentSearches.searchCount), desc(recentSearches.lastSearchedAt))
    .limit(limit);
}

// Reads the small speedtest_servers table instead of max(speedtest_checks), which has no index on time alone.
export async function getFreshness() {
  const [row] = await db.select({ lastCheckAt: max(speedtestServers.lastCheckedAt), lastImportAt: max(speedtestServers.lastImportedAt) }).from(speedtestServers);
  return row;
}

type BrowseScope = { all: true } | { countryCode: string } | { asn: number } | { sponsor: string };
const scopeWhere = (scope: BrowseScope) =>
  "all" in scope
    ? undefined
    : "countryCode" in scope
      ? eq(speedtestServers.countryCode, scope.countryCode)
      : "asn" in scope
        ? eq(speedtestServers.asn, scope.asn)
        : eq(speedtestServers.sponsor, scope.sponsor);

// Header numbers and top lists for a browse page; null when nothing matches (the page 404s).
export async function getBrowseSummary(scope: BrowseScope) {
  const where = scopeWhere(scope);
  const [health, countries, cities, sponsors, asns] = await Promise.all([
    db.select({ health: speedtestServers.health, total: count() }).from(speedtestServers).where(where).groupBy(speedtestServers.health),
    db
      .select({ code: speedtestServers.countryCode, name: speedtestServers.country, total: count() })
      .from(speedtestServers)
      .where(where)
      .groupBy(speedtestServers.countryCode, speedtestServers.country)
      .orderBy(desc(count()), speedtestServers.country),
    db
      .select({ name: speedtestServers.city, country: speedtestServers.country, total: count() })
      .from(speedtestServers)
      .where(where)
      .groupBy(speedtestServers.city, speedtestServers.country)
      .orderBy(desc(count()), speedtestServers.city)
      .limit(8),
    db.select({ name: speedtestServers.sponsor, total: count() }).from(speedtestServers).where(where).groupBy(speedtestServers.sponsor).orderBy(desc(count()), speedtestServers.sponsor).limit(8),
    db
      .select({ asn: sql<number>`${speedtestServers.asn}`.mapWith(Number), name: max(speedtestServers.asnName), total: count() })
      .from(speedtestServers)
      .where(and(where, isNotNull(speedtestServers.asn)))
      .groupBy(speedtestServers.asn)
      .orderBy(desc(count()), speedtestServers.asn)
      .limit(8),
  ]);

  const byHealth = (value: Health) => health.find((row) => row.health === value)?.total ?? 0;
  const total = health.reduce((sum, row) => sum + row.total, 0);
  if (!total) return null;
  return { total, health: { online: byHealth("online"), degraded: byHealth("degraded"), offline: byHealth("offline"), notChecked: byHealth(null) }, countries, cities, sponsors, asns };
}

export async function getCountries() {
  const rows = await db.selectDistinct({ country: speedtestServers.country }).from(speedtestServers).orderBy(speedtestServers.country);
  return rows.map((row) => row.country);
}

// cache(): generateMetadata and the page share one query per request.
export const getServer = cache(async (id: number) => {
  const [server] = await db.select().from(speedtestServers).where(eq(speedtestServers.id, id));
  return server;
});

export async function getActivity(id: number, limit = 10) {
  return db.select().from(speedtestEvents).where(eq(speedtestEvents.serverId, id)).orderBy(desc(speedtestEvents.occurredAt)).limit(limit);
}

export async function getDailyHealth(id: number) {
  const today = new Date();
  const start = windowStart(today);
  const checks = await db
    .select({ occurredAt: speedtestChecks.occurredAt, success: speedtestChecks.success, latencyMs: speedtestChecks.latencyMs })
    .from(speedtestChecks)
    .where(and(eq(speedtestChecks.serverId, id), gte(speedtestChecks.occurredAt, start)));
  return { days: summarizeDailyChecks(checks, today), ...summarizeChecks(checks, today) };
}

export async function getNearbyServers(server: ServerDetail, limit: number) {
  if (server.latitude === null || server.longitude === null) return [];
  const km =
    sql<number>`2 * 6371 * asin(sqrt(power(sin(radians(${speedtestServers.latitude} - ${server.latitude}) / 2), 2) + cos(radians(${server.latitude})) * cos(radians(${speedtestServers.latitude})) * power(sin(radians(${speedtestServers.longitude} - ${server.longitude}) / 2), 2)))`.mapWith(
      Number,
    );
  return db
    .select({
      id: speedtestServers.id,
      sponsor: speedtestServers.sponsor,
      city: speedtestServers.city,
      country: speedtestServers.country,
      health: speedtestServers.health,
      host: speedtestServers.host,
      tls: speedtestServers.tls,
      km,
    })
    .from(speedtestServers)
    .where(and(isNotNull(speedtestServers.latitude), isNotNull(speedtestServers.longitude), ne(speedtestServers.id, server.id)))
    .orderBy(km, speedtestServers.id)
    .limit(limit);
}

// Other servers on the same machine: same resolved IPv4 address, or the same hostname when none is known.
export async function getSameHostCount(server: ServerDetail) {
  if (!server.ipv4Address && !server.host) return 0;
  const [{ total }] = await db
    .select({ total: count() })
    .from(speedtestServers)
    .where(
      and(
        ne(speedtestServers.id, server.id),
        server.ipv4Address ? eq(speedtestServers.ipv4Address, server.ipv4Address) : sql`split_part(${speedtestServers.host}, ':', 1) = ${server.host!.split(":")[0]}`,
      ),
    );
  return total;
}

// Live banner/TLS/ASN probe of the endpoint, cached for 6 hours.
// React cache dedupes the several Inspect slots on one page; cachedLookup keeps the probe result in Postgres for 6 hours.
export const getInspection = cache((host: string) => cachedLookup(`probe:${host}`, 6 * 3600, () => inspectHost(host)));

export async function getMapServers(): Promise<MapServer[]> {
  const rows = await db
    .select({
      id: speedtestServers.id,
      city: speedtestServers.city,
      country: speedtestServers.country,
      sponsor: speedtestServers.sponsor,
      host: speedtestServers.host,
      health: speedtestServers.health,
      ipv4: speedtestServers.ipv4,
      ipv6: speedtestServers.ipv6,
      tls: speedtestServers.tls,
      ipv4Address: speedtestServers.ipv4Address,
      ipv6Address: speedtestServers.ipv6Address,
      asn: speedtestServers.asn,
      asnName: speedtestServers.asnName,
      latitude: speedtestServers.latitude,
      longitude: speedtestServers.longitude,
    })
    .from(speedtestServers)
    .orderBy(speedtestServers.city, speedtestServers.id);
  return rows.map((row) => ({ service: "speedtest", ...row }));
}

// Sync never deletes rows, so a server missing from the latest import counts as retired.
const retired = sql`${speedtestServers.lastImportedAt} < (select max(${speedtestServers.lastImportedAt}) from ${speedtestServers}) - interval '1 day'`;

// Coordinates only change on the weekly sync, so the O(n²) nearest-neighbor pass is cached.
// unstable_cache adds the region argument to the cache key, so each region is cached separately.
const getNearest = unstable_cache(
  async (region: Region | null) => {
    const rows = await db
      .select({
        id: speedtestServers.id,
        city: speedtestServers.city,
        country: speedtestServers.country,
        sponsor: speedtestServers.sponsor,
        lat: speedtestServers.latitude,
        lng: speedtestServers.longitude,
      })
      .from(speedtestServers)
      .where(and(isNotNull(speedtestServers.latitude), isNotNull(speedtestServers.longitude), region ? inArray(speedtestServers.countryCode, regionCodes(region)) : undefined));
    const locations = new Map<string, { lat: number; lng: number; servers: typeof rows }>();
    for (const row of rows) {
      const key = `${row.lat},${row.lng}`;
      const location = locations.get(key) ?? { lat: row.lat!, lng: row.lng!, servers: [] };
      location.servers.push(row);
      locations.set(key, location);
    }

    const nearest = nearestDistances([...locations.values()]);
    const isolated = [...nearest]
      .sort((a, b) => b.km - a.km)
      .slice(0, 10)
      .map(({ km, servers: [first, ...rest] }) => ({ km, id: first.id, city: first.city, country: first.country, sponsor: first.sponsor, serverCount: rest.length + 1 }));
    return { distances: distanceBuckets(nearest.map((location) => location.km)), isolated, locations: nearest.length };
  },
  ["insights-nearest"],
  { revalidate: 3600 },
);

export async function getInsights({ region, range }: { region: Region | null; range: Range }) {
  const now = new Date();
  const { days, periods, unit } = ranges[range];
  const rangeStart = new Date(now.getTime() - days * 86400000);
  // Covers the whole first bucket: a week bucket can start up to 6 days before `now - periods weeks`.
  const chartStart = new Date(now.getTime() - periods * (unit === "week" ? 7 : 1) * 86400000);
  const where = region ? inArray(speedtestServers.countryCode, regionCodes(region)) : undefined;
  const [[totals], health, topCountries, sponsors, singleCountries, addedDates, retiredDates, latency, mostViewed, nearest, versions] = await Promise.all([
    db
      .select({
        total: count(),
        countries: countDistinct(speedtestServers.countryCode),
        medianUptime: sql<number | null>`percentile_cont(0.5) within group (order by ${speedtestServers.uptime30d})`.mapWith(Number),
        ipv4: sql<number>`count(*) filter (where ${speedtestServers.ipv4})`.mapWith(Number),
        ipv6: sql<number>`count(*) filter (where ${speedtestServers.ipv6})`.mapWith(Number),
        dualStack: sql<number>`count(*) filter (where ${speedtestServers.ipv4} and ${speedtestServers.ipv6})`.mapWith(Number),
        tls: sql<number>`count(*) filter (where ${speedtestServers.tls})`.mapWith(Number),
        certExpired: sql<number>`count(*) filter (where ${speedtestServers.certExpiresAt} < now())`.mapWith(Number),
        certExpiringSoon: sql<number>`count(*) filter (where ${speedtestServers.certExpiresAt} >= now() and ${speedtestServers.certExpiresAt} < now() + interval '14 days')`.mapWith(Number),
        unmapped: sql<number>`count(*) filter (where ${speedtestServers.latitude} is null or ${speedtestServers.longitude} is null)`.mapWith(Number),
        noHost: sql<number>`count(*) filter (where ${speedtestServers.host} is null)`.mapWith(Number),
        added: sql<number>`count(*) filter (where ${speedtestServers.firstSeenAt} >= ${rangeStart})`.mapWith(Number),
        retiredInRange: sql<number>`count(*) filter (where ${retired} and ${speedtestServers.lastImportedAt} >= ${rangeStart})`.mapWith(Number),
        retiredTotal: sql<number>`count(*) filter (where ${retired})`.mapWith(Number),
      })
      .from(speedtestServers)
      .where(where),
    db.select({ health: speedtestServers.health, total: count() }).from(speedtestServers).where(where).groupBy(speedtestServers.health),
    getTopCountries(10, where),
    db
      .select({ sponsor: speedtestServers.sponsor, total: count(), countries: countDistinct(speedtestServers.countryCode) })
      .from(speedtestServers)
      .where(where)
      .groupBy(speedtestServers.sponsor)
      .orderBy(desc(count()), speedtestServers.sponsor)
      .limit(10),
    db
      .select({ country: speedtestServers.country })
      .from(speedtestServers)
      .where(where)
      .groupBy(speedtestServers.country)
      .having(sql`count(*) = 1`)
      .orderBy(speedtestServers.country),
    db
      .select({ at: speedtestServers.firstSeenAt })
      .from(speedtestServers)
      .where(and(gte(speedtestServers.firstSeenAt, chartStart), where)),
    db
      .select({ at: speedtestServers.lastImportedAt })
      .from(speedtestServers)
      .where(and(retired, gte(speedtestServers.lastImportedAt, chartStart), where)),
    getLatency24h(now, where),
    db
      .select({ id: speedtestServers.id, city: speedtestServers.city, country: speedtestServers.country, sponsor: speedtestServers.sponsor, views: speedtestPageViews.viewCount })
      .from(speedtestPageViews)
      .innerJoin(speedtestServers, eq(speedtestServers.id, speedtestPageViews.serverId))
      .where(where)
      .orderBy(desc(speedtestPageViews.viewCount))
      .limit(5),
    getNearest(region),
    db
      .select({ version: sql<string>`${speedtestServers.version}`, total: count() })
      .from(speedtestServers)
      .where(and(where, isNotNull(speedtestServers.version)))
      .groupBy(speedtestServers.version)
      .orderBy(desc(count()), desc(speedtestServers.version))
      .limit(8),
  ]);

  const byHealth = (value: Health) => health.find((row) => row.health === value)?.total ?? 0;
  return {
    ...totals,
    topCountries,
    sponsors,
    singleCountries: singleCountries.map((row) => row.country),
    latency,
    mostViewed,
    ...nearest,
    versions,
    health: { online: byHealth("online"), degraded: byHealth("degraded"), offline: byHealth("offline"), notChecked: byHealth(null) },
    periods: periodCounts(
      addedDates.map((row) => row.at),
      retiredDates.map((row) => row.at),
      periods,
      unit,
      now,
    ),
  };
}
